import re, sys
p = 'src/app.js'
s = open(p).read()
orig = s

def cut(start_marker, end_marker, repl):
    global s
    i = s.index(start_marker)
    j = s.index(end_marker, i)
    s = s[:i] + repl + s[j:]

PALETTE = '''const PALETTE = {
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
    trunk: 0x2b2f34, canopy: 0x3d434a,
    ambient: 0xffffff, ambientI: 0.50, sunI: 1.55, sunColor: 0xffffff
  },
  colour: {
    bg: 0xd9e2dc, ground: 0x6f8355, site: 0x9a9a86, grass: 0x64804c,
    grid: 0x000000, gridA: 0.035, gridB: 0.07,
    road: 0x4b4e53, roadEdge: 0x2b2d30, roadEdgeA: 0.45, kerb: 0xc9c3b2, mark: 0xf2ecdd, markA: 0.50,
    water: 0x2f6f8a, waterShore: 0x557f63, waterEdge: 0x1d4a5e, waterEdgeA: 0.45,
    sport: 0x5d7a45, sportEdge: 0x2f4326, sportEdgeA: 0.55, markLine: 0xf4f1e4, markLineA: 0.65,
    area: 0x8d8878, areaEdge: 0x5f5b4f, areaEdgeA: 0.45,
    bldg: 0xd9d2c4, bldgUnknown: 0xbdb6a8, bldgTraced: 0xc7bfae,
    roof: 0xa9a49a, parapet: 0xe6e0d2, plant: 0x9c968b, balcony: 0xcfc8b8,
    bldgEdge: 0x2c2a26, bldgEdgeA: 0.28, bldgEdgeSel: 1.0,
    floor: 0x2c2a26, floorA: 0.10,
    trunk: 0x5a4630, canopy: 0x3f6b34,
    ambient: 0xfff3e0, ambientI: 0.80, sunI: 1.45, sunColor: 0xfff6e8
  }
};
'''
cut('const PALETTE = {', 'const state = {', PALETTE)

MAKE = '''const STYLES = ['glazed', 'punched', 'hostel', 'plain'];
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
'''
cut('function makeMaterials() {', '/* ------------------------------------------------------------\n   Build', MAKE)

BUILD = '''function wallGeometry(pts, h, bay, floors) {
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

function build(data, detail) {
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
    const walls = new THREE.Mesh(wallGeometry(b.pts, h, bay, floors), mat.facade[style + ':' + (known ? 'base' : 'unknown')]);
    walls.castShadow = true;
    walls.receiveShadow = true;
    walls.userData.id = b.id;
    holder.add(walls);

    const roof = new THREE.Mesh(roofGeometry(b.pts, h), mat.roof);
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

    const edges = new THREE.LineSegments(outlineGeometry(b.pts, h), mat.bldgEdge);
    edges.userData.matKey = 'bldgEdge';
    holder.add(edges);

    holder.userData = { id: b.id, mesh: walls, edges, height: h, known };
    groups.buildings.add(holder);
    state.buildingById.set(b.id, { data: b, mesh: walls, edges, holder, height: h, known, style });
  }

  /* traced structures: on the imagery, no mapped footprint */
  const traced = (detail && detail.traced) || [];
  traced.forEach((t, i) => {
    if (!t.pts || t.pts.length < 3) return;
    const h = 4.2;
    const cx = t.pts.reduce((a, q) => a + q[0], 0) / t.pts.length;
    const cz = t.pts.reduce((a, q) => a + q[1], 0) / t.pts.length;
    const holder = new THREE.Group();
    const walls = new THREE.Mesh(wallGeometry(t.pts, h, 3.4, 1), mat.facade['plain:traced']);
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
      const r = Math.max(1.8, t.r || 3);
      m4.compose(new THREE.Vector3(x, 1.5, z), q, new THREE.Vector3(1, 1, 1));
      trunks.setMatrixAt(i, m4);
      const hh = r * 1.05;
      m4.compose(new THREE.Vector3(x, 2.4 + hh * 0.75, z), q, new THREE.Vector3(r, hh, r));
      crowns.setMatrixAt(i, m4);
      const v = 0.82 + ((i * 37) % 23) / 60;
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
'''
cut('function build(data) {', '/* ------------------------------------------------------------\n   Labels', BUILD)

THEME = '''function applyTheme(name) {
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
    rec.mesh.material = mat.facade[st + ':' + variant];
    rec.edges.material = mat.bldgEdge;
  }
  if (state.hovered) highlight(state.hovered);
  if (state.selected) highlight(state.selected, true);
  if (shadow.mat) shadow.mat.opacity = name === 'mono' ? 0.55 : 0.30;
  applySun();
  document.getElementById('themeBtn').textContent = name === 'mono' ? 'Colour' : 'Mono';
}
'''
cut('function applyTheme(name) {', '/* ------------------------------------------------------------\n   Selection + hover', THEME)

# highlight: facade variants
s = s.replace("""  if (sel) rec.mesh.material = rec.known ? mat.bldgSel : mat.bldgUnknownSel;
  else if (hov) rec.mesh.material = rec.known ? mat.bldgHover : mat.bldgUnknownHover;
  else rec.mesh.material = rec.known ? mat.bldg : mat.bldgUnknown;""",
"""  const st = rec.style || 'plain';
  const variant = rec.traced ? 'traced' : (rec.known ? 'base' : 'unknown');
  if (sel) rec.mesh.material = mat.facade[st + ':sel'];
  else if (hov) rec.mesh.material = mat.facade[st + ':hover'];
  else rec.mesh.material = mat.facade[st + ':' + variant];""")

# theme toggle
s = s.replace("""  document.getElementById('themeBtn').addEventListener('click', () => {
    applyTheme(state.theme === 'dark' ? 'light' : 'dark');
    try { localStorage.setItem('vitmap-theme', state.theme); } catch (e) {}
  });""",
"""  document.getElementById('themeBtn').addEventListener('click', () => {
    applyTheme(state.theme === 'mono' ? 'colour' : 'mono');
    try { localStorage.setItem('vitmap-theme', state.theme); } catch (e) {}
  });""")

# theme init + detail fetch
s = s.replace("""  let theme = params.get('theme') === 'light' ? 'light' : 'dark';
  try {
    const saved = localStorage.getItem('vitmap-theme');
    if (!params.get('theme') && (saved === 'light' || saved === 'dark')) theme = saved;
  } catch (e) {}""",
"""  let theme = params.get('theme') === 'colour' ? 'colour' : 'mono';
  try {
    const saved = localStorage.getItem('vitmap-theme');
    if (!params.get('theme') && (saved === 'mono' || saved === 'colour')) theme = saved;
  } catch (e) {}""")

s = s.replace("""  const res = await fetch('./data/campus.json');
  const data = await res.json();

  makeMaterials();
  build(data);""",
"""  const res = await fetch('./data/campus.json');
  const data = await res.json();
  const detail = await fetch('./data/detail.json').then(r => r.ok ? r.json() : null).catch(() => null);

  makeMaterials();
  build(data, detail || { trees: [], traced: [] });""")

# groups: trees + traced ride in buildings group
s = s.replace("""  buildings: new THREE.Group(),
  lines: new THREE.Group()""",
"""  buildings: new THREE.Group(),
  trees: new THREE.Group(),
  lines: new THREE.Group()""")

# shadow opacity theme key
s = s.replace("shadow.mat.opacity = state.theme === 'dark' ? 0.55 : 0.34;", "shadow.mat.opacity = state.theme === 'mono' ? 0.55 : 0.30;")

assert s != orig
open(p, 'w').write(s)
print('patched', len(s))
