p = '/workspace/vitmap/site/src/app.js'
s = open(p).read()

def rep(a, b):
    global s
    assert a in s, a[:70]
    s = s.replace(a, b, 1)

# palette: A block brick and white cladding
rep("trunk: 0x2b2f34, canopy: 0x4a5158, paved: 0x585d64,",
    "trunk: 0x2b2f34, canopy: 0x4a5158, paved: 0x585d64,\n    brick: 0x6e737a, ablockWhite: 0x9ba1a8,")
rep("trunk: 0x5a4630, canopy: 0x3f6b34, paved: 0xd2c9b4,",
    "trunk: 0x5a4630, canopy: 0x3f6b34, paved: 0xd2c9b4,\n    brick: 0x9a4a38, ablockWhite: 0xe9e5db,")

# materials for the two cladding tones
rep("  const lineMat = (c, a) => new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: a });",
    """  mat.ablock = {};
  for (const k of ['brick', 'white']) {
    const base = k === 'brick' ? p.brick : p.ablockWhite;
    for (const [v, em] of [['base', 0], ['hover', 0.10], ['sel', 0.20]]) {
      mat.ablock[k + ':' + v] = new THREE.MeshLambertMaterial({
        map: facadeTex('punched'), color: base, side: THREE.DoubleSide,
        emissive: new THREE.Color(p.bldgEdge), emissiveIntensity: em
      });
    }
  }

  const lineMat = (c, a) => new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: a });""")

# strip builder helpers, placed next to the other geometry helpers
rep("function styleFor(b) {",
    """/* A block: alternating brick and white vertical strips with punched windows,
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
      const key = ((k + Math.round(run / strip)) % 2) ? 'brick' : 'white';
      if (key !== pick) continue;
      const u0 = 0, u1 = segLen / bay;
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

function styleFor(b) {""")

# use it for A block
rep("""    const holder = new THREE.Group();
    const walls = new THREE.Mesh(wallGeometry(b.pts, h, bay, floors), mat.facade[style + ':' + (known ? 'base' : 'unknown')]);
    walls.castShadow = true;
    walls.receiveShadow = true;
    walls.userData.id = b.id;
    holder.add(walls);""",
"""    const holder = new THREE.Group();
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

      /* the drum and its white cap at the west end */
      let wx = Infinity, wxz = 0, wz = Infinity;
      for (const q of b.pts) { if (q[0] < wx) { wx = q[0]; wxz = q[1]; } if (q[1] < wz) wz = q[1]; }
      const west = b.pts.filter(q => q[0] < wx + 3.5);
      const dz2 = west.length ? west.reduce((a2, q) => a2 + q[1], 0) / west.length : wxz;
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, h, 24, 1, true), mat.ablock['white:base']);
      drum.position.set(wx + 1.5, h / 2, dz2);
      drum.userData.id = b.id;
      drum.castShadow = true;
      holder.add(drum);
      extras.push({ mesh: drum, key: 'white' });
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(10.4, 10.4, 1.5, 24), mat.parapet);
      cap.position.set(wx + 1.5, h + 0.7, dz2);
      cap.userData.matKey = 'parapet';
      holder.add(cap);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(10.4, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat.parapet);
      dome.position.set(wx + 1.5, h + 1.4, dz2);
      dome.scale.y = 0.28;
      dome.userData.matKey = 'parapet';
      holder.add(dome);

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
    }""")

# register extras so hover and select reach them
rep("    state.buildingById.set(b.id, { data: b, mesh: walls, edges, holder, height: h, known, style });",
    "    state.buildingById.set(b.id, { data: b, mesh: walls, edges, holder, height: h, known, style, extras: extras.length ? extras : null });")

# highlight + theme must repaint them
rep("""  const st = rec.style || 'plain';
  const variant = rec.traced ? 'traced' : (rec.known ? 'base' : 'unknown');
  if (sel) rec.mesh.material = mat.facade[st + ':sel'];
  else if (hov) rec.mesh.material = mat.facade[st + ':hover'];
  else rec.mesh.material = mat.facade[st + ':' + variant];""",
"""  const st = rec.style || 'plain';
  const variant = rec.traced ? 'traced' : (rec.known ? 'base' : 'unknown');
  const vs = sel ? 'sel' : hov ? 'hover' : 'base';
  if (rec.extras) {
    for (const ex of rec.extras) ex.mesh.material = mat.ablock[ex.key + ':' + vs];
  } else if (sel) rec.mesh.material = mat.facade[st + ':sel'];
  else if (hov) rec.mesh.material = mat.facade[st + ':hover'];
  else rec.mesh.material = mat.facade[st + ':' + variant];""")

rep("""    const st = rec.style || 'plain';
    const variant = rec.traced ? 'traced' : (rec.known ? 'base' : 'unknown');
    rec.mesh.material = mat.facade[st + ':' + variant];
    rec.edges.material = mat.bldgEdge;""",
"""    const st = rec.style || 'plain';
    const variant = rec.traced ? 'traced' : (rec.known ? 'base' : 'unknown');
    if (rec.extras) for (const ex of rec.extras) ex.mesh.material = mat.ablock[ex.key + ':base'];
    else rec.mesh.material = mat.facade[st + ':' + variant];
    rec.edges.material = mat.bldgEdge;""")

open(p, 'w').write(s)
print('A block patch applied')
