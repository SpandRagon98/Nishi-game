"""Clear the rotation on a GLB's root node(s) in place (the mother's AvatarRoot came out of
ma_export.py turned 90 degrees about X: lying on her face in three.js, though the skeleton inside is
already Y-up). The skin's bind matrices are relative to the bones, so the whole body turns upright
rigidly, facing +Z as the posing kit's people do. (--face-z adds a half-turn about Y, for a model that
comes out facing -Z: not this one.) Usage: python scripts/dream/glb_unrotate.py <file.glb> [--face-z]
"""
import json
import struct
import sys

path = sys.argv[1]
b = open(path, 'rb').read()
magic, ver, _ = struct.unpack('<III', b[:12])
assert magic == 0x46546C67, 'not a GLB'
jlen, jtype = struct.unpack('<II', b[12:20])
j = json.loads(b[20:20 + jlen])
rest = b[20 + jlen:]
for i in j['scenes'][j.get('scene', 0)]['nodes']:
    nd = j['nodes'][i]
    print('root', nd.get('name'), nd.pop('rotation', None), end=' ')
    if '--face-z' in sys.argv:
        nd['rotation'] = [0, 1, 0, 0]
    print('->', nd.get('rotation'))
js = json.dumps(j, separators=(',', ':')).encode()
js += b' ' * (-len(js) % 4)
out = struct.pack('<II', len(js), jtype) + js + rest
open(path, 'wb').write(struct.pack('<III', magic, ver, 12 + len(out)) + out)
