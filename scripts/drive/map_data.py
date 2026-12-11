"""The district's plan for the drive's minimap and kerb/wall collisions, from the Esplanade build's OSM extract:
roads (centreline, class, width, name), building and infill footprints, parks. Blender frame (x east, y north).

  python scripts/drive/map_data.py <GTA_Kolkata_OSM_Extract.json> apps/client/src/cine/drive/assets/map.json
"""
import json, sys
src, dst = sys.argv[1:3]
d = json.load(open(src, encoding='utf8'))
r1 = lambda pts: [[round(x, 1), round(y, 1)] for x, y in pts]
roads = [{'p': r1(r['p']), 'c': r['class'], 'w': r['width'], 'n': r.get('name') or ''}
         for r in d['roads'] if r['class'] not in ('footway', 'path', 'steps', 'pedestrian')]
blds = [r1(b['ring']) for b in d['buildings']] + [r1(b) for b in d['approx_infill']]
parks = [r1(r) for p in d['parks'] for r in p['rings'][:1]]
json.dump({'bounds': d['bounds'], 'roads': roads, 'blds': blds, 'parks': parks}, open(dst, 'w'), separators=(',', ':'))
print(len(roads), 'roads', len(blds), 'footprints', len(parks), 'parks')
