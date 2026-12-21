p = '/workspace/vitmap/site/src/app.js'
s = open(p).read()
def rep(a, b):
    global s
    assert a in s, a[:70]
    s = s.replace(a, b, 1)

rep("""      const drum = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, h, 24, 1, true), mat.ablock['white:base']);
      drum.position.set(wx + 1.5, h / 2, dz2);""",
"""      const cxd = b.centroid[0], czd = b.centroid[1];
      let ox = wx - cxd, oz = dz2 - czd;
      const ol = Math.hypot(ox, oz) || 1;
      ox /= ol; oz /= ol;
      const dx0 = wx + ox * 4.2, dz0 = dz2 + oz * 4.2;
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, h + 1.6, 24, 1, true), mat.ablock['white:base']);
      drum.position.set(dx0, (h + 1.6) / 2, dz0);""")
rep("""      const cap = new THREE.Mesh(new THREE.CylinderGeometry(10.4, 10.4, 1.5, 24), mat.parapet);
      cap.position.set(wx + 1.5, h + 0.7, dz2);""",
"""      const cap = new THREE.Mesh(new THREE.CylinderGeometry(10.4, 10.4, 1.5, 24), mat.parapet);
      cap.position.set(dx0, h + 1.9, dz0);""")
rep("""      dome.position.set(wx + 1.5, h + 1.4, dz2);""",
"""      dome.position.set(dx0, h + 2.6, dz0);""")
open(p, 'w').write(s)
print('drum moved out')
