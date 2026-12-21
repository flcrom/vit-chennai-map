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

const PALETTE = {
  dark: {
    bg: 0x08090a,
    ground: 0x2f333a,
    site: 0x3a3f47,
    grid: 0xffffff, gridA: 0.05, gridB: 0.10,
    boundary: 0xffffff, boundaryA: 0.20,
    road: 0x444a53, roadEdge: 0xffffff, roadEdgeA: 0.10,
    water: 0x1b1e22, waterEdge: 0xffffff, waterEdgeA: 0.30,
    sport: 0x383d45, sportEdge: 0xffffff, sportEdgeA: 0.26,
    area: 0x353a42, areaEdge: 0xffffff, areaEdgeA: 0.14,
    bldg: 0x74787e, bldgUnknown: 0x4d5157,
    bldgEdge: 0xffffff, bldgEdgeA: 0.40, bldgEdgeSel: 1.0,
    floor: 0xffffff, floorA: 0.16,
    ambient: 0xffffff, ambientI: 0.50, sunI: 1.55, groundAmbient: 0xdfe6f0
  },
  light: {
    bg: 0xf2f2ef,
    ground: 0xd9d9d2,
    site: 0xe2e2db,
    grid: 0x000000, gridA: 0.07, gridB: 0.14,
    boundary: 0x000000, boundaryA: 0.34,
    road: 0xf0f0ec, roadEdge: 0x000000, roadEdgeA: 0.16,
    water: 0xc9c9c1, waterEdge: 0x000000, waterEdgeA: 0.34,
    sport: 0xcfcfc7, sportEdge: 0x000000, sportEdgeA: 0.26,
    area: 0xd2d2ca, areaEdge: 0x000000, areaEdgeA: 0.16,
    bldg: 0x6e6e6a, bldgUnknown: 0x8f8f8a,
    bldgEdge: 0x000000, bldgEdgeA: 0.42, bldgEdgeSel: 1.0,
    floor: 0xffffff, floorA: 0.22,
    ambient: 0xffffff, ambientI: 0.95, sunI: 1.25, groundAmbient: 0xffffff
  }
};

const state = {
  data: null,
  theme: 'dark',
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
renderer.setClearColor(PALETTE.dark.bg, 1);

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

const hemi = new THREE.AmbientLight(PALETTE.dark.ambient, PALETTE.dark.ambientI);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xffffff, PALETTE.dark.sunI);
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

function makeMaterials() {
  const p = PALETTE[state.theme];
  mat.ground = new THREE.MeshLambertMaterial({ color: p.ground });
  mat.site = new THREE.MeshLambertMaterial({ color: p.site });
  mat.road = new THREE.MeshLambertMaterial({ color: p.road });
  mat.water = new THREE.MeshLambertMaterial({ color: p.water });
  mat.sport = new THREE.MeshLambertMaterial({ color: p.sport });
  mat.area = new THREE.MeshLambertMaterial({ color: p.area });
  mat.bldg = new THREE.MeshLambertMaterial({ color: p.bldg });
  mat.bldgUnknown = new THREE.MeshLambertMaterial({ color: p.bldgUnknown });
  mat.bldgHover = new THREE.MeshLambertMaterial({ color: p.bldg, emissive: new THREE.Color(p.bldgEdge), emissiveIntensity: 0.10 });
  mat.bldgSel = new THREE.MeshLambertMaterial({ color: p.bldg, emissive: new THREE.Color(p.bldgEdge), emissiveIntensity: 0.18 });
  mat.bldgUnknownHover = new THREE.MeshLambertMaterial({ color: p.bldgUnknown, emissive: new THREE.Color(p.bldgEdge), emissiveIntensity: 0.10 });
  mat.bldgUnknownSel = new THREE.MeshLambertMaterial({ color: p.bldgUnknown, emissive: new THREE.Color(p.bldgEdge), emissiveIntensity: 0.18 });

  const lineMat = (c, a) => new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: a });
  mat.gridA = lineMat(p.grid, p.gridA);
  mat.gridB = lineMat(p.grid, p.gridB);
  mat.boundary = new THREE.LineDashedMaterial({ color: p.boundary, transparent: true, opacity: p.boundaryA, dashSize: 6, gapSize: 5 });
  mat.roadEdge = lineMat(p.roadEdge, p.roadEdgeA);
  mat.waterEdge = lineMat(p.waterEdge, p.waterEdgeA);
  mat.sportEdge = lineMat(p.sportEdge, p.sportEdgeA);
  mat.areaEdge = lineMat(p.areaEdge, p.areaEdgeA);
  mat.floor = lineMat(p.floor, p.floorA);
  mat.bldgEdge = lineMat(p.bldgEdge, p.bldgEdgeA);
  mat.bldgEdgeHi = lineMat(p.bldgEdge, p.bldgEdgeSel);

  hemi.color.setHex(p.ambient);
  hemi.intensity = p.ambientI;
  sun.intensity = p.sunI;
  sun.color.setHex(0xffffff);
}

/* ------------------------------------------------------------
   Build
   ------------------------------------------------------------ */

function build(data) {
  state.data = data;
  const { boundary, buildings, roads, water, sports, areas, pois } = data;

  /* ground: the mapped extent, not OSM's unreliable campus polygon */
  const g = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), mat.ground);
  g.rotation.x = -Math.PI / 2;
  g.position.y = -0.4;
  g.receiveShadow = true;
  groups.ground.add(g);

  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const poly of buildings.map(b => b.pts).concat(roads.map(r => r.pts), sports.map(x => x.pts), water.map(x => x.pts))) {
    for (const p of poly) {
      minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
      minZ = Math.min(minZ, p[1]); maxZ = Math.max(maxZ, p[1]);
    }
  }
  const pad = 45;
  const ext = { minX: minX - pad, maxX: maxX + pad, minZ: minZ - pad, maxZ: maxZ + pad };
  state.extent = ext;

  const rect = [[ext.minX, ext.minZ], [ext.maxX, ext.minZ], [ext.maxX, ext.maxZ], [ext.minX, ext.maxZ]];
  const site = new THREE.Mesh(flatGeom(rect, -0.2), mat.site);
  site.receiveShadow = true;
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
  const mk = (arr, m) => {
    if (!arr.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    const ls = new THREE.LineSegments(geo, m);
    ls.userData.major = (m === mat.gridB);
    groups.ground.add(ls);
  };
  mk(minor, mat.gridA);
  mk(major, mat.gridB);

  /* water */
  for (const w of water) {
    if (w.pts.length < 3) continue;
    const m = new THREE.Mesh(flatGeom(w.pts, 0.06), mat.water);
    groups.water.add(m);
    groups.water.add(new THREE.Line(loopGeom(w.pts, 0.08), mat.waterEdge));
  }

  /* sports grounds */
  for (const s of sports) {
    if (s.pts.length < 3) continue;
    const m = new THREE.Mesh(flatGeom(s.pts, 0.05), mat.sport);
    m.receiveShadow = true;
    groups.sports.add(m);
    groups.sports.add(new THREE.Line(loopGeom(s.pts, 0.07), mat.sportEdge));
  }

  /* areas: parking, courts, sites */
  for (const a of areas) {
    if (a.pts.length < 3) continue;
    const m = new THREE.Mesh(flatGeom(a.pts, 0.04), mat.area);
    m.receiveShadow = true;
    groups.areas.add(m);
    groups.areas.add(new THREE.Line(loopGeom(a.pts, 0.06), mat.areaEdge));
  }

  /* roads */
  for (const r of roads) {
    const poly = ribbon(r.pts, r.width);
    if (!poly) continue;
    const m = new THREE.Mesh(flatGeom(poly, 0.09), mat.road);
    m.receiveShadow = true;
    groups.roads.add(m);
    groups.roads.add(new THREE.Line(loopGeom(poly, 0.11), mat.roadEdge));
  }

  /* buildings */
  for (const b of buildings) {
    if (b.pts.length < 3) continue;
    const known = b.height != null;
    const h = known ? b.height : FLOOR_M;
    const shape = toShape(b.pts);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 1 });
    geo.rotateX(-Math.PI / 2);
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(geo, known ? mat.bldg : mat.bldgUnknown);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.id = b.id;

    const holder = new THREE.Group();
    holder.add(mesh);

    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 24), mat.bldgEdge);
    holder.add(edges);

    /* one hairline per storey, from the OSM floor count only */
    if (known && b.levels && b.levels >= 2) {
      const cx = b.centroid[0], cz = b.centroid[1];
      const inset = b.pts.map(p => {
        const dx = cx - p[0], dz = cz - p[1];
        const d = Math.hypot(dx, dz) || 1;
        return [p[0] + dx / d * 0.08, p[1] + dz / d * 0.08];
      });
      const arr = [];
      for (let f = 1; f < b.levels; f++) {
        const y = f * FLOOR_M + 0.02;
        for (let i = 0; i < inset.length; i++) {
          const p1 = inset[i], p2 = inset[(i + 1) % inset.length];
          arr.push(p1[0], y, p1[1], p2[0], y, p2[1]);
        }
      }
      const lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      holder.add(new THREE.LineSegments(lg, mat.floor));
    }

    holder.userData = { id: b.id, mesh, edges, height: h, known };
    groups.buildings.add(holder);
    state.buildingById.set(b.id, { data: b, mesh, edges, holder, height: h, known });
  }

  /* gates and monuments */
  const gateGeom = new THREE.BufferGeometry();
  const gm = [];
  for (const p of pois) {
    if (p.kind !== 'gate') continue;
    const s = 5;
    gm.push(p.pt[0] - s, 0.3, p.pt[1], p.pt[0] + s, 0.3, p.pt[1]);
    gm.push(p.pt[0], 0.3, p.pt[1] - s, p.pt[0], 0.3, p.pt[1] + s);
  }
  if (gm.length) {
    gateGeom.setAttribute('position', new THREE.Float32BufferAttribute(gm, 3));
    groups.lines.add(new THREE.LineSegments(gateGeom, mat.sportEdge));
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
    const box = { x: l._x - l._w / 2, y: l._y - 26, w: l._w, h: 24 };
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
  shadow.mat.opacity = state.theme === 'dark' ? 0.55 : 0.34;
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
  document.querySelector('meta[name=theme-color]').setAttribute('content', PALETTE[name].bg === 0x08090a ? '#08090a' : '#f2f2ef');
  renderer.setClearColor(PALETTE[name].bg, 1);
  makeMaterials();
  /* re-point existing meshes at the new materials */
  groups.ground.children.forEach(c => {
    if (c.isMesh) c.material = c.geometry.type === 'PlaneGeometry' ? mat.ground : mat.site;
  });
  groups.ground.children.forEach(c => {
    if (c.isLineSegments) c.material = c.userData.major ? mat.gridB : mat.gridA;
  });
  groups.water.children.forEach(c => { c.material = c.isMesh ? mat.water : mat.waterEdge; });
  groups.sports.children.forEach(c => { c.material = c.isMesh ? mat.sport : mat.sportEdge; });
  groups.areas.children.forEach(c => { c.material = c.isMesh ? mat.area : mat.areaEdge; });
  groups.roads.children.forEach(c => { c.material = c.isMesh ? mat.road : mat.roadEdge; });
  groups.lines.children.forEach(c => { c.material = mat.sportEdge; });
  for (const [, rec] of state.buildingById) {
    rec.mesh.material = rec.known ? mat.bldg : mat.bldgUnknown;
    rec.edges.material = mat.bldgEdge;
    rec.holder.children.forEach(c => { if (c.isLineSegments && c !== rec.edges) c.material = mat.floor; });
  }
  if (state.hovered) highlight(state.hovered);
  if (state.selected) highlight(state.selected, true);
  if (shadow.mat) shadow.mat.opacity = state.theme === 'dark' ? 0.55 : 0.34;
  applySun();
  document.getElementById('themeBtn').textContent = name === 'dark' ? 'Light' : 'Dark';
}

/* ------------------------------------------------------------
   Selection + hover
   ------------------------------------------------------------ */

function highlight(id, isSel) {
  const rec = state.buildingById.get(id);
  if (!rec) return;
  const hov = state.hovered === id, sel = state.selected === id;
  if (sel) rec.mesh.material = rec.known ? mat.bldgSel : mat.bldgUnknownSel;
  else if (hov) rec.mesh.material = rec.known ? mat.bldgHover : mat.bldgUnknownHover;
  else rec.mesh.material = rec.known ? mat.bldg : mat.bldgUnknown;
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
    applyTheme(state.theme === 'dark' ? 'light' : 'dark');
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
  let theme = params.get('theme') === 'light' ? 'light' : 'dark';
  try {
    const saved = localStorage.getItem('vitmap-theme');
    if (!params.get('theme') && (saved === 'light' || saved === 'dark')) theme = saved;
  } catch (e) {}

  const res = await fetch('./data/campus.json');
  const data = await res.json();

  makeMaterials();
  build(data);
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
    if (!params.get('still')) camera.position.copy(state.intro.cameraFrom);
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
  if (params.get('sh') === 'plain') {
    shadow.mesh.material = new THREE.MeshBasicMaterial({ color: 0xff0000, transparent: true, opacity: 1, side: THREE.DoubleSide, depthTest: false });
    shadow.mesh.renderOrder = 99;
    shadow.mesh.frustumCulled = false;
  }
  if (params.get('debug')) setTimeout(() => {
    const rec = [...state.buildingById.values()][0];
    document.title = JSON.stringify({
      shadowEnabled: renderer.shadowMap.enabled,
      castShadow: sun.castShadow,
      sunIntensity: sun.intensity,
      sunPos: sun.position.toArray().map(v => Math.round(v)),
      mapSize: sun.shadow.mapSize.toArray(),
      camLRTB: [sun.shadow.camera.left, sun.shadow.camera.right, sun.shadow.camera.top, sun.shadow.camera.bottom, sun.shadow.camera.near, sun.shadow.camera.far],
      bldgCast: rec.mesh.castShadow,
      groundRecv: groups.ground.children[0].receiveShadow,
      shadowMap: !!(sun.shadow.map),
      calls: renderer.info.render.calls,
      progs: renderer.info.programs.length,
      shVisible: shadow.group ? shadow.group.visible : 'no group',
      shInScene: shadow.group ? scene.children.includes(shadow.group) : false,
      shOpacity: shadow.mat ? shadow.mat.opacity : null,
      canvasInk: (() => {
        const c = shadow.canvas, x = c.getContext('2d');
        const d = x.getImageData(0, 0, c.width, c.height).data;
        let n = 0; for (let i = 3; i < d.length; i += 4 * 97) if (d[i] > 0) n++;
        return n;
      })(),
      canvasSize: [shadow.canvas.width, shadow.canvas.height],

      shCamPos: sun.shadow.camera.position.toArray().map(v=>Math.round(v)),
      shMat: sun.shadow.map ? sun.shadow.map.texture.type : null
    });
  }, 2500);
})();
