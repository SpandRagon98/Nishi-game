# The cast of "You're Not Alone"

| file | who | source |
|---|---|---|
| `aditi.glb` | Aditi | `Anaya_Rigged.fbx` |
| `ma.glb` | her mother | `Meera_Saree/Meera_Rigged.fbx` |
| `child.glb` | the child | `Tara_Braids/Tara_Rigged.fbx` |

All three are built on MakeHuman system assets, released under CC0 1.0 (see `LICENSE-CC0.txt`).

The web copies were made with Blender 4.5 (headless):
- each mesh joined into one skinned mesh;
- clothing decimated, the body, eyes, lashes, brows and hair left as they are;
- skin hidden under clothing removed;
- textures resized (skin 2048, eyes 512, the rest 1024) and saved as WebP;
- exported as GLB with Draco compression.

The Draco decoder is the one three bundles with its loader (`DRACO_GLTF_CONFIG`).

At load, `cast.ts` adds the smile and frown blendshapes and drives the face from the MakeHuman face bones.
