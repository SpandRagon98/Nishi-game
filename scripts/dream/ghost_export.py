"""The ghost for the opening dream (kuntilanak_tujuh.fbx: an AI-generated, auto-rigged figure in white):
transforms applied, scaled to 1.70 m (the mother's height), feet on 0, facing -Y, its own texture
relinked. Its own bone names are kept (Hips, Spine, neck, Head, ...): the scene turns only the neck and
head. Writes <out>.glb (Draco, WebP) and a front render."""
import bpy, sys, os, mathutils
V = mathutils.Vector
argv = sys.argv[sys.argv.index('--') + 1:]
fbx, tex, out = argv[:3]
bpy.ops.wm.read_homefile(use_empty=True)
bpy.ops.import_scene.fbx(filepath=fbx)
sc = bpy.context.scene
for o in [o for o in sc.objects if o.type not in ('ARMATURE', 'MESH')]:
    bpy.data.objects.remove(o)
for im in bpy.data.images:
    im.filepath = tex; im.reload()
arm = next(o for o in sc.objects if o.type == 'ARMATURE')
meshes = [o for o in sc.objects if o.type == 'MESH']
for o in sc.objects: o.select_set(True)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.context.view_layer.update()
def bbox():
    pts = [o.matrix_world @ v.co for o in meshes for v in o.data.vertices]
    return V([min(p[i] for p in pts) for i in range(3)]), V([max(p[i] for p in pts) for i in range(3)])
lo, hi = bbox()
k = 1.70 / (hi.z - lo.z)
arm.location = (-(lo.x + hi.x) / 2 * k, -(lo.y + hi.y) / 2 * k, -lo.z * k)
arm.scale = (k, k, k)
bpy.context.view_layer.update()
bpy.ops.object.transform_apply(location=True, rotation=False, scale=True)
bpy.context.view_layer.update()
lo, hi = bbox()
print('BBOX', tuple(round(x, 3) for x in lo), tuple(round(x, 3) for x in hi))
for b in arm.data.bones:
    print('BONE', b.name, tuple(round(x, 3) for x in arm.matrix_world @ b.head_local))
bpy.ops.export_scene.gltf(filepath=out + '.glb', export_format='GLB', export_skins=True, export_animations=False,
    export_image_format='WEBP', export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6, export_yup=True)
print('DONE')
