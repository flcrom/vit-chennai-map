import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';

/* ============================================================
   VIT Chennai — Campus Model
   Geometry: OpenStreetMap footprints, projected to local metres.
   Heights: OSM height tag, else OSM floor count x 3.2 m, else null.
   Sun: NOAA solar position for 12.8429 N, 80.1554 E, IST.
   ============================================================ */

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MOBILE = matchMedia('(max-width: 900px)').matches;
const FLOOR_M = 3.2;
const HOME = { pos: new THREE.Vector3(210, 330, 560), target: new THREE.Vector3(-300, 0, -50) };
if (MOBILE) { HOME.pos.set(330, 720, 1010); HOME.target.set(-70, 0, 30); }


const PALETTE = {
  mono: {
    bg: 0x08090a, ground: 0x2f333a, site: 0x3a3f47, grass: 0x32373d,
    grid: 0xffffff, gridA: 0.05, gridB: 0.10,
    road: 0x444a53, roadEdge: 0xffffff, roadEdgeA: 0.10, kerb: 0x585e66, mark: 0xffffff, markA: 0.20,
    water: 0x1b1e22, waterShore: 0x2a2e33, waterEdge: 0xffffff, waterEdgeA: 0.30,
    sport: 0x383d45, sportEdge: 0xffffff, sportEdgeA: 0.26, markLine: 0xffffff, markLineA: 0.18,
    area: 0x353a42, areaEdge: 0xffffff, areaEdgeA: 0.14,
    bldg: 0x7b8086, bldgUnknown: 0x4d5157, bldgTraced: 0x5f6369,
    roof: 0x5d6167, parapet: 0x878b91, plant: 0x6f7379, balcony: 0x82868c,
    bldgEdge: 0xffffff, bldgEdgeA: 0.40, bldgEdgeSel: 1.0,
    floor: 0xffffff, floorA: 0.16,
    trunk: 0x2b2f34, canopy: 0x4a5158, paved: 0x585d64,
    brick: 0x6e737a, ablockWhite: 0x9ba1a8,
    ambient: 0xffffff, ambientI: 0.50, sunI: 1.55, sunColor: 0xffffff
  },
  colour: {
    bg: 0xd6e0da, ground: 0x5c7a42, site: 0x76854f, grass: 0x5c7a42,
    grid: 0x000000, gridA: 0.035, gridB: 0.07,
    road: 0x4b4e53, roadEdge: 0x2b2d30, roadEdgeA: 0.45, kerb: 0xc9c3b2, mark: 0xf2ecdd, markA: 0.50,
    water: 0x2f6f8a, waterShore: 0x557f63, waterEdge: 0x1d4a5e, waterEdgeA: 0.45,
    sport: 0x5d7a45, sportEdge: 0x2f4326, sportEdgeA: 0.55, markLine: 0xf4f1e4, markLineA: 0.65,
    area: 0x8d8878, areaEdge: 0x5f5b4f, areaEdgeA: 0.45,
    bldg: 0xd9d2c4, bldgUnknown: 0xbdb6a8, bldgTraced: 0xc7bfae,
    roof: 0xa9a49a, parapet: 0xe6e0d2, plant: 0x9c968b, balcony: 0xcfc8b8,
    bldgEdge: 0x2c2a26, bldgEdgeA: 0.28, bldgEdgeSel: 1.0,
    floor: 0x2c2a26, floorA: 0.10,
    trunk: 0x5a4630, canopy: 0x3f6b34, paved: 0xd2c9b4,
    brick: 0x9a4a38, ablockWhite: 0xe9e5db,
    ambient: 0xfff3e0, ambientI: 0.80, sunI: 1.45, sunColor: 0xfff6e8
  }
};
const state = {
  data: null,
  theme: 'mono',
  selected: null,
  hovered: null,
  timeMode: 'live',
  minutes: 0,
  buildingById: new Map(),
  labels: [],
  listRows: new Map(),
  intro: { t0: 0, done: false, cameraFrom: new THREE.Vector3(), cameraTo: new THREE.Vector3() },
  fly: null
};

/* ------------------------------------------------------------
   Boot
   ------------------------------------------------------------ */

const canvas = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setClearColor(PALETTE.mono.bg, 1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(34, innerWidth / innerHeight, 5, 9000);
camera.position.copy(HOME.pos);

const controls = new OrbitControls(camera, canvas);
controls.target.copy(HOME.target);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.rotateSpeed = 0.5;
controls.zoomSpeed = 0.9;
controls.panSpeed = 0.8;
controls.minDistance = 45;
controls.maxDistance = 2600;
controls.minPolarAngle = 0.12;
controls.maxPolarAngle = 1.44;
controls.screenSpacePanning = false;
controls.update();

const hemi = new THREE.AmbientLight(PALETTE.mono.ambient, PALETTE.mono.ambientI);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xffffff, PALETTE.mono.sunI);
sun.castShadow = false;
scene.add(sun);
scene.add(sun.target);

const groups = {
  ground: new THREE.Group(),
  roads: new THREE.Group(),
  water: new THREE.Group(),
  sports: new THREE.Group(),
  areas: new THREE.Group(),
  buildings: new THREE.Group(),
  trees: new THREE.Group(),
  lines: new THREE.Group()
};
Object.values(groups).forEach(g => scene.add(g));

const mat = {};       // theme-driven materials
const geomCache = [];

/* ------------------------------------------------------------
   Helpers
   ------------------------------------------------------------ */

const easeOut = t => 1 - Math.pow(1 - t, 3);
const easeInOut = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function signedArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

/** Shape in (east, north); winding forced counter-clockwise so extrusions face out. */
function toShape(pts) {
  const ordered = signedArea(pts) < 0 ? pts.slice().reverse() : pts;
  const s = new THREE.Shape();
  ordered.forEach((p, i) => i ? s.lineTo(p[0], -p[1]) : s.moveTo(p[0], -p[1]));
  s.closePath();
  return s;
}

function flatGeom(pts, y) {
  const shape = toShape(pts);
  const g = new THREE.ShapeGeometry(shape, 1);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  const n = g.attributes.position.count;
  const normals = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) normals[i * 3 + 1] = 1;
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return g;
}

function loopGeom(pts, y, close = true) {
  const arr = [];
  for (let i = 0; i < pts.length - (close ? 0 : 1); i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    arr.push(a[0], y, a[1], b[0], y, b[1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
  return g;
}

/** Ribbon polygon for a road polyline. */
function ribbon(pts, width) {
  if (pts.length < 2) return null;
  const half = width / 2;
  const left = [], right = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const prev = pts[i - 1] || p;
    const next = pts[i + 1] || p;
    let dx = next[0] - prev[0], dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len; dz /= len;
    const nx = -dz, nz = dx;
    let w = half;
    if (i > 0 && i < pts.length - 1) {
      // miter: keep the offset roughly constant on tight joins
      const ax = p[0] - prev[0], az = p[1] - prev[1];
      const bx = next[0] - p[0], bz = next[1] - p[1];
      const la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1;
      const dot = (ax / la) * (bx / lb) + (az / la) * (bz / lb);
      const miter = 1 / Math.max(0.45, Math.sqrt(Math.max(0.05, (1 + dot) / 2)));
      w = half * Math.min(miter, 2.2);
    }
    left.push([p[0] + nx * w, p[1] + nz * w]);
    right.push([p[0] - nx * w, p[1] - nz * w]);
  }
  const poly = left.concat(right.reverse());
  return poly;
}

/** Even-odd clip of an axis-aligned line against a polygon; returns [start,end] pairs along the axis. */
function clipLine(poly, axis, value) {
  const hits = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const av = axis === 'x' ? a[0] : a[1];
    const bv = axis === 'x' ? b[0] : b[1];
    if ((av <= value && bv > value) || (bv <= value && av > value)) {
      const t = (value - av) / (bv - av);
      hits.push((axis === 'x' ? a[1] : a[0]) + t * ((axis === 'x' ? b[1] : b[0]) - (axis === 'x' ? a[1] : a[0])));
    }
  }
  hits.sort((p, q) => p - q);
  const segs = [];
  for (let i = 0; i + 1 < hits.length; i += 2) segs.push([hits[i], hits[i + 1]]);
  return segs;
}

/* ------------------------------------------------------------
   Materials
   ------------------------------------------------------------ */

const STYLES = ['glazed', 'punched', 'hostel', 'plain'];
const TEX = {};

/* One canvas per facade style: 2 bays wide, 1 floor tall, white wall so the
   material colour tints it per theme. Dark pixels are the glazing. */
function facadeTex(style) {
  if (TEX[style]) return TEX[style];
  const w = 256, h = 128;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d');
  const ink = '#2e2e2e';
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h);
  if (style === 'glazed') {
    x.fillStyle = '#e2e2e2'; x.fillRect(0, h * 0.24, w, h * 0.06);
    x.fillStyle = ink; x.fillRect(0, h * 0.30, w, h * 0.50);
    x.fillStyle = '#8f8f8f';
    for (let i = 0; i <= 8; i++) x.fillRect(i * 32 - 1, h * 0.30, 2, h * 0.50);
    x.fillStyle = '#cfcfcf'; x.fillRect(0, h * 0.80, w, 4);
  } else if (style === 'punched') {
    for (let b = 0; b < 2; b++) {
      for (let j = 0; j < 3; j++) {
        x.fillStyle = ink;
        x.fillRect(14 + b * 128 + j * 38, h * 0.24, 24, h * 0.42);
        x.fillStyle = '#a8a8a8';
        x.fillRect(14 + b * 128 + j * 38, h * 0.24, 24, 3);
      }
    }
    x.fillStyle = '#d8d8d8'; x.fillRect(0, h * 0.78, w, 3);
  } else if (style === 'hostel') {
    x.fillStyle = ink; x.fillRect(6, h * 0.26, w - 12, h * 0.40);
    x.fillStyle = '#9a9a9a';
    for (let i = 0; i < 6; i++) x.fillRect(6 + i * 42, h * 0.26, 3, h * 0.40);
    x.fillStyle = '#f0f0f0'; x.fillRect(0, h * 0.16, w, 7);
    x.fillStyle = '#c4c4c4'; x.fillRect(0, h * 0.68, w, 5);
    x.fillStyle = '#e6e6e6'; x.fillRect(0, h * 0.90, w, 3);
  } else {
    x.fillStyle = '#eaeaea'; x.fillRect(0, h * 0.86, w, 3);
    x.fillStyle = '#f4f4f4'; x.fillRect(0, 0, w, 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  t.colorSpace = THREE.SRGBColorSpace;
  TEX[style] = t;
  return t;
}

function noiseTex(base, amp) {
  const N = 128;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const x = c.getContext('2d');
  const img = x.createImageData(N, N);
  for (let i = 0; i < N * N; i++) {
    const v = 255 - amp + Math.random() * amp * 2;
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(160, 160);
  return t;
}

function makeMaterials() {
  const p = PALETTE[state.theme];
  mat.ground = new THREE.MeshLambertMaterial({ color: p.grass, map: noiseTex(p.grass, 10) });
  mat.site = new THREE.MeshLambertMaterial({ color: p.site, map: noiseTex(p.site, 6) });
  mat.road = new THREE.MeshLambertMaterial({ color: p.road });
  mat.kerb = new THREE.MeshLambertMaterial({ color: p.kerb });
  mat.paved = new THREE.MeshLambertMaterial({ color: p.paved, map: state.groundTex || null, transparent: true, depthWrite: false });
  mat.water = new THREE.MeshLambertMaterial({ color: p.water });
  mat.waterShore = new THREE.MeshLambertMaterial({ color: p.waterShore });
  mat.sport = new THREE.MeshLambertMaterial({ color: p.sport });
  mat.area = new THREE.MeshLambertMaterial({ color: p.area });
  mat.roof = new THREE.MeshLambertMaterial({ color: p.roof, side: THREE.DoubleSide });
  mat.parapet = new THREE.MeshLambertMaterial({ color: p.parapet, side: THREE.DoubleSide });
  mat.plant = new THREE.MeshLambertMaterial({ color: p.plant });
  mat.balcony = new THREE.MeshLambertMaterial({ color: p.balcony, side: THREE.DoubleSide });
  mat.trunk = new THREE.MeshLambertMaterial({ color: p.trunk });
  mat.canopy = new THREE.MeshLambertMaterial({ color: p.canopy, flatShading: true });

  mat.facade = {};
  for (const st of STYLES) {
    const tex = facadeTex(st);
    for (const [k, em] of [['base', 0], ['hover', 0.10], ['sel', 0.20]]) {
      mat.facade[st + ':' + k] = new THREE.MeshLambertMaterial({
        map: tex, color: p.bldg, side: THREE.DoubleSide,
        emissive: new THREE.Color(p.bldgEdge), emissiveIntensity: em
      });
    }
    mat.facade[st + ':traced'] = new THREE.MeshLambertMaterial({
      map: tex, color: p.bldgTraced, side: THREE.DoubleSide
    });
    mat.facade[st + ':unknown'] = new THREE.MeshLambertMaterial({
      map: tex, color: p.bldgUnknown, side: THREE.DoubleSide
    });
  }

  mat.ablock = {};
  for (const k of ['brick', 'white']) {
    const base = k === 'brick' ? p.brick : p.ablockWhite;
    for (const [v, em] of [['base', 0], ['hover', 0.10], ['sel', 0.20]]) {
      mat.ablock[k + ':' + v] = new THREE.MeshLambertMaterial({
        map: k === 'brick' ? brickTex() : facadeTex('punched'), color: base, side: THREE.DoubleSide,
        emissive: new THREE.Color(p.bldgEdge), emissiveIntensity: em
      });
    }
  }

  const lineMat = (c, a) => new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: a });
  mat.gridA = lineMat(p.grid, p.gridA);
  mat.gridB = lineMat(p.grid, p.gridB);
  mat.boundary = new THREE.LineDashedMaterial({ color: p.bldgEdge, transparent: true, opacity: p.bldgEdgeA, dashSize: 6, gapSize: 5 });
  mat.roadEdge = lineMat(p.roadEdge, p.roadEdgeA);
  mat.mark = lineMat(p.mark, p.markA);
  mat.markLine = lineMat(p.markLine, p.markLineA);
  mat.waterEdge = lineMat(p.waterEdge, p.waterEdgeA);
  mat.sportEdge = lineMat(p.sportEdge, p.sportEdgeA);
  mat.areaEdge = lineMat(p.areaEdge, p.areaEdgeA);
  mat.floor = lineMat(p.floor, p.floorA);
  mat.bldgEdge = lineMat(p.bldgEdge, p.bldgEdgeA);
  mat.bldgEdgeHi = lineMat(p.bldgEdge, p.bldgEdgeSel);

  hemi.color.setHex(p.ambient);
  hemi.intensity = p.ambientI;
  sun.intensity = p.sunI;
  sun.color.setHex(p.sunColor);
}
/* ------------------------------------------------------------
   Build
   ------------------------------------------------------------ */

function wallGeometry(pts, h, bay, floors) {
  const pos = [], uv = [];
  const n = pts.length;
  let run = 0;
  const vTop = Math.max(1, floors);
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.6) continue;
    const u0 = run / bay, u1 = (run + len) / bay;
    run += len;
    pos.push(a[0], 0, a[1], b[0], 0, b[1], b[0], h, b[1]);
    uv.push(u0, 0, u1, 0, u1, vTop);
    pos.push(a[0], 0, a[1], b[0], h, b[1], a[0], h, a[1]);
    uv.push(u0, 0, u1, vTop, u0, vTop);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

function roofGeometry(pts, y) {
  const v2 = pts.map(q => new THREE.Vector2(q[0], q[1]));
  const tris = THREE.ShapeUtils.triangulateShape(v2, []);
  const pos = [];
  for (const t of tris) for (const i of t) pos.push(pts[i][0], y, pts[i][1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function offsetPts(pts, cx, cz, d) {
  return pts.map(q => {
    const dx = q[0] - cx, dz = q[1] - cz;
    const L = Math.hypot(dx, dz) || 1;
    return [q[0] + dx / L * d, q[1] + dz / L * d];
  });
}

/* one flat ring between two loops at the same height */
function ringGeometry(outer, inner, y) {
  const pos = [];
  const n = outer.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = outer[i], b = outer[j], c = inner[j], d = inner[i];
    pos.push(a[0], y, a[1], b[0], y, b[1], c[0], y, c[1]);
    pos.push(a[0], y, a[1], c[0], y, c[1], d[0], y, d[1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/* vertical skirt between two loops of the same footprint at two heights */
function skirtGeometry(loop, y0, y1) {
  const pos = [];
  const n = loop.length;
  for (let i = 0; i < n; i++) {
    const a = loop[i], b = loop[(i + 1) % n];
    pos.push(a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1]);
    pos.push(a[0], y0, a[1], b[0], y1, b[1], a[0], y1, a[1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function outlineGeometry(pts, h) {
  const pos = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    pos.push(a[0], 0.02, a[1], b[0], 0.02, b[1]);
    pos.push(a[0], h, a[1], b[0], h, b[1]);
    pos.push(a[0], 0.02, a[1], a[0], h, a[1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

/* A block: alternating brick and white vertical strips with punched windows,
   the drum and its white cap at the west end, a low podium, and balcony slabs. */
function stripGeometry(pts, h, bay, floors, pick) {
  const pos = [], uv = [];
  const n = pts.length;
  const strip = 7.5;
  let run = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 0.8) continue;
    const segs = Math.max(1, Math.round(len / strip));
    for (let k = 0; k < segs; k++) {
      const t0 = k / segs, t1 = (k + 1) / segs;
      const p0 = [a[0] + dx * t0, a[1] + dz * t0];
      const p1 = [a[0] + dx * t1, a[1] + dz * t1];
      const segLen = len / segs;
      const pat = [0, 1, 1, 2];
      const idx = (k + Math.round(run / strip) + 4000) % 4;
      const key = pat[idx] === 2 ? 'white' : 'brick';
      if (key !== pick) continue;
      const u0 = 0, u1 = segLen / (key === 'white' ? 7.5 : bay);
      pos.push(p0[0], 0, p0[1], p1[0], 0, p1[1], p1[0], h, p1[1]);
      uv.push(u0, 0, u1, 0, u1, floors);
      pos.push(p0[0], 0, p0[1], p1[0], h, p1[1], p0[0], h, p0[1]);
      uv.push(u0, 0, u1, floors, u0, floors);
    }
    run += len;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/* brick laid with pale horizontal coursing, which is what makes the strips read */
function brickTex() {
  if (TEX.brick) return TEX.brick;
  const w = 128, h = 128;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h);
  x.fillStyle = '#d8d8d8';
  for (let i = 0; i < 16; i++) x.fillRect(0, i * 8, w, 2);
  x.fillStyle = '#bdbdbd';
  for (let i = 0; i < 16; i++) {
    const off = (i % 2) ? 16 : 0;
    for (let j = 0; j < 8; j++) x.fillRect(off + j * 32, i * 8, 2, 8);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  t.colorSpace = THREE.SRGBColorSpace;
  TEX.brick = t;
  return t;
}

function roofGeometryHole(pts, hole, y) {
  const sh = new THREE.Shape(pts.map(q => new THREE.Vector2(q[0], q[1])));
  const hp = new THREE.Path(hole.map(q => new THREE.Vector2(q[0], q[1])));
  sh.holes.push(hp);
  const g = new THREE.ShapeGeometry(sh);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  g.computeVertexNormals();
  return g;
}

function styleFor(b) {
  const lv = b.levels || 0;
  if (lv >= 10) return 'hostel';
  if (lv >= 5) return 'glazed';
  if (lv >= 2) return 'punched';
  return 'plain';
}

function seedRand(seed) {
  let s = 0;
  for (let i = 0; i < seed.length; i++) s = (s * 31 + seed.charCodeAt(i)) >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function build(data, detail, ground) {
  state.data = data;
  const { buildings, roads, water, sports, areas, pois } = data;

  /* ground: the mapped extent, not OSM's unreliable campus polygon */
  const g = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), mat.ground);
  g.rotation.x = -Math.PI / 2;
  g.position.y = -0.4;
  g.receiveShadow = true;
  g.userData.matKey = 'ground';
  groups.ground.add(g);

  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const poly of buildings.map(b => b.pts).concat(roads.map(r => r.pts), sports.map(x => x.pts), water.map(x => x.pts))) {
    for (const q of poly) {
      minX = Math.min(minX, q[0]); maxX = Math.max(maxX, q[0]);
      minZ = Math.min(minZ, q[1]); maxZ = Math.max(maxZ, q[1]);
    }
  }
  const pad = 45;
  const ext = { minX: minX - pad, maxX: maxX + pad, minZ: minZ - pad, maxZ: maxZ + pad };
  state.extent = ext;

  const rect = [[ext.minX, ext.minZ], [ext.maxX, ext.minZ], [ext.maxX, ext.maxZ], [ext.minX, ext.maxZ]];
  const site = new THREE.Mesh(flatGeom(rect, -0.2), mat.site);
  site.receiveShadow = true;
  site.userData.matKey = 'site';
  groups.ground.add(site);

  if (ground && ground.tex) {
    const b = ground.bounds;
    const w = b[1] - b[0], d = b[3] - b[2];
    const pg = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat.paved);
    pg.rotation.x = -Math.PI / 2;
    pg.position.set(b[0] + w / 2, -0.15, b[2] + d / 2);
    pg.userData.matKey = 'paved';
    groups.ground.add(pg);
  }

  const step = 50;
  const minor = [], major = [];
  for (let x = Math.floor(ext.minX / step) * step; x <= ext.maxX; x += step) {
    const arr = (x % 250 === 0) ? major : minor;
    arr.push(x, 0.02, ext.minZ, x, 0.02, ext.maxZ);
  }
  for (let z = Math.floor(ext.minZ / step) * step; z <= ext.maxZ; z += step) {
    const arr = (z % 250 === 0) ? major : minor;
    arr.push(ext.minX, 0.02, z, ext.maxX, 0.02, z);
  }
  const mk = (arr, m, key) => {
    if (!arr.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    const ls = new THREE.LineSegments(geo, m);
    ls.userData.matKey = key;
    groups.ground.add(ls);
  };
  mk(minor, mat.gridA, 'gridA');
  mk(major, mat.gridB, 'gridB');

  /* water: shore ring under the surface so the edge reads */
  for (const w of water) {
    if (w.pts.length < 3) continue;
    const cx = w.pts.reduce((a, q) => a + q[0], 0) / w.pts.length;
    const cz = w.pts.reduce((a, q) => a + q[1], 0) / w.pts.length;
    const shore = offsetPts(w.pts, cx, cz, 2.5);
    const sh = new THREE.Mesh(flatGeom(shore, 0.05), mat.waterShore);
    sh.userData.matKey = 'waterShore';
    groups.water.add(sh);
    const m = new THREE.Mesh(flatGeom(w.pts, 0.07), mat.water);
    m.userData.matKey = 'water';
    groups.water.add(m);
    const e = new THREE.Line(loopGeom(w.pts, 0.09), mat.waterEdge);
    e.userData.matKey = 'waterEdge';
    groups.water.add(e);
  }

  /* sports: surface, boundary line, and a centre line across the long axis */
  for (const s of sports) {
    if (s.pts.length < 3) continue;
    const m = new THREE.Mesh(flatGeom(s.pts, 0.05), mat.sport);
    m.receiveShadow = true;
    m.userData.matKey = 'sport';
    groups.sports.add(m);
    const cx = s.pts.reduce((a, q) => a + q[0], 0) / s.pts.length;
    const cz = s.pts.reduce((a, q) => a + q[1], 0) / s.pts.length;
    const inset = offsetPts(s.pts, cx, cz, -1.6);
    const e = new THREE.Line(loopGeom(inset, 0.07), mat.sportEdge);
    e.userData.matKey = 'sportEdge';
    groups.sports.add(e);
    const e2 = new THREE.Line(loopGeom(s.pts, 0.07), mat.markLine);
    e2.userData.matKey = 'markLine';
    groups.sports.add(e2);
    let rx = -Infinity, rz = -Infinity;
    for (const q of s.pts) { rx = Math.max(rx, Math.abs(q[0] - cx)); rz = Math.max(rz, Math.abs(q[1] - cz)); }
    const mid = rx >= rz
      ? [[cx, cz - rz * 0.92], [cx, cz + rz * 0.92]]
      : [[cx - rx * 0.92, cz], [cx + rx * 0.92, cz]];
    const cl = new THREE.BufferGeometry();
    cl.setAttribute('position', new THREE.Float32BufferAttribute([mid[0][0], 0.08, mid[0][1], mid[1][0], 0.08, mid[1][1]], 3));
    const cm = new THREE.Line(cl, mat.markLine);
    cm.userData.matKey = 'markLine';
    groups.sports.add(cm);
  }

  /* areas: parking, plazas, sites */
  for (const a of areas) {
    if (a.pts.length < 3) continue;
    const m = new THREE.Mesh(flatGeom(a.pts, 0.04), mat.area);
    m.receiveShadow = true;
    m.userData.matKey = 'area';
    groups.areas.add(m);
    const e = new THREE.Line(loopGeom(a.pts, 0.06), mat.areaEdge);
    e.userData.matKey = 'areaEdge';
    groups.areas.add(e);
  }

  /* roads: kerb ribbon under the carriageway, centre dashes on the wider ones */
  for (const r of roads) {
    const kerb = ribbon(r.pts, r.width + 2.4);
    if (kerb) {
      const k = new THREE.Mesh(flatGeom(kerb, 0.055), mat.kerb);
      k.receiveShadow = true;
      k.userData.matKey = 'kerb';
      groups.roads.add(k);
    }
    const poly = ribbon(r.pts, r.width);
    if (!poly) continue;
    const m = new THREE.Mesh(flatGeom(poly, 0.09), mat.road);
    m.receiveShadow = true;
    m.userData.matKey = 'road';
    groups.roads.add(m);
    const e = new THREE.Line(loopGeom(poly, 0.11), mat.roadEdge);
    e.userData.matKey = 'roadEdge';
    groups.roads.add(e);
    if (r.width >= 5.4 && r.pts.length >= 2) {
      const pos = [];
      for (let i = 0; i < r.pts.length - 1; i++) {
        pos.push(r.pts[i][0], 0.12, r.pts[i][1], r.pts[i + 1][0], 0.12, r.pts[i + 1][1]);
      }
      const lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      const dash = new THREE.LineSegments(lg, mat.mark);
      dash.userData.matKey = 'mark';
      groups.roads.add(dash);
    }
  }

  /* buildings */
  for (const b of buildings) {
    if (b.pts.length < 3) continue;
    const known = b.height != null;
    const h = known ? b.height : FLOOR_M;
    const floors = known ? Math.max(1, Math.round(h / FLOOR_M)) : 1;
    const style = styleFor(b);
    const bay = style === 'hostel' ? 4.2 : style === 'glazed' ? 3.8 : 3.4;

    const holder = new THREE.Group();
    const isA = /Mens Hostel A/i.test(b.name || '');
    const walls = new THREE.Mesh(
      isA ? stripGeometry(b.pts, h, 3.6, floors, 'white') : wallGeometry(b.pts, h, bay, floors),
      isA ? mat.ablock['white:base'] : mat.facade[style + ':' + (known ? 'base' : 'unknown')]);
    walls.castShadow = true;
    walls.receiveShadow = true;
    walls.userData.id = b.id;
    holder.add(walls);

    const extras = [];
    if (isA) {
      const brick = new THREE.Mesh(stripGeometry(b.pts, h, 3.6, floors, 'brick'), mat.ablock['brick:base']);
      brick.castShadow = true;
      brick.receiveShadow = true;
      brick.userData.id = b.id;
      holder.add(brick);
      extras.push({ mesh: brick, key: 'brick' });
      extras.push({ mesh: walls, key: 'white' });

      /* the court between the two long wings: the footprint inset 13 m,
         read against the oblique aerial and the satellite mosaic */
      const COURT = [[-369.4,-176.1],[-366.2,-181.4],[-365.3,-178.4],[-360.5,-176.6],
        [-351.2,-168.5],[-343.9,-161.5],[-313.3,-121.5],[-292.0,-147.4],[-304.7,-185.1],
        [-313.3,-192.2],[-321.3,-188.8],[-337.8,-203.2],[-339.0,-208.2],[-333.2,-206.5]];
      const courtWalls = new THREE.Mesh(skirtGeometry(COURT, 0, h), mat.ablock['white:base']);
      courtWalls.userData.id = b.id;
      holder.add(courtWalls);
      extras.push({ mesh: courtWalls, key: 'white' });
      const courtFloor = new THREE.Mesh(flatGeom(COURT, 0.06), mat.area);
      courtFloor.userData.matKey = 'area';
      holder.add(courtFloor);

      /* front anchor: the wall nearest the court's west end, where the glazed
         core runs full height and the helipad sits above it */
      let FR = null;
      for (let i = 0; i < b.pts.length; i++) {
        const p0 = b.pts[i], p1 = b.pts[(i + 1) % b.pts.length];
        const dx = p1[0] - p0[0], dz = p1[1] - p0[1];
        const L2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((-338 - p0[0]) * dx + (-178 - p0[1]) * dz) / L2));
        const qx = p0[0] + t * dx, qz = p0[1] + t * dz;
        const d = Math.hypot(-338 - qx, -178 - qz);
        if (!FR || d < FR.d) FR = { d, qx, qz, ang: Math.atan2(dx, dz) };
      }
      let fnx = Math.cos(FR.ang), fnz = -Math.sin(FR.ang);
      if ((FR.qx + fnx * 2 - b.centroid[0]) ** 2 + (FR.qz + fnz * 2 - b.centroid[1]) ** 2
        < (FR.qx - b.centroid[0]) ** 2 + (FR.qz - b.centroid[1]) ** 2) { fnx = -fnx; fnz = -fnz; }

      /* the glazed core: a full-height glass slot in a white surround */
      const surround = new THREE.Mesh(new THREE.BoxGeometry(13, h, 1.2), mat.ablock['white:base']);
      surround.position.set(FR.qx + fnx * 0.5, h / 2, FR.qz + fnz * 0.5);
      surround.rotation.y = FR.ang + Math.PI / 2;
      surround.castShadow = true;
      surround.userData.id = b.id;
      holder.add(surround);
      extras.push({ mesh: surround, key: 'white' });
      const glassCore = new THREE.Mesh(new THREE.PlaneGeometry(8.6, h - 1.2), mat.facade['glazed:base']);
      glassCore.position.set(FR.qx + fnx * 1.15, h / 2, FR.qz + fnz * 1.15);
      glassCore.rotation.y = FR.ang + Math.PI / 2 + Math.PI;
      holder.add(glassCore);

      /* the helipad: a raised circular platform above the glazed core,
         projecting past the wall line, brick clad at the rim, white curved
         fascia above it, a flat landing surface on top */
      const HX = FR.qx + fnx * 2.6, HZ = FR.qz + fnz * 2.6;
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(10, 10, 3.6, 44, 1, true), mat.ablock['brick:base']);
      pad.position.set(HX, h + 0.4, HZ);
      pad.userData.id = b.id;
      pad.castShadow = true;
      holder.add(pad);
      extras.push({ mesh: pad, key: 'brick' });
      const fascia = new THREE.Mesh(new THREE.CylinderGeometry(10.55, 10.55, 1.5, 44, 1, true), mat.parapet);
      fascia.position.set(HX, h + 2.95, HZ);
      fascia.userData.matKey = 'parapet';
      holder.add(fascia);
      const padDeck = new THREE.Mesh(new THREE.CylinderGeometry(10.55, 10.55, 0.45, 44), mat.roof);
      padDeck.position.set(HX, h + 3.75, HZ);
      padDeck.userData.matKey = 'roof';
      holder.add(padDeck);

      /* solar arrays, on the roof clear of the court */
      const panelMat = new THREE.MeshLambertMaterial({ color: 0x2b3238 });
      for (const [px, pz] of [[-330, -198], [-330, -190]]) {
        const pn = new THREE.Mesh(new THREE.BoxGeometry(15, 0.3, 7.4), panelMat);
        pn.position.set(px, h + 0.55, pz);
        pn.castShadow = true;
        holder.add(pn);
      }
      for (const [px, pz] of [[-296, -172], [-296, -160]]) {
        const pn = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.3, 11), panelMat);
        pn.position.set(px, h + 0.55, pz);
        pn.castShadow = true;
        holder.add(pn);
      }

      /* balcony slabs and the low podium on the long elevation */
      let bi = 0, bl = 0;
      for (let i = 0; i < b.pts.length; i++) {
        const a2 = b.pts[i], c2 = b.pts[(i + 1) % b.pts.length];
        const L = Math.hypot(c2[0] - a2[0], c2[1] - a2[1]);
        if (L > bl) { bl = L; bi = i; }
      }
      const a2 = b.pts[bi], c2 = b.pts[(bi + 1) % b.pts.length];
      const mx = (a2[0] + c2[0]) / 2, mz = (a2[1] + c2[1]) / 2;
      let nx = -(c2[1] - a2[1]), nz = c2[0] - a2[0];
      const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
      if ((mx + nx * 3 - b.centroid[0]) ** 2 + (mz + nz * 3 - b.centroid[1]) ** 2 < (mx - b.centroid[0]) ** 2 + (mz - b.centroid[1]) ** 2) { nx = -nx; nz = -nz; }
      const ang = Math.atan2(nx, nz);
      for (let f = 1; f < floors; f += 1) {
        const slab = new THREE.Mesh(new THREE.BoxGeometry(14, 0.28, 2.4), mat.parapet);
        slab.position.set(mx + nx * 1.2, f * FLOOR_M, mz + nz * 1.2);
        slab.rotation.y = ang;
        slab.userData.matKey = 'parapet';
        holder.add(slab);
      }
      const pod = new THREE.Mesh(new THREE.BoxGeometry(Math.min(56, bl * 0.8), 4.4, 9), mat.ablock['brick:base']);
      pod.position.set(mx + nx * 5.4, 2.2, mz + nz * 5.4);
      pod.rotation.y = ang;
      pod.castShadow = true;
      pod.userData.id = b.id;
      holder.add(pod);
      extras.push({ mesh: pod, key: 'brick' });
      const podRoof = new THREE.Mesh(new THREE.BoxGeometry(Math.min(56, bl * 0.8) + 1.2, 0.35, 10), mat.parapet);
      podRoof.position.set(mx + nx * 5.4, 4.55, mz + nz * 5.4);
      podRoof.rotation.y = ang;
      podRoof.userData.matKey = 'parapet';
      holder.add(podRoof);
    }

    const roof = isA
      ? new THREE.Mesh(roofGeometryHole(b.pts, [[-369.4,-176.1],[-366.2,-181.4],[-365.3,-178.4],[-360.5,-176.6],[-351.2,-168.5],[-343.9,-161.5],[-313.3,-121.5],[-292.0,-147.4],[-304.7,-185.1],[-313.3,-192.2],[-321.3,-188.8],[-337.8,-203.2],[-339.0,-208.2],[-333.2,-206.5]], h), mat.roof)
      : new THREE.Mesh(roofGeometry(b.pts, h), mat.roof);
    roof.userData.matKey = 'roof';
    roof.receiveShadow = true;
    holder.add(roof);

    /* parapet: a 0.9 m upstand on the roof edge */
    const cx = b.centroid[0], cz = b.centroid[1];
    const out = offsetPts(b.pts, cx, cz, 0.22);
    const par = new THREE.Mesh(skirtGeometry(out, h - 0.05, h + 0.9), mat.parapet);
    par.userData.matKey = 'parapet';
    holder.add(par);
    const cap = new THREE.Mesh(ringGeometry(out, b.pts, h + 0.9), mat.parapet);
    cap.userData.matKey = 'parapet';
    holder.add(cap);

    /* balcony bands on the hostel towers */
    if (style === 'hostel' && floors >= 6) {
      const bands = [];
      const bal = offsetPts(b.pts, cx, cz, 0.85);
      for (let f = 2; f < floors; f++) {
        const y = f * FLOOR_M;
        bands.push(ringGeometry(bal, b.pts, y));
        bands.push(skirtGeometry(bal, y - 0.32, y));
      }
      for (const bg of bands) {
        const bm = new THREE.Mesh(bg, mat.balcony);
        bm.userData.matKey = 'balcony';
        holder.add(bm);
      }
    }

    /* rooftop plant and tanks, placed inside the footprint from a seeded rng */
    const rnd = seedRand(b.id);
    const area = Math.abs(signedArea(b.pts));
    if (area > 350 && b.pts.length >= 4) {
      const nBox = area > 2500 ? 3 : area > 900 ? 2 : 1;
      for (let i = 0; i < nBox; i++) {
        const w = 3 + rnd() * Math.min(9, Math.sqrt(area) * 0.18);
        const d = 3 + rnd() * Math.min(7, Math.sqrt(area) * 0.14);
        const bh = 1.2 + rnd() * 1.8;
        const ox = (rnd() - 0.5) * Math.sqrt(area) * 0.34;
        const oz = (rnd() - 0.5) * Math.sqrt(area) * 0.34;
        const box = new THREE.Mesh(new THREE.BoxGeometry(w, bh, d), mat.plant);
        box.position.set(cx + ox, h + 0.9 + bh / 2, cz + oz);
        box.rotation.y = rnd() * Math.PI;
        box.userData.matKey = 'plant';
        box.castShadow = true;
        holder.add(box);
      }
      if (style === 'hostel' || floors >= 5) {
        const tk = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 3.4, 10), mat.plant);
        tk.position.set(cx - Math.sqrt(area) * 0.12, h + 0.9 + 1.7, cz + Math.sqrt(area) * 0.1);
        tk.userData.matKey = 'plant';
        tk.castShadow = true;
        holder.add(tk);
      }
    }

    /* entrance canopy on the longest edge, at first floor level */
    if (area > 500) {
      let best = 0, bi = 0;
      for (let i = 0; i < b.pts.length; i++) {
        const a = b.pts[i], c = b.pts[(i + 1) % b.pts.length];
        const L = Math.hypot(c[0] - a[0], c[1] - a[1]);
        if (L > best) { best = L; bi = i; }
      }
      const a = b.pts[bi], c = b.pts[(bi + 1) % b.pts.length];
      const mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2;
      let nx = -(c[1] - a[1]), nz = c[0] - a[0];
      const nl = Math.hypot(nx, nz) || 1;
      nx /= nl; nz /= nl;
      if ((mx + nx * 3 - cx) ** 2 + (mz + nz * 3 - cz) ** 2 < (mx - cx) ** 2 + (mz - cz) ** 2) { nx = -nx; nz = -nz; }
      const cw = Math.min(14, best * 0.34);
      const can = new THREE.Mesh(new THREE.BoxGeometry(cw, 0.35, 4.2), mat.parapet);
      can.position.set(mx + nx * 1.8, FLOOR_M * 1.25, mz + nz * 1.8);
      can.rotation.y = Math.atan2(nx, nz);
      can.userData.matKey = 'parapet';
      can.castShadow = true;
      holder.add(can);
    }

    let edges;
    if (b.noOutline) {
      edges = new THREE.LineSegments(new THREE.BufferGeometry(), mat.bldgEdge);
    } else {
      edges = new THREE.LineSegments(outlineGeometry(b.pts, h), mat.bldgEdge);
    }
    edges.userData.matKey = 'bldgEdge';
    holder.add(edges);

    holder.userData = { id: b.id, mesh: walls, edges, height: h, known };
    groups.buildings.add(holder);
    state.buildingById.set(b.id, { data: b, mesh: walls, edges, holder, height: h, known, style, extras: extras.length ? extras : null });
  }

  /* connected masses: footprints that are one building on the ground */
  for (const lk of (data.links || [])) {
    if (!lk.pts || lk.pts.length < 3) continue;
    const h = lk.height || FLOOR_M;
    const holder = new THREE.Group();
    const walls = new THREE.Mesh(wallGeometry(lk.pts, h, 3.8, Math.max(1, Math.round(h / FLOOR_M))), mat.facade['punched:base']);
    walls.castShadow = true; walls.receiveShadow = true;
    holder.add(walls);
    const roof = new THREE.Mesh(roofGeometry(lk.pts, h), mat.roof);
    roof.userData.matKey = 'roof';
    holder.add(roof);
    const par = new THREE.Mesh(skirtGeometry(offsetPts(lk.pts, lk.centroid[0], lk.centroid[1], 0.2), h - 0.05, h + 0.9), mat.parapet);
    par.userData.matKey = 'parapet';
    holder.add(par);
    groups.buildings.add(holder);
  }

  /* traced structures: on the imagery, no mapped footprint */
  const traced = (detail && detail.traced) || [];
  traced.forEach((t, i) => {
    if (!t.pts || t.pts.length < 3) return;
    const h = 4.2;
    const cx = t.pts.reduce((a, q) => a + q[0], 0) / t.pts.length;
    const cz = t.pts.reduce((a, q) => a + q[1], 0) / t.pts.length;
    const holder = new THREE.Group();
    const walls = new THREE.Mesh(wallGeometry(t.pts, h, 3.4, 1), mat.facade['plain:' + (t.conf === 'low' ? 'unknown' : 'traced')]);
    walls.castShadow = true; walls.receiveShadow = true;
    holder.add(walls);
    const roof = new THREE.Mesh(roofGeometry(t.pts, h), mat.roof);
    roof.userData.matKey = 'roof';
    holder.add(roof);
    const edges = new THREE.LineSegments(outlineGeometry(t.pts, h), mat.bldgEdge);
    edges.userData.matKey = 'bldgEdge';
    holder.add(edges);
    groups.buildings.add(holder);
    const id = 'traced-' + i;
    state.buildingById.set(id, {
      data: { id, pts: t.pts, centroid: [cx, cz], name: null, traced: true, conf: t.conf },
      mesh: walls, edges, holder, height: h, known: true, traced: true, style: 'plain'
    });
  });

  /* trees at the positions traced from the imagery */
  const trees = (detail && detail.trees) || [];
  if (trees.length) {
    const trunkGeo = new THREE.CylinderGeometry(0.32, 0.42, 3.0, 5);
    const canopyGeo = new THREE.IcosahedronGeometry(1, 1);
    const trunks = new THREE.InstancedMesh(trunkGeo, mat.trunk, trees.length);
    const crowns = new THREE.InstancedMesh(canopyGeo, mat.canopy, trees.length);
    crowns.castShadow = true;
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const col = new THREE.Color();
    trees.forEach((t, i) => {
      const [x, z] = t.c;
      const r = Math.max(2.2, (t.r || 3) * 1.35);
      const th = 2.6 + ((i * 13) % 9) * 0.22;
      m4.compose(new THREE.Vector3(x, th * 0.5, z), q, new THREE.Vector3(1, th / 3, 1));
      trunks.setMatrixAt(i, m4);
      const hh = r * 1.35;
      m4.compose(new THREE.Vector3(x, th + hh * 0.42, z), q, new THREE.Vector3(r, hh * 0.9, r));
      crowns.setMatrixAt(i, m4);
      const v = 0.72 + ((i * 37) % 29) / 48;
      col.setRGB(v, v, v);
      crowns.setColorAt(i, col);
    });
    trunks.userData.matKey = 'trunk';
    crowns.userData.matKey = 'canopy';
    groups.trees.add(trunks, crowns);
    state.trees = trees.length;
  }

  /* gates and monuments */
  const gm = [];
  for (const p of pois) {
    if (p.kind !== 'gate') continue;
    const s = 5;
    gm.push(p.pt[0] - s, 0.3, p.pt[1], p.pt[0] + s, 0.3, p.pt[1]);
    gm.push(p.pt[0], 0.3, p.pt[1] - s, p.pt[0], 0.3, p.pt[1] + s);
  }
  if (gm.length) {
    const gateGeom = new THREE.BufferGeometry();
    gateGeom.setAttribute('position', new THREE.Float32BufferAttribute(gm, 3));
    const gl = new THREE.LineSegments(gateGeom, mat.sportEdge);
    gl.userData.matKey = 'sportEdge';
    groups.lines.add(gl);
  }

  buildLabels(pois);
}
/* ------------------------------------------------------------
   Labels
   ------------------------------------------------------------ */

function displayName(b) {
  let n = b.name || '';
  n = n.replace(/^VIT\s+Chennai\s+/i, '').replace(/^VIT\s+/i, '');
  return n.replace(/\b[a-z]/g, c => c.toUpperCase());
}

function buildLabels(pois) {
  const host = document.getElementById('labels');
  const add = (text, meta, anchor, cls, key) => {
    const el = document.createElement('div');
    el.className = 'lbl ' + (cls || '');
    const inner = document.createElement('div');
    inner.className = 'lbl-in';
    const name = document.createElement('div');
    name.className = 'lbl-name';
    name.textContent = text;
    inner.appendChild(name);
    if (meta) {
      const m = document.createElement('div');
      m.className = 'lbl-meta';
      m.textContent = meta;
      inner.appendChild(m);
    }
    const tick = document.createElement('div');
    tick.className = 'lbl-tick';
    inner.appendChild(tick);
    el.appendChild(inner);
    host.appendChild(el);
    state.labels.push({
      el, key, text,
      anchor: new THREE.Vector3(anchor[0], anchor[1], anchor[2]),
      rank: 0, w: 0
    });
  };

  const rank = { university: 0, dormitory: 1, hospital: 2, retail: 3, hotel: 4, office: 5, yes: 6, kiosk: 7 };
  for (const b of state.data.buildings) {
    if (!b.name) continue;
    const h = state.buildingById.get(b.id).height;
    add(displayName(b), (b.levels ? b.levels + 'F · ' : '') + Math.round(h) + 'M',
      [b.centroid[0], h + 3, b.centroid[1]], '', b.id);
    state.labels[state.labels.length - 1].rank = -b.area / 100000;
  }
  for (const p of pois) {
    if (!p.name) continue;
    add(p.name.toUpperCase(), '', [p.pt[0], 8, p.pt[1]], 'lbl-gate', 'poi:' + p.id);
  }
}

let labelBoxes = [];
function updateLabels() {
  const w = innerWidth, h = innerHeight;
  const dist = camera.position.distanceTo(controls.target);
  const budget = MOBILE
    ? (dist < 260 ? 11 : dist < 520 ? 8 : 5)
    : (dist < 260 ? 24 : dist < 520 ? 18 : dist < 900 ? 13 : 10);

  const cands = [];
  for (const l of state.labels) {
    const p = l.anchor.clone();
    p.project(camera);
    if (p.z > 1 || p.z < -1) { l.el.classList.remove('on'); continue; }
    const x = (p.x * 0.5 + 0.5) * w;
    const y = (-p.y * 0.5 + 0.5) * h;
    if (x < -120 || x > w + 120 || y < -60 || y > h + 60) { l.el.classList.remove('on'); continue; }
    const isSel = state.selected === l.key;
    const isHov = state.hovered === l.key;
    l._x = x; l._y = y;
    l._pri = (isSel ? -1000 : isHov ? -500 : 0) + (l.rank || 0);
    l._w = l.text.length * 6.2 + 10;
    cands.push(l);
  }

  cands.sort((a, b) => a._pri - b._pri);
  const placed = [];
  let n = 0;
  for (const l of cands) {
    const isSel = state.selected === l.key || state.hovered === l.key;
    if (n >= budget && !isSel) { l.el.classList.remove('on'); continue; }
    const box = { x: l._x - l._w / 2, y: l._y - 30, w: l._w, h: 34 };
    let clash = false;
    for (const b of placed) {
      if (box.x < b.x + b.w && box.x + box.w > b.x && box.y < b.y + b.h && box.y + box.h > b.y) { clash = true; break; }
    }
    if (clash && !isSel) { l.el.classList.remove('on'); continue; }
    placed.push(box);
    l.el.style.transform = `translate3d(${l._x.toFixed(1)}px,${l._y.toFixed(1)}px,0)`;
    l.el.classList.add('on');
    n++;
  }
}

/* ------------------------------------------------------------
   Sun
   ------------------------------------------------------------ */

function solarPosition(minutes, date) {
  const lat = 12.8429, lon = 80.1554;
  const rad = Math.PI / 180;
  const start = Date.UTC(date.getFullYear(), 0, 1);
  const doy = Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - start) / 86400000) + 1;
  const g = 2 * Math.PI / 365 * (doy - 1 + (minutes / 60 - 12) / 24);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g)
    - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g)
    - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g)
    - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const tst = ((minutes + eq + 4 * lon - 330) % 1440 + 1440) % 1440;
  const ha = (tst / 4 - 180) * rad;
  const latR = lat * rad;
  const cosZ = Math.sin(latR) * Math.sin(decl) + Math.cos(latR) * Math.cos(decl) * Math.cos(ha);
  const zen = Math.acos(clamp(cosZ, -1, 1));
  const elev = 90 - zen / rad;
  let az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(latR) - Math.tan(decl) * Math.cos(latR));
  az = ((az / rad) + 180) % 360;
  return { elevation: elev, azimuth: az };
}

function applySun() {
  const now = new Date();
  const pos = solarPosition(state.minutes, now);
  const el = pos.elevation, az = pos.azimuth;
  const elR = el * Math.PI / 180, azR = az * Math.PI / 180;
  const R = 1500;

  if (el > 1.2) {
    const y = Math.sin(elR) * R;
    const horiz = Math.cos(elR) * R;
    sun.position.set(Math.sin(azR) * horiz, y, -Math.cos(azR) * horiz);
    sun.intensity = PALETTE[state.theme].sunI * clamp(Math.sin(elR) / 0.30, 0.12, 1);
  } else {
    /* sun below the horizon: no directional light, no cast shadow */
    sun.position.set(0, 1600, 0);
    sun.intensity = 0;
  }
  sun.target.position.set(0, 0, 0);
  sun.target.updateMatrixWorld();

  drawShadows();

  const hh = String(Math.floor(state.minutes / 60)).padStart(2, '0');
  const mm = String(state.minutes % 60).padStart(2, '0');
  const read = document.getElementById('sunRead');
  read.textContent = el > 1.2
    ? `${hh}:${mm} · SUN ${el.toFixed(1)}° / ${az.toFixed(0)}°`
    : `${hh}:${mm} · SUN BELOW HORIZON`;
  document.getElementById('timeRange').value = state.minutes;
}

/* ------------------------------------------------------------
   Shadows: footprints projected along the sun vector onto y = 0,
   drawn into a mask canvas so overlaps union cleanly.
   ------------------------------------------------------------ */

const shadow = { group: null, mat: null, bbox: null, lastKey: '' };

function initShadow() {
  const { buildings } = state.data;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const b of buildings) for (const p of b.pts) {
    minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
    minZ = Math.min(minZ, p[1]); maxZ = Math.max(maxZ, p[1]);
  }
  shadow.bbox = { minX, maxX, minZ, maxZ };
  shadow.group = new THREE.Group();
  shadow.mat = new THREE.MeshBasicMaterial({
    color: 0x000000, transparent: true, opacity: 0.55,
    depthWrite: false, side: THREE.DoubleSide, toneMapped: false
  });
  scene.add(shadow.group);
}

/* Footprint swept along the sun vector, drawn as flat geometry:
   the base ring, the lifted ring, and one quad per footprint edge.
   All coplanar, so nothing z-fights, and overlaps union visually. */
function drawShadows(force) {
  if (!shadow.group) return;
  const now = new Date();
  const { elevation, azimuth } = solarPosition(state.minutes, now);
  const key = Math.round(elevation * 4) + ':' + Math.round(azimuth * 4) + ':' + state.theme;
  if (!force && key === shadow.lastKey) return;
  shadow.lastKey = key;

  while (shadow.group.children.length) {
    const c = shadow.group.children.pop();
    c.geometry.dispose();
  }
  shadow.mat.opacity = state.theme === 'mono' ? 0.55 : 0.30;
  shadow.group.visible = elevation > 1.5;
  if (elevation <= 1.5) return;

  const el = elevation * Math.PI / 180, az = azimuth * Math.PI / 180;
  const cot = Math.cos(el) / Math.sin(el);
  const dx = -cot * Math.sin(az);
  const dz = cot * Math.cos(az);
  const Y = 0.16;

  const tri = (a, b, c) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([
      a[0], Y, a[1], b[0], Y, b[1], c[0], Y, c[1]
    ], 3));
    return g;
  };

  for (const rec of state.buildingById.values()) {
    const pts = rec.data.pts;
    const h = rec.height;
    const proj = pts.map(p => [p[0] + dx * h, p[1] + dz * h]);

    const ring = (poly) => {
      const g = new THREE.ShapeGeometry(toShape(poly), 1);
      g.rotateX(-Math.PI / 2);
      g.translate(0, Y, 0);
      const n = g.attributes.position.count;
      const nrm = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) nrm[i * 3 + 1] = 1;
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
      shadow.group.add(new THREE.Mesh(g, shadow.mat));
    };
    ring(pts);
    ring(proj);

    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const a2 = proj[i], b2 = proj[(i + 1) % pts.length];
      shadow.group.add(new THREE.Mesh(tri(a, b, b2), shadow.mat));
      shadow.group.add(new THREE.Mesh(tri(a, b2, a2), shadow.mat));
    }
  }
}

/* ------------------------------------------------------------
   Theme
   ------------------------------------------------------------ */

function applyTheme(name) {
  state.theme = name;
  document.documentElement.dataset.theme = name;
  const p = PALETTE[name];
  document.querySelector('meta[name=theme-color]').setAttribute('content', '#' + p.bg.toString(16).padStart(6, '0'));
  renderer.setClearColor(p.bg, 1);
  makeMaterials();
  scene.traverse(o => {
    const k = o.userData && o.userData.matKey;
    if (k && mat[k]) o.material = mat[k];
  });
  for (const [, rec] of state.buildingById) {
    const st = rec.style || 'plain';
    const variant = rec.traced ? 'traced' : (rec.known ? 'base' : 'unknown');
    if (rec.extras) for (const ex of rec.extras) ex.mesh.material = mat.ablock[ex.key + ':base'];
    else rec.mesh.material = mat.facade[st + ':' + variant];
    rec.edges.material = mat.bldgEdge;
  }
  if (state.hovered) highlight(state.hovered);
  if (state.selected) highlight(state.selected, true);
  if (shadow.mat) shadow.mat.opacity = name === 'mono' ? 0.55 : 0.30;
  applySun();
  document.getElementById('themeBtn').textContent = name === 'mono' ? 'Colour' : 'Mono';
}
/* ------------------------------------------------------------
   Selection + hover
   ------------------------------------------------------------ */

function highlight(id, isSel) {
  const rec = state.buildingById.get(id);
  if (!rec) return;
  const hov = state.hovered === id, sel = state.selected === id;
  const st = rec.style || 'plain';
  const variant = rec.traced ? 'traced' : (rec.known ? 'base' : 'unknown');
  const vs = sel ? 'sel' : hov ? 'hover' : 'base';
  if (rec.extras) {
    for (const ex of rec.extras) ex.mesh.material = mat.ablock[ex.key + ':' + vs];
  } else if (sel) rec.mesh.material = mat.facade[st + ':sel'];
  else if (hov) rec.mesh.material = mat.facade[st + ':hover'];
  else rec.mesh.material = mat.facade[st + ':' + variant];
  rec.edges.material = (sel || hov) ? mat.bldgEdgeHi : mat.bldgEdge;
  state.labels.forEach(l => {
    if (l.key === id) l.el.classList.toggle('is-sel', sel), l.el.classList.toggle('is-hover', hov && !sel);
  });
}

const ray = new THREE.Raycaster();
const ptr = new THREE.Vector2();

function pick(ev) {
  const r = canvas.getBoundingClientRect();
  ptr.x = ((ev.clientX - r.left) / r.width) * 2 - 1;
  ptr.y = -((ev.clientY - r.top) / r.height) * 2 + 1;
  ray.setFromCamera(ptr, camera);
  const meshes = [];
  for (const [, rec] of state.buildingById) meshes.push(rec.mesh);
  const hit = ray.intersectObjects(meshes, false)[0];
  return hit ? hit.object.userData.id : null;
}

function select(id, fly = true) {
  const prev = state.selected;
  state.selected = id;
  if (prev) highlight(prev);
  if (id) {
    highlight(id, true);
    const rec = state.buildingById.get(id);
    const b = rec.data;
    document.getElementById('cardKind').textContent = kindLabel(b);
    document.getElementById('cardName').textContent = b.name || 'Unnamed footprint';
    const facts = document.getElementById('cardFacts');
    const rows = [];
    rows.push(['Floors', b.levels
      ? String(Math.round(b.levels)) + (b.conflict && b.conflict.includes('owner') ? `<small>${b.conflict}</small>` : '')
      : 'not known']);
    rows.push(['Height', b.height != null
      ? `${b.height.toFixed(1)} m` + (b.heightSource && b.heightSource.includes('floor') ? `<small>${b.levels} floors × ${FLOOR_M} m</small>` : '<small>OSM height tag</small>')
      : `<small>not in OSM — drawn at one storey</small>`]);
    rows.push(['Footprint', `${b.area.toLocaleString('en-IN')} m²`]);
    const lat = (12.8430 - b.centroid[1] / 110574).toFixed(5);
    const lon = (80.1557 + b.centroid[0] / (111320 * Math.cos(12.8430 * Math.PI / 180))).toFixed(5);
    rows.push(['Centroid', `${lat}, ${lon}`]);
    facts.innerHTML = rows.map(([k, v]) => `<div class="fact"><dt>${k}</dt><dd>${v}</dd></div>`).join('');
    const link = document.getElementById('cardLink');
    link.href = `https://www.openstreetmap.org/way/${b.id}`;
    link.textContent = `OSM way ${b.id}`;
    document.getElementById('card').hidden = false;
    if (fly) flyTo(b.centroid, Math.max(70, Math.min(340, Math.sqrt(b.area) * 3.2)), b.height || FLOOR_M);
  } else {
    document.getElementById('card').hidden = true;
  }
  for (const [k, row] of state.listRows) row.classList.toggle('is-sel', k === id);
}

function kindLabel(b) {
  const k = b.kind || '';
  const map = {
    university: 'Academic', dormitory: 'Hostel', hospital: 'Health centre',
    retail: 'Retail', hotel: 'Guest house', office: 'Office', kiosk: 'Kiosk',
    yes: 'Building'
  };
  return map[k] || (k ? k : 'Building');
}

function flyTo(centroid, dist, height) {
  const target = new THREE.Vector3(centroid[0], Math.min(height * 0.55, 40), centroid[1]);
  const dir = camera.position.clone().sub(controls.target).normalize();
  const to = target.clone().add(dir.multiplyScalar(dist));
  state.fly = {
    t0: performance.now(), dur: REDUCED ? 1 : 720,
    fromT: controls.target.clone(), toT: target,
    fromP: camera.position.clone(), toP: to
  };
}

/* ------------------------------------------------------------
   UI
   ------------------------------------------------------------ */

const CATS = [
  { key: 'academic', label: 'Academic', test: b => b.kind === 'university' },
  { key: 'hostel', label: 'Hostels', test: b => b.kind === 'dormitory' },
  { key: 'amenity', label: 'Amenities', test: b => ['retail', 'yes', 'hospital', 'hotel', 'office', 'kiosk'].includes(b.kind) },
  { key: 'unnamed', label: 'Unnamed footprints', test: b => !b.name }
];

function buildRail() {
  const list = document.getElementById('list');
  const q = document.getElementById('q');
  list.innerHTML = '';
  state.listRows.clear();

  const render = () => {
    const term = (q.value || '').trim().toLowerCase();
    list.innerHTML = '';
    state.listRows.clear();
    let shown = 0;
    for (const cat of CATS) {
      const items = state.data.buildings.filter(b => cat.test(b) &&
        (!term || (b.name || 'unnamed').toLowerCase().includes(term)));
      if (!items.length) continue;
      items.sort((a, b) => (a.name || 'zzz').localeCompare(b.name || 'zzz'));
      const head = document.createElement('div');
      head.className = 'grp';
      head.innerHTML = `<span>${cat.label}</span><span>${items.length}</span>`;
      list.appendChild(head);
      for (const b of items) {
        const btn = document.createElement('button');
        btn.className = 'row';
        btn.type = 'button';
        const nm = b.name ? displayName(b) : 'Unnamed';
        btn.innerHTML = `<span class="row-dot"></span><span class="row-name">${nm}</span><span class="row-meta">${b.levels ? Math.round(b.levels) + 'F' : '—'}</span>`;
        btn.addEventListener('mouseenter', () => { state.hovered = b.id; highlight(b.id); });
        btn.addEventListener('mouseleave', () => { state.hovered = null; highlight(b.id); });
        btn.addEventListener('click', () => select(b.id));
        list.appendChild(btn);
        state.listRows.set(b.id, btn);
        shown++;
      }
    }
    if (!shown) {
      const e = document.createElement('div');
      e.className = 'empty';
      e.textContent = 'No match';
      list.appendChild(e);
    }
  };

  render();
  q.addEventListener('input', render);
  q.addEventListener('keydown', ev => {
    if (ev.key === 'Enter') {
      const first = state.data.buildings.find(b => (b.name || 'unnamed').toLowerCase().includes(q.value.trim().toLowerCase()));
      if (first) select(first.id);
    }
    if (ev.key === 'Escape') { q.value = ''; render(); q.blur(); }
  });
}

function buildSheet() {
  const d = state.data;
  const known = d.buildings.filter(b => b.height != null).length;
  const byOwner = d.buildings.filter(b => b.heightSource && b.heightSource.startsWith('owner')).length;
  const byLevels = d.buildings.filter(b => b.heightSource && b.heightSource.startsWith('OSM floor')).length;
  const byTag = d.buildings.filter(b => b.heightSource && b.heightSource.includes('tag')).length;
  const conflicts = d.buildings.filter(b => b.conflict && b.conflict.startsWith('OSM says'));
  const unknown = d.buildings.length - known;
  const unnamed = d.buildings.filter(b => !b.name).length;
  const body = document.getElementById('sheetBody');
  body.innerHTML = `
    <h3>Geometry</h3>
    <p><b>${d.buildings.length} building footprints</b> and <b>${d.roads.length} road segments</b> taken from OpenStreetMap, extracted ${d.meta.fetched}. Every vertex is an OSM node coordinate projected to local metres — nothing is drawn, spaced or resized by hand. Scale is true; north is up.</p>
    <p class="mono">OSM footprints on this campus were traced over satellite imagery (47 ways carry source=digitalglobe). Expect a couple of metres of horizontal error against the ground; the outline is right, the edges are not surveyed.</p>
    <h3>Heights</h3>
    <p><b>${byOwner} from a floor count given by a student who lives on campus</b> (2026-12-21), ${byLevels} from an OSM floor count, ${byTag} from an OSM height tag, <b>${unknown} with no height in any source</b> — those are drawn at one storey and marked by a paler face. Where the two sources disagree the student's count is used: ${conflicts.map(b => `${b.name}: ${b.conflict}`).join('; ')}. Height is floors × ${FLOOR_M} m everywhere, which is an estimate of storey height, not a measurement.</p>
    <h3>Not here</h3>
    <p><b>Alpha Block</b>, <b>Academic Block 5</b> and <b>G block</b> have no footprint in OpenStreetMap, so they are not on this map. ${unnamed} footprints are unnamed in OSM and stay unnamed here. OSM's campus outline is a rough polygon that does not follow the real boundary, so it is not drawn. OSM's "E Block Men's Hostel" outline is left unlabelled: the real E block is the building OSM calls Hostel Block D2.</p>
    <h3>Sun</h3>
    <p>Shadow direction is computed from the real solar position for 12.8429 N, 80.1554 E in IST. Below the horizon there is no cast shadow.</p>
    <h3>Licence</h3>
    <p class="mono">Data © OpenStreetMap contributors, ODbL 1.0.</p>`;
}

function wire() {
  document.getElementById('metaCount').textContent = `${state.data.buildings.length} footprints`;
  document.getElementById('railFoot').textContent =
    `${state.data.buildings.length} FOOTPRINTS · ${state.data.buildings.filter(b => b.name).length} NAMED`;

  document.getElementById('q').addEventListener('focus', () => document.getElementById('hint')?.classList.add('off'));

  document.getElementById('cardClose').addEventListener('click', () => select(null));
  document.getElementById('sheetClose').addEventListener('click', () => {
    document.getElementById('sheet').hidden = true;
    document.getElementById('dataBtn').setAttribute('aria-expanded', 'false');
  });
  document.getElementById('dataBtn').addEventListener('click', () => {
    const s = document.getElementById('sheet');
    s.hidden = !s.hidden;
    document.getElementById('dataBtn').setAttribute('aria-expanded', String(!s.hidden));
    if (!s.hidden) { document.getElementById('card').hidden = true; }
  });
  document.getElementById('themeBtn').addEventListener('click', () => {
    applyTheme(state.theme === 'mono' ? 'colour' : 'mono');
    try { localStorage.setItem('vitmap-theme', state.theme); } catch (e) {}
  });

  const range = document.getElementById('timeRange');
  const liveBtn = document.getElementById('liveBtn');
  range.addEventListener('input', () => {
    state.timeMode = 'manual';
    liveBtn.setAttribute('aria-pressed', 'false');
    state.minutes = +range.value;
    applySun();
  });
  liveBtn.addEventListener('click', () => {
    state.timeMode = 'live';
    liveBtn.setAttribute('aria-pressed', 'true');
    tickClock(true);
  });

  const railOpen = document.getElementById('railOpen');
  railOpen.addEventListener('click', () => {
    const rail = document.getElementById('rail');
    const open = rail.classList.toggle('open');
    railOpen.setAttribute('aria-expanded', String(open));
    if (open) document.getElementById('card').hidden = true;
  });

  canvas.addEventListener('pointerdown', () => { canvas.classList.add('is-dragging'); endIntro(); });
  canvas.addEventListener('pointerup', () => canvas.classList.remove('is-dragging'));

  let downAt = null;
  canvas.addEventListener('pointerdown', ev => { downAt = { x: ev.clientX, y: ev.clientY }; });
  canvas.addEventListener('pointerup', ev => {
    if (!downAt) return;
    const moved = Math.hypot(ev.clientX - downAt.x, ev.clientY - downAt.y);
    downAt = null;
    if (moved > 6) return;
    const id = pick(ev);
    select(id || null);
  });

  let rafHover = 0;
  canvas.addEventListener('pointermove', ev => {
    if (ev.pointerType === 'touch') return;
    if (rafHover) return;
    rafHover = requestAnimationFrame(() => {
      rafHover = 0;
      const id = pick(ev);
      if (id === state.hovered) return;
      const prev = state.hovered;
      state.hovered = id;
      if (prev) highlight(prev);
      if (id) highlight(id);
      canvas.style.cursor = id ? 'pointer' : '';
    });
  });

  addEventListener('keydown', ev => {
    if (ev.key === 'Escape') { select(null); document.getElementById('sheet').hidden = true; }
    if (ev.key === 'r' || ev.key === 'R') {
      state.fly = { t0: performance.now(), dur: 700, fromT: controls.target.clone(), toT: HOME.target.clone(), fromP: camera.position.clone(), toP: HOME.pos.clone() };
    }
    if (ev.key === 't' || ev.key === 'T') document.getElementById('themeBtn').click();
  });

  controls.addEventListener('start', () => { state.fly = null; endIntro(); });

  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });
}

/* ------------------------------------------------------------
   Clock, intro, loop
   ------------------------------------------------------------ */

function istNow() {
  const now = new Date();
  const ist = new Date(now.getTime() + (330 + now.getTimezoneOffset()) * 60000);
  return { h: ist.getHours(), m: ist.getMinutes(), s: ist.getSeconds() };
}

let lastTick = 0;
function tickClock(force) {
  const t = istNow();
  const label = `${String(t.h).padStart(2, '0')}:${String(t.m).padStart(2, '0')}:${String(t.s).padStart(2, '0')}`;
  document.getElementById('clock').textContent = label;
  if (state.timeMode === 'live') {
    const mins = t.h * 60 + t.m;
    if (force || Math.abs(mins - state.minutes) >= 1) {
      state.minutes = mins;
      applySun();
    }
  }
}
setInterval(() => tickClock(false), 1000);

function endIntro() {
  if (state.intro.done) return;
  state.intro.done = true;
  for (const [, rec] of state.buildingById) rec.holder.scale.y = 1;
  camera.position.copy(HOME.pos);
  controls.target.copy(HOME.target);
}

function updateScale() {
  const dist = camera.position.distanceTo(controls.target);
  const h = renderer.domElement.clientHeight || innerHeight;
  const mPerPx = (2 * dist * Math.tan((camera.fov * Math.PI / 180) / 2)) / h;
  const targets = [25, 50, 100, 200, 500, 1000];
  let pickM = targets[0];
  for (const t of targets) { if (t / mPerPx <= 150) pickM = t; }
  document.getElementById('scaleBar').style.width = Math.round(pickM / mPerPx) + 'px';
  document.getElementById('scaleText').textContent = pickM + ' m';
}

let introStart = 0;
function animate(now) {
  requestAnimationFrame(animate);

  if (!state.intro.done) {
    if (!introStart) introStart = now;
    const t = clamp((now - introStart) / (REDUCED ? 1 : 2000), 0, 1);
    const e = easeInOut(t);
    camera.position.lerpVectors(state.intro.cameraFrom, state.intro.cameraTo, e);
    const rise = clamp((now - introStart) / (REDUCED ? 1 : 1500), 0, 1);
    for (const [, rec] of state.buildingById) {
      const d = Math.hypot(rec.data.centroid[0], rec.data.centroid[1]);
      const delay = clamp(d / 900, 0, 0.42);
      const local = clamp((rise - delay) / (1 - delay), 0, 1);
      rec.holder.scale.y = easeOut(local);
    }
    if (t >= 1) endIntro();
  }

  if (state.fly) {
    const f = state.fly;
    const t = clamp((now - f.t0) / f.dur, 0, 1);
    const e = easeInOut(t);
    controls.target.lerpVectors(f.fromT, f.toT, e);
    camera.position.lerpVectors(f.fromP, f.toP, e);
    if (t >= 1) state.fly = null;
  }

  controls.update();
  updateLabels();
  updateScale();
  renderer.render(scene, camera);
}

/* ------------------------------------------------------------
   Start
   ------------------------------------------------------------ */

(async function start() {
  const params = new URLSearchParams(location.search);
  let theme = params.get('theme') === 'colour' ? 'colour' : 'mono';
  try {
    const saved = localStorage.getItem('vitmap-theme');
    if (!params.get('theme') && (saved === 'mono' || saved === 'colour')) theme = saved;
  } catch (e) {}

  const res = await fetch('./data/campus.json');
  const data = await res.json();
  const detail = await fetch('./data/detail.json').then(r => r.ok ? r.json() : null).catch(() => null);

  const gbounds = await fetch('./data/ground.json').then(r => r.ok ? r.json() : null).catch(() => null);
  const ground = { bounds: gbounds && gbounds.bounds, tex: null };
  if (ground.bounds) {
    try {
      ground.tex = await new THREE.TextureLoader().loadAsync('./data/ground.png');
      ground.tex.colorSpace = THREE.SRGBColorSpace;
      ground.tex.anisotropy = 4;
    } catch (e) { ground.tex = null; }
  }
  state.groundTex = ground.tex;

  makeMaterials();
  build(data, detail || { trees: [], traced: [] }, ground);
  initShadow();
  applyTheme(theme);

  state.intro.cameraFrom = new THREE.Vector3(1030, 900, 1290);
  state.intro.cameraTo = HOME.pos.clone();
  camera.position.copy(state.intro.cameraFrom);
  controls.target.copy(HOME.target);
  if (MOBILE) {
    const off = HOME.pos.clone().sub(HOME.target).multiplyScalar(1.85);
    HOME.pos.copy(HOME.target).add(off);
    state.intro.cameraTo.copy(HOME.pos);
  }
  const look = params.get('look');
  if (look) {
    const [lx, lz, ld] = look.split(',').map(Number);
    if (isFinite(lx) && isFinite(lz)) {
      HOME.target.set(lx, 0, lz);
      const d = isFinite(ld) ? ld : 180;
      HOME.pos.set(lx + d * 0.75, d * 0.62, lz + d * 0.95);
      camera.position.copy(HOME.pos);
      controls.target.copy(HOME.target);
      controls.update();
    }
  }
  if (params.get('still')) { state.intro.done = true; camera.position.copy(HOME.pos); }

  buildRail();
  buildSheet();
  wire();

  const t = params.get('t');
  if (t && /^\d{1,2}:\d{2}$/.test(t)) {
    const [hh, mm] = t.split(':').map(Number);
    state.timeMode = 'manual';
    state.minutes = clamp(hh * 60 + mm, 0, 1439);
    document.getElementById('liveBtn').setAttribute('aria-pressed', 'false');
  }
  tickClock(true);
  applySun();

  requestAnimationFrame(animate);
  setTimeout(() => document.getElementById('hint')?.classList.add('off'), 9000);

  window.__vit = { state, camera, controls, scene, renderer, select };
})();
