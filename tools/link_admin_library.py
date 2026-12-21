import json, math

p = '/workspace/vitmap/site/data/campus.json'
c = json.load(open(p))
B = {b['name']: b for b in c['buildings'] if b.get('name')}
A = B['VIT Chennai Administrative Block']
L = B['VIT Chennai library Block']

# the two footprints touch at a single vertex; bridge them so they read as one mass
P = (-160.71, 244.55)
dx = L['centroid'][0] - A['centroid'][0]
dz = L['centroid'][1] - A['centroid'][1]
n = math.hypot(dx, dz)
u = (dx / n, dz / n)
v = (-u[1], u[0])
half_len = 15.0
half_w = 9.0
pts = [
    [round(P[0] + u[0] * half_len + v[0] * half_w, 2), round(P[1] + u[1] * half_len + v[1] * half_w, 2)],
    [round(P[0] + u[0] * half_len - v[0] * half_w, 2), round(P[1] + u[1] * half_len - v[1] * half_w, 2)],
    [round(P[0] - u[0] * half_len - v[0] * half_w, 2), round(P[1] - u[1] * half_len - v[1] * half_w, 2)],
    [round(P[0] - u[0] * half_len + v[0] * half_w, 2), round(P[1] - u[1] * half_len + v[1] * half_w, 2)],
]
c['links'] = [{
    'id': 'link-admin-library',
    'a': A['id'], 'b': L['id'],
    'pts': pts,
    'height': L['height'],
    'centroid': [round((pts[0][0] + pts[2][0]) / 2, 2), round((pts[0][1] + pts[2][1]) / 2, 2)],
    'note': 'Administrative Block and Library Block are one connected mass per the owner; this bridge fills the pinch where the two mapped footprints meet at a single vertex.',
    'source': 'owner statement, geometry inferred'
}]
for b in (A, L):
    b['noOutline'] = True
    b['connectedTo'] = L['id'] if b is A else A['id']
json.dump(c, open(p, 'w'), separators=(',', ':'))
print('link added', pts, 'height', L['height'])
