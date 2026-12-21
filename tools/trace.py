#!/usr/bin/env python3
"""Trace trees and un-mapped structures from the Esri z18 mosaic.

Writes site/data/detail.json:
  trees:  [{c:[x,z], r:canopy radius m}]
  traced: [{pts:[[x,z]...], area, kind}]   oriented rectangles, imagery-traced
Everything is in the same local-metre projection as campus.json.
"""
import json, math, glob, os
from collections import deque
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.dirname(HERE)
SAT = os.path.join(os.path.dirname(SITE), 'data', 'sat')
LAT0, LON0 = 12.8430, 80.1557
M_LAT = 110574.0
M_LON = 111320.0 * math.cos(math.radians(LAT0))
Z = 18
N = 2 ** Z

files = sorted(glob.glob(os.path.join(SAT, '*.jpg')))
xs = [int(os.path.basename(f)[:-4].split('_')[1]) for f in files]
ys = [int(os.path.basename(f)[:-4].split('_')[2]) for f in files]
x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
W, H = (x1 - x0 + 1) * 256, (y1 - y0 + 1) * 256
mos = np.zeros((H, W, 3), np.uint8)
for f in files:
    _, tx, ty = os.path.basename(f)[:-4].split('_')
    tx, ty = int(tx), int(ty)
    im = np.asarray(Image.open(f).convert('RGB'))
    mos[(ty - y0) * 256:(ty - y0) * 256 + 256, (tx - x0) * 256:(tx - x0) * 256 + 256] = im
Image.fromarray(mos).save(os.path.join(os.path.dirname(SITE), 'data', 'sat', 'mosaic.png'))


def px2m(px, py):
    """mosaic pixel -> local metres (x east, z south)"""
    tx = x0 + px / 256.0
    ty = y0 + py / 256.0
    lon = tx / N * 360.0 - 180.0
    lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * ty / N))))
    return ((lon - LON0) * M_LON, -(lat - LAT0) * M_LAT)


def m2px(x, z):
    lat = LAT0 - z / M_LAT
    lon = LON0 + x / M_LON
    tx = (lon + 180.0) / 360.0 * N
    ty = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * N
    return ((tx - x0) * 256.0, (ty - y0) * 256.0)


a = px2m(0, 0)
b = px2m(256, 0)
MPP = abs(b[0] - a[0]) / 256.0
print('mosaic', W, H, 'm/px %.3f' % MPP)

campus = json.load(open(os.path.join(SITE, 'data', 'campus.json')))
R, G, B = mos[:, :, 0].astype(np.int16), mos[:, :, 1].astype(np.int16), mos[:, :, 2].astype(np.int16)
mx = np.maximum(np.maximum(R, G), B)
mn = np.minimum(np.minimum(R, G), B)
lum = (R * 0.3 + G * 0.59 + B * 0.11)

green = (G > R + 4) & (G > B + 8) & (lum > 20)
built = (lum > 78) & (~green) & ~((mx - mn) < 18)

# downscale by 2 for blob work
ds = 2
gh, gw = H // ds, W // ds
g2 = green[:gh * ds, :gw * ds].reshape(gh, ds, gw, ds).mean(axis=(1, 3)) > 0.5
b2 = built[:gh * ds, :gw * ds].reshape(gh, ds, gw, ds).mean(axis=(1, 3)) > 0.5
MPP2 = MPP * ds


def polys_contains(polys, x, z, pad=0.0):
    for pts in polys:
        inside = False
        n = len(pts)
        for i in range(n):
            x1, z1 = pts[i]
            x2, z2 = pts[(i + 1) % n]
            if (z1 > z) != (z2 > z):
                xin = x1 + (z - z1) / (z2 - z1) * (x2 - x1)
                if x < xin:
                    inside = not inside
        if inside:
            return True
    return False


def blobs(mask, min_px, max_px):
    seen = np.zeros_like(mask, bool)
    h, w = mask.shape
    out = []
    for sy in range(h):
        row = mask[sy]
        for sx in range(w):
            if not row[sx] or seen[sy, sx]:
                continue
            q = deque([(sy, sx)])
            seen[sy, sx] = True
            pix = []
            while q:
                y, x = q.popleft()
                pix.append((y, x))
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        q.append((ny, nx))
            if min_px <= len(pix) <= max_px:
                out.append(pix)
    return out


osm_b = [b_['pts'] for b_ in campus['buildings']]


def _hull(P):
    P = sorted(set(map(tuple, P)))

    def half(P):
        h = []
        for p in P:
            while len(h) >= 2 and (h[-1][0] - h[-2][0]) * (p[1] - h[-2][1]) - (h[-1][1] - h[-2][1]) * (p[0] - h[-2][0]) <= 0:
                h.pop()
            h.append(p)
        return h
    return half(P)[:-1] + half(P[::-1])[:-1]


_h = _hull([p for b_ in campus['buildings'] for p in b_['pts']])
_cx = sum(p[0] for p in _h) / len(_h)
_cz = sum(p[1] for p in _h) / len(_h)
CAMPUS = [[_cx + (p[0] - _cx) * 1.14, _cz + (p[1] - _cz) * 1.14] for p in _h]
print('campus clip x %.0f..%.0f z %.0f..%.0f' % (min(p[0] for p in CAMPUS), max(p[0] for p in CAMPUS),
                                                 min(p[1] for p in CAMPUS), max(p[1] for p in CAMPUS)))
osm_w = [w_['pts'] for w_ in campus['water'] if len(w_['pts']) > 2]
osm_s = [s['pts'] for s in campus['sports'] if len(s['pts']) > 2]

# ---- trees ----
tree_px_min = int((1.6 / MPP2) ** 2 * 3.14)
tree_px_max = int((8.0 / MPP2) ** 2 * 3.14)
trees = []
for pix in blobs(g2, tree_px_min, tree_px_max):
    ys_ = np.array([p[0] for p in pix], float)
    xs_ = np.array([p[1] for p in pix], float)
    cy, cx = ys_.mean(), xs_.mean()
    r = math.sqrt(len(pix) / math.pi) * MPP2
    fill = len(pix) / ((np.ptp(ys_) + 1) * (np.ptp(xs_) + 1))
    if fill < 0.22:
        continue
    x, z = px2m(cx * ds + ds / 2, cy * ds + ds / 2)
    if polys_contains(osm_b, x, z) or polys_contains(osm_w, x, z) or not polys_contains([CAMPUS], x, z):
        continue
    trees.append({'c': [round(x, 1), round(z, 1)], 'r': round(min(6.5, max(2.0, r)), 1)})
print('trees', len(trees))

# ---- traced structures ----
tr_min = int((220.0) / (MPP2 ** 2))
tr_max = int((9000.0) / (MPP2 ** 2))
traced = []
for pix in blobs(b2, tr_min, tr_max):
    ys_ = np.array([p[0] for p in pix], float)
    xs_ = np.array([p[1] for p in pix], float)
    cy, cx = ys_.mean(), xs_.mean()
    x, z = px2m(cx * ds + ds / 2, cy * ds + ds / 2)
    if polys_contains(osm_b, x, z) or polys_contains(osm_w, x, z) or polys_contains(osm_s, x, z):
        continue
    if not polys_contains([CAMPUS], x, z):
        continue
    # local metres around centroid
    mxp = np.array([px2m(p[1] * ds + ds / 2, p[0] * ds + ds / 2)[0] for p in pix[::max(1, len(pix) // 400)]])
    mzp = np.array([px2m(p[1] * ds + ds / 2, p[0] * ds + ds / 2)[1] for p in pix[::max(1, len(pix) // 400)]])
    area = len(pix) * MPP2 ** 2
    cov = np.cov(np.vstack([mxp, mzp]))
    if not np.isfinite(cov).all():
        continue
    evals, evecs = np.linalg.eigh(cov)
    u = evecs[:, np.argmax(evals)]
    v = np.array([-u[1], u[0]])
    pu = (mxp - x) * u[0] + (mzp - z) * u[1]
    pv = (mxp - x) * v[0] + (mzp - z) * v[1]
    hu, hv = np.percentile(np.abs(pu), 98), np.percentile(np.abs(pv), 98)
    if hu < 1.5 or hv < 1.5:
        continue
    aspect = max(hu, hv) / max(1e-3, min(hu, hv))
    fill = area / (4 * hu * hv)
    if fill < 0.40 or aspect > 5:
        continue
    corners = []
    for su, sv in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        corners.append([round(x + u[0] * hu * su + v[0] * hv * sv, 1),
                        round(z + u[1] * hu * su + v[1] * hv * sv, 1)])
    conf = 'high' if area >= 400 and fill >= 0.7 else ('med' if area >= 150 else 'low')
    traced.append({'pts': corners, 'area': round(area), 'c': [round(x, 1), round(z, 1)], 'conf': conf})
print('traced', len(traced))

out = {'meta': {'mpp': round(MPP, 3), 'source': 'Esri World Imagery z18', 'method': 'blob trace, oriented rectangles'},
       'trees': trees, 'traced': traced}
json.dump(out, open(os.path.join(SITE, 'data', 'detail.json'), 'w'), separators=(',', ':'))
print('bytes', os.path.getsize(os.path.join(SITE, 'data', 'detail.json')))

# ---- ground cover texture: paved / bare against vegetation ----
_cb = CAMPUS
EX = (min(p[0] for p in _cb) - 30, max(p[0] for p in _cb) + 30,
      min(p[1] for p in _cb) - 30, max(p[1] for p in _cb) + 30)
GW = 1200
gw_m = (EX[1] - EX[0]) / GW
GH = max(64, int(round((EX[3] - EX[2]) / gw_m)))
gh_m = (EX[3] - EX[2]) / GH
out = np.zeros((GH, GW, 4), np.uint8)
out[:, :, :3] = 255
for gy in range(GH):
    z = EX[2] + (gy + 0.5) * gh_m
    for gx in range(GW):
        x = EX[0] + (gx + 0.5) * gw_m
        px, py = m2px(x, z)
        px, py = int(px), int(py)
        if px < 0 or py < 0 or px >= W or py >= H:
            continue
        r_, g_, b_ = int(mos[py, px, 0]), int(mos[py, px, 1]), int(mos[py, px, 2])
        lum_ = 0.3 * r_ + 0.59 * g_ + 0.11 * b_
        if g_ > r_ + 6 and g_ > b_ + 10 and lum_ > 24:
            continue
        if lum_ < 62:
            continue
        a = 255 if lum_ > 105 else int((lum_ - 62) / 43 * 255)
        out[gy, gx, 3] = a
Image.fromarray(out, 'RGBA').save(os.path.join(SITE, 'data', 'ground.png'))
json.dump({'bounds': [round(v, 1) for v in EX]}, open(os.path.join(SITE, 'data', 'ground.json'), 'w'))
print('ground.png', GW, GH, 'bounds', [round(v, 1) for v in EX], 'bytes', os.path.getsize(os.path.join(SITE, 'data', 'ground.png')))
