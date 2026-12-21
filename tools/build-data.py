#!/usr/bin/env python3
"""Build site/data/campus.json from an OpenStreetMap XML extract.

Source: OSM API 0.6 map call for bbox 80.1500,12.8380,80.1625,12.8480
(api.openstreetmap.org/api/0.6/map), fetched 2026-12-21.

Nothing is invented here. Every coordinate is an OSM node coordinate
projected to local metres. Heights come only from OSM height tags or
OSM floor counts; a building with neither is written with height=null.
"""
import xml.etree.ElementTree as ET
import json, math, sys

SRC = sys.argv[1] if len(sys.argv) > 1 else 'osm.xml'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'site/data/campus.json'

LAT0, LON0 = 12.8430, 80.1557          # campus-centre projection origin
M_PER_DEG_LAT = 110574.0
M_PER_DEG_LON = 111320.0 * math.cos(math.radians(LAT0))
FLOOR_M = 3.2                          # one storey, used only when OSM gives levels

# Floor counts the owner of the campus gave on 2026-12-21 (he lives in the hostels).
# These win over OSM's tags; the conflict is recorded per building.
OWNER_FLOORS = {
    '304851801': (17, 'Mens Hostel A Block'),        # OSM said 15 floors / 48 m
    '1264107708': (16, 'D Block'),                   # OSM: "boys hostel block D1"
    '1264107709': (16, 'E Block'),                   # OSM: "VIT Chennai Hostel Block D2"
    '1331630755': (14, 'Ladies Hostel B Block'),     # OSM: no floor count
    '1264109380': (17, 'Ladies Hostel C Block'),     # OSM said 15
    '303615097': (8, 'Academic Block 1'),            # agrees with OSM
    '1331630754': (7, 'Academic Block 2'),           # agrees with OSM
    '1307421325': (7, 'Academic Block 3'),           # agrees with OSM
    '1307421337': (None, None),
    '1331630757': (8, 'Academic Block 4'),           # OSM: no floor count
}

ROAD_WIDTH = {
    'primary': 14.0, 'primary_link': 7.0, 'secondary': 11.0, 'tertiary': 9.0,
    'residential': 6.5, 'unclassified': 6.0, 'service': 4.5, 'track': 3.0,
    'footway': 2.0, 'path': 2.0, 'pedestrian': 3.0, 'cycleway': 2.0,
}

def proj(lat, lon):
    """OSM lat/lon -> local metres, x east, z south (three.js ground plane)."""
    x = (lon - LON0) * M_PER_DEG_LON
    z = -(lat - LAT0) * M_PER_DEG_LAT
    return [round(x, 2), round(z, 2)]

def ring_area(pts):
    a = 0.0
    for i in range(len(pts)):
        x1, z1 = pts[i]
        x2, z2 = pts[(i + 1) % len(pts)]
        a += x1 * z2 - x2 * z1
    return abs(a) / 2

def centroid(pts):
    xs = [p[0] for p in pts]
    zs = [p[1] for p in pts]
    return [round(sum(xs) / len(xs), 1), round(sum(zs) / len(zs), 1)]

def dedupe(pts):
    out = []
    for p in pts:
        if not out or abs(p[0] - out[-1][0]) > 0.01 or abs(p[1] - out[-1][1]) > 0.01:
            out.append(p)
    return out

root = ET.parse(SRC).getroot()
nodes = {}
for n in root.findall('node'):
    nodes[n.get('id')] = (float(n.get('lat')), float(n.get('lon')))

def way_pts(w):
    return dedupe([proj(*nodes[r]) for r in (nd.get('ref') for nd in w.findall('nd')) if r in nodes])

def tags_of(el):
    return {t.get('k'): t.get('v') for t in el.findall('tag')}

buildings, roads, water, sports, areas, lines, pois = [], [], [], [], [], [], []
boundary = None

for w in root.findall('way'):
    tags = tags_of(w)
    pts = way_pts(w)
    if len(pts) < 2:
        continue
    closed = len(pts) > 3 and math.dist(pts[0], pts[-1]) < 1.0
    if closed:
        pts = pts[:-1]

    if tags.get('amenity') == 'university' and (tags.get('name') or '').startswith('Vellore'):
        boundary = pts
        continue

    if 'building' in tags and closed:
        levels = None
        for key in ('building:levels', 'levels'):
            if tags.get(key):
                try:
                    levels = float(tags[key])
                except ValueError:
                    pass
        height = None
        height_source = None
        conflict = None
        if tags.get('height'):
            try:
                height = float(str(tags['height']).lower().replace('m', '').strip())
                height_source = 'osm height tag'
            except ValueError:
                pass
        if height is None and levels:
            height = round(levels * FLOOR_M, 2)
            height_source = 'OSM floor count x %.1f m' % FLOOR_M
        wid = w.get('id')
        override = OWNER_FLOORS.get(wid)
        if override and override[0]:
            if levels and int(levels) != override[0]:
                conflict = 'OSM says %d floors, owner says %d' % (levels, override[0])
            elif not levels:
                conflict = 'OSM has no floor count, owner says %d' % override[0]
            else:
                conflict = 'OSM and owner agree'
            levels = float(override[0])
            height = round(levels * FLOOR_M, 2)
            height_source = 'owner floor count x %.1f m' % FLOOR_M
        buildings.append({
            'id': wid,
            'name': (override[1] if override and override[1] else tags.get('name')),
            'kind': tags.get('building'),
            'levels': levels,
            'height': height,
            'heightSource': height_source,
            'pts': pts,
            'area': round(ring_area(pts)),
            'centroid': centroid(pts),
            'conflict': conflict if override else None,
            'tags': {k: v for k, v in tags.items() if k in (
                'building:levels', 'height', 'tourism', 'amenity', 'operator',
                'roof:shape', 'building:material', 'addr:street')},
        })
    elif 'highway' in tags:
        cls = tags['highway']
        roads.append({
            'id': w.get('id'),
            'cls': cls,
            'width': ROAD_WIDTH.get(cls, 4.0),
            'name': tags.get('name'),
            'oneway': tags.get('oneway') == 'yes',
            'service': tags.get('service'),
            'pts': pts,
        })
    elif closed and (tags.get('natural') == 'water' or tags.get('water')):
        water.append({'id': w.get('id'), 'name': tags.get('name'), 'pts': pts})
    elif closed and tags.get('leisure') in ('pitch', 'track', 'swimming_pool', 'stadium', 'sports_centre'):
        sports.append({'id': w.get('id'), 'name': tags.get('name'), 'kind': tags.get('leisure'),
                       'sport': tags.get('sport'), 'pts': pts})
    elif closed and tags.get('amenity') in ('parking', 'events_venue', 'library', 'bank'):
        areas.append({'id': w.get('id'), 'name': tags.get('name'), 'kind': tags.get('amenity'), 'pts': pts})
    elif closed and tags.get('name'):
        nm = tags.get('name')
        if nm == "E Block Men's Hostel":
            nm = None   # conflicts with the owner's naming; kept as an unlabelled outline
        areas.append({'id': w.get('id'), 'name': nm, 'kind': 'site', 'pts': pts})
    else:
        lines.append({'id': w.get('id'), 'tags': {k: v for k, v in tags.items() if k in
                      ('barrier', 'landuse', 'waterway', 'man_made', 'natural')}, 'pts': pts})

for n in root.findall('node'):
    tags = tags_of(n)
    if not tags:
        continue
    lat, lon = float(n.get('lat')), float(n.get('lon'))
    p = proj(lat, lon)
    if tags.get('barrier') == 'gate' or tags.get('name') or tags.get('amenity'):
        pois.append({
            'id': n.get('id'),
            'name': tags.get('name'),
            'kind': tags.get('barrier') or tags.get('amenity') or tags.get('highway') or tags.get('power'),
            'operator': tags.get('operator'),
            'pt': p,
        })

data = {
    'meta': {
        'title': 'VIT Chennai',
        'source': 'OpenStreetMap',
        'sourceUrl': 'https://www.openstreetmap.org/way/336095563',
        'apiCall': 'api.openstreetmap.org/api/0.6/map?bbox=80.1500,12.8380,80.1625,12.8480',
        'fetched': '2026-12-21',
        'licence': 'ODbL 1.0, (c) OpenStreetMap contributors',
        'origin': [LAT0, LON0],
        'projection': 'local metres, equirectangular about the origin; x east, z south',
        'floorHeight': FLOOR_M,
        'counts': {
            'buildings': len(buildings),
            'namedBuildings': sum(1 for b in buildings if b['name']),
            'roads': len(roads),
            'water': len(water),
            'sports': len(sports),
        },
    },
    'boundary': boundary,
    'buildings': buildings,
    'roads': roads,
    'water': water,
    'sports': sports,
    'areas': areas,
    'lines': lines,
    'pois': pois,
}

with open(OUT, 'w') as f:
    json.dump(data, f, separators=(',', ':'))
print('wrote', OUT, len(json.dumps(data)) // 1024, 'KB')
print(data['meta']['counts'])
