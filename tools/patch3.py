p = '/workspace/vitmap/site/src/app.js'
s = open(p).read()

# render link volumes between connected footprints
anchor = "  /* traced structures: on the imagery, no mapped footprint */"
link_code = '''  /* connected masses: footprints that are one building on the ground */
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

'''
assert anchor in s
s = s.replace(anchor, link_code + anchor)

# no outline where a building is one mass with another
s = s.replace("""    const edges = new THREE.LineSegments(outlineGeometry(b.pts, h), mat.bldgEdge);
    edges.userData.matKey = 'bldgEdge';
    holder.add(edges);""",
"""    let edges;
    if (b.noOutline) {
      edges = new THREE.LineSegments(new THREE.BufferGeometry(), mat.bldgEdge);
    } else {
      edges = new THREE.LineSegments(outlineGeometry(b.pts, h), mat.bldgEdge);
    }
    edges.userData.matKey = 'bldgEdge';
    holder.add(edges);""")
open(p, 'w').write(s)
print('patched app.js')
