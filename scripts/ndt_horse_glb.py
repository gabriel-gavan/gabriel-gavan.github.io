# Quaternius Horse.gltf (CC0, embedded buffer) -> compact horse.glb with the game's clips (renamed horse_<clip>)
import json, base64, struct, sys
src, dst = sys.argv[1], sys.argv[2]
KEEP = {'Idle': 'horse_idle', 'Walk': 'horse_walk', 'Gallop': 'horse_gallop', 'Gallop_Jump': 'horse_jump', 'Death': 'horse_death',
        'Idle_HitReact1': 'horse_hit', 'Eating': 'horse_eat'}
g = json.load(open(src, encoding='utf-8'))
buf = base64.b64decode(g['buffers'][0]['uri'].split(',', 1)[1])
g['animations'] = [a for a in g['animations'] if a['name'] in KEEP]
for a in g['animations']: a['name'] = KEEP[a['name']]
used = set()
for m in g['meshes']:
    for p in m['primitives']:
        used.update(p['attributes'].values())
        if 'indices' in p: used.add(p['indices'])
for s in g.get('skins', []):
    if 'inverseBindMatrices' in s: used.add(s['inverseBindMatrices'])
for a in g['animations']:
    for sm in a['samplers']: used.update((sm['input'], sm['output']))
amap, accs, views, blob = {}, [], [], bytearray()
vmap = {}
for i in sorted(used):
    a = dict(g['accessors'][i])
    v = g['bufferViews'][a['bufferView']]
    if a['bufferView'] not in vmap:
        while len(blob) % 4: blob.append(0)
        o = v.get('byteOffset', 0)
        nv = {'buffer': 0, 'byteOffset': len(blob), 'byteLength': v['byteLength']}
        for k in ('byteStride', 'target'):
            if k in v: nv[k] = v[k]
        blob.extend(buf[o:o + v['byteLength']])
        views.append(nv); vmap[a['bufferView']] = len(views) - 1
    a['bufferView'] = vmap[a['bufferView']]
    accs.append(a); amap[i] = len(accs) - 1
for m in g['meshes']:
    for p in m['primitives']:
        p['attributes'] = {k: amap[v] for k, v in p['attributes'].items()}
        if 'indices' in p: p['indices'] = amap[p['indices']]
        p.pop('targets', None)
for s in g.get('skins', []):
    if 'inverseBindMatrices' in s: s['inverseBindMatrices'] = amap[s['inverseBindMatrices']]
for a in g['animations']:
    for sm in a['samplers']: sm['input'], sm['output'] = amap[sm['input']], amap[sm['output']]
g['accessors'], g['bufferViews'] = accs, views
while len(blob) % 4: blob.append(0)
g['buffers'] = [{'byteLength': len(blob)}]
js = json.dumps(g, separators=(',', ':')).encode()
js += b' ' * (-len(js) % 4)
open(dst, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(blob)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(blob), b'BIN\0') + bytes(blob))
print('horse.glb', len(blob) // 1024, 'KB', [a['name'] for a in g['animations']], 'nodes', len(g['nodes']))
