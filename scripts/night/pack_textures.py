"""The pack's atlas for the night flat (pack_export.py writes the meshes):
  python scripts/night/pack_textures.py <pack src dir> <out dir>
props_d.jpg (colour, 4K), props_n.png (normal, 2K), props_orm.jpg (R occlusion, G roughness, B metal: glTF's
order, from the pack's RMA, 2K)."""
import os, sys
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
T = os.path.join(src, 'Textures')
Image.open(os.path.join(T, 'Interior_D.tga')).convert('RGB').save(os.path.join(out, 'props_d.jpg'), quality=92)
Image.open(os.path.join(T, 'Interior_N.tga')).convert('RGB').resize((2048, 2048), Image.LANCZOS).save(os.path.join(out, 'props_n.png'))
r, m, a = Image.open(os.path.join(T, 'Interior_RMA.tga')).convert('RGB').resize((2048, 2048), Image.LANCZOS).split()
Image.merge('RGB', (a, r, m)).save(os.path.join(out, 'props_orm.jpg'), quality=92)
print('textures done')
