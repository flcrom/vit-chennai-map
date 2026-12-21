import sys
p = '/workspace/vitmap/site/src/app.js'
s = open(p).read()
def rep(a, b):
    global s
    assert a in s, a[:60]
    s = s.replace(a, b)

rep("trunk: 0x2b2f34, canopy: 0x4a5158,", "trunk: 0x2b2f34, canopy: 0x4a5158, paved: 0x585d64,")
rep("trunk: 0x5a4630, canopy: 0x3f6b34,", "trunk: 0x5a4630, canopy: 0x3f6b34, paved: 0xd2c9b4,")
rep("  mat.kerb = new THREE.MeshLambertMaterial({ color: p.kerb });",
    "  mat.kerb = new THREE.MeshLambertMaterial({ color: p.kerb });\n"
    "  mat.paved = new THREE.MeshLambertMaterial({ color: p.paved, map: state.groundTex || null, transparent: true, depthWrite: false });")
rep("function build(data, detail) {", "function build(data, detail, ground) {")
rep("  const step = 50;",
    "  if (ground && ground.tex) {\n"
    "    const b = ground.bounds;\n"
    "    const w = b[1] - b[0], d = b[3] - b[2];\n"
    "    const pg = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat.paved);\n"
    "    pg.rotation.x = -Math.PI / 2;\n"
    "    pg.position.set(b[0] + w / 2, -0.15, b[2] + d / 2);\n"
    "    pg.userData.matKey = 'paved';\n"
    "    groups.ground.add(pg);\n"
    "  }\n\n"
    "  const step = 50;")
rep("  makeMaterials();\n  build(data, detail || { trees: [], traced: [] });",
    "  const gbounds = await fetch('./data/ground.json').then(r => r.ok ? r.json() : null).catch(() => null);\n"
    "  const ground = { bounds: gbounds && gbounds.bounds, tex: null };\n"
    "  if (ground.bounds) {\n"
    "    try {\n"
    "      ground.tex = await new THREE.TextureLoader().loadAsync('./data/ground.png');\n"
    "      ground.tex.colorSpace = THREE.SRGBColorSpace;\n"
    "      ground.tex.anisotropy = 4;\n"
    "    } catch (e) { ground.tex = null; }\n"
    "  }\n"
    "  state.groundTex = ground.tex;\n\n"
    "  makeMaterials();\n  build(data, detail || { trees: [], traced: [] }, ground);")
open(p, 'w').write(s)
print('patched')
