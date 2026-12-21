p = '/workspace/vitmap/site/src/app.js'
s = open(p).read()

def rep(a, b):
    global s
    assert a in s, a[:80]
    s = s.replace(a, b, 1)

# --- coursed brick texture + roof-with-court helper ---
rep("function styleFor(b) {",
"""/* brick laid with pale horizontal coursing, which is what makes the strips read */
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

function styleFor(b) {""")

# brick material carries the coursing map
rep("""      mat.ablock[k + ':' + v] = new THREE.MeshLambertMaterial({
        map: facadeTex('punched'), color: base, side: THREE.DoubleSide,
        emissive: new THREE.Color(p.bldgEdge), emissiveIntensity: em
      });""",
"""      mat.ablock[k + ':' + v] = new THREE.MeshLambertMaterial({
        map: k === 'brick' ? brickTex() : facadeTex('punched'), color: base, side: THREE.DoubleSide,
        emissive: new THREE.Color(p.bldgEdge), emissiveIntensity: em
      });""")

# --- strip pattern: brick dominant, white narrow ---
rep("      const key = ((k + Math.round(run / strip)) % 2) ? 'brick' : 'white';",
"""      const pat = [0, 1, 1, 2];
      const idx = (k + Math.round(run / strip) + 4000) % 4;
      const key = pat[idx] === 2 ? 'white' : 'brick';""")

# --- A block: court, inward walls, court floor, drum in the court, solar arrays ---
rep("""      /* the drum and its white cap at the west end */
      let wx = Infinity, wxz = 0, wz = Infinity;
      for (const q of b.pts) { if (q[0] < wx) { wx = q[0]; wxz = q[1]; } if (q[1] < wz) wz = q[1]; }
      const west = b.pts.filter(q => q[0] < wx + 3.5);
      const dz2 = west.length ? west.reduce((a2, q) => a2 + q[1], 0) / west.length : wxz;
      const cxd = b.centroid[0], czd = b.centroid[1];
      let ox = wx - cxd, oz = dz2 - czd;
      const ol = Math.hypot(ox, oz) || 1;
      ox /= ol; oz /= ol;
      const dx0 = wx + ox * 4.2, dz0 = dz2 + oz * 4.2;
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, h + 1.6, 24, 1, true), mat.ablock['white:base']);
      drum.position.set(dx0, (h + 1.6) / 2, dz0);
      drum.userData.id = b.id;
      drum.castShadow = true;
      holder.add(drum);
      extras.push({ mesh: drum, key: 'white' });
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(10.4, 10.4, 1.5, 24), mat.parapet);
      cap.position.set(dx0, h + 1.9, dz0);
      cap.userData.matKey = 'parapet';
      holder.add(cap);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(10.4, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat.parapet);
      dome.position.set(dx0, h + 2.6, dz0);
      dome.scale.y = 0.28;
      dome.userData.matKey = 'parapet';
      holder.add(dome);""",
"""      /* open court, read off the roof plan at 10 px/m with north up */
      const COURT = [[-361.8, -217.7], [-335.8, -217.7], [-335.8, -181.7], [-361.8, -181.7]];
      const courtWalls = new THREE.Mesh(skirtGeometry(COURT, 0, h), mat.ablock['white:base']);
      courtWalls.userData.id = b.id;
      holder.add(courtWalls);
      extras.push({ mesh: courtWalls, key: 'white' });
      const courtFloor = new THREE.Mesh(flatGeom(COURT, 0.06), mat.area);
      courtFloor.userData.matKey = 'area';
      holder.add(courtFloor);

      /* the drum sits in the court, brick clad with a white rim and cap */
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, h + 1.6, 24, 1, true), mat.ablock['brick:base']);
      drum.position.set(-349.8, (h + 1.6) / 2, -203.7);
      drum.userData.id = b.id;
      drum.castShadow = true;
      holder.add(drum);
      extras.push({ mesh: drum, key: 'brick' });
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(9.3, 9.3, 1.1, 24), mat.parapet);
      rim.position.set(-349.8, h + 1.6, -203.7);
      rim.userData.matKey = 'parapet';
      holder.add(rim);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(9.3, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat.parapet);
      dome.position.set(-349.8, h + 2.1, -203.7);
      dome.scale.y = 0.26;
      dome.userData.matKey = 'parapet';
      holder.add(dome);

      /* solar arrays on the north and east wings */
      const panelMat = new THREE.MeshLambertMaterial({ color: 0x2b3238 });
      for (let i = 0; i < 3; i++) {
        const pn = new THREE.Mesh(new THREE.BoxGeometry(16, 0.3, 9), panelMat);
        pn.position.set(-300 + i * 0.1, h + 0.6, -212 + i * 12);
        pn.rotation.y = 0.12;
        pn.castShadow = true;
        holder.add(pn);
      }
      for (let i = 0; i < 2; i++) {
        const pn = new THREE.Mesh(new THREE.BoxGeometry(9, 0.3, 14), panelMat);
        pn.position.set(-292 + i * 0.1, h + 0.6, -180 + i * 16);
        pn.rotation.y = -0.08;
        pn.castShadow = true;
        holder.add(pn);
      }""")

# roof for A block gets the court cut out
rep("""    const roof = new THREE.Mesh(roofGeometry(b.pts, h), mat.roof);
    roof.userData.matKey = 'roof';
    roof.receiveShadow = true;
    holder.add(roof);""",
"""    const roof = isA
      ? new THREE.Mesh(roofGeometryHole(b.pts, [[-361.8, -217.7], [-335.8, -217.7], [-335.8, -181.7], [-361.8, -181.7]], h), mat.roof)
      : new THREE.Mesh(roofGeometry(b.pts, h), mat.roof);
    roof.userData.matKey = 'roof';
    roof.receiveShadow = true;
    holder.add(roof);""")

open(p, 'w').write(s)
print('A block court patch applied')
