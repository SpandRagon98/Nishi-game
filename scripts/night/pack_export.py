"""The night flat's furniture (preview/night-flat), from the purchased soviet interior props pack.

  blender -b --python scripts/night/pack_export.py -- <pack src dir> <out dir>

Each piece becomes one mesh node in <out>/props.glb, named as its file, in metres, three.js axes
(y up), its footprint centred on the origin and its base at y 0, facing as the pack made it; its
bounds go to <out>/props.json. Its one 4K atlas is converted by pack_textures.py (PIL, light on memory).
The raw pack is never copied: only these baked, resized files.
"""
import bpy, sys, os, json, math
from mathutils import Matrix, Vector

PACK, OUT = sys.argv[sys.argv.index('--') + 1:][:2]
os.makedirs(OUT, exist_ok=True)
NAMES = '''Bed01a Bed_pillow Tumb01 Table02 Matress_a Bed_sheet Nightstand_closed Closet01 Dresser Mirror01 Chair05 Chair01 Chair03 Table01 Table03
Sofa03_3_red Armchair01a Television01 Telephone01 Radio01 Clock01 Painting01a Painting02a Bookshelf02 Wallshelf_a
Houseplant02 Lamp02 Light01_table Light03 Kitchen01 Kitchen01_shelf Stove01 Fridge_small Sink01 Kettle Cup01 Cup02
Plate_stack_dirty Pan01 Choppingboard_a Toilet01 Bath Bathroom_Watertap Mirror_shelf_a Towel_a Carpet_straight02
Carpet_entrance Clothhanger01_LOD0 Box_paper01a Trash_lamp Coffeepot'''.split()

bpy.ops.wm.read_homefile(use_empty=True)
mat = bpy.data.materials.new('pack')
info = {}
for name in NAMES:
    path = os.path.join(PACK, 'Meshes_fbx', name + '.fbx')
    if not os.path.exists(path):
        print('MISSING', name)
        continue
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == 'MESH']
    for o in meshes:
        o.data.transform(o.matrix_world)
    me = meshes[0].data
    if len(meshes) > 1:  # join the rest in
        bpy.ops.object.select_all(action='DESELECT')
        for o in meshes:
            o.matrix_world = Matrix.Identity(4)
            o.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.join()
        me = meshes[0].data
    keep = meshes[0]
    for x in new:
        if x is not keep:
            bpy.data.objects.remove(x)
    keep.matrix_world = Matrix.Identity(4)
    lo = Vector([min(v.co[i] for v in me.vertices) for i in range(3)])
    hi = Vector([max(v.co[i] for v in me.vertices) for i in range(3)])
    me.transform(Matrix.Translation(Vector((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z))))
    me.materials.clear()
    me.materials.append(mat)
    keep.name = name
    me.name = name
    # three.js: x, y up (blender z), z south (blender -y)
    info[name] = {'size': [round(hi.x - lo.x, 3), round(hi.z - lo.z, 3), round(hi.y - lo.y, 3)], 'tris': sum(len(p.vertices) - 2 for p in me.polygons)}
    print('PROP', name, info[name])

bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'props.glb'), export_format='GLB', export_materials='PLACEHOLDER',
                          export_yup=True, export_apply=True, export_draco_mesh_compression_enable=True,
                          export_draco_mesh_compression_level=6, export_normals=True, export_texcoords=True, export_tangents=False)
json.dump(info, open(os.path.join(OUT, 'props.json'), 'w'), indent=1)

print('DONE', len(info), 'props')
