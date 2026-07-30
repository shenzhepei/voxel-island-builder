# Blender Asset Pipeline

Put Blender-exported runtime models in this folder as `.glb` files.

Recommended layout:

```txt
public/assets/models/
  buildings/
    condenser.glb
    refinery.glb
    reactor.glb
  environment/
    sky-island.glb
  props/
```

Export settings from Blender:

- Format: `glTF Binary (.glb)`
- Transform: apply scale/rotation before export
- Units: meters, keep models around `1m` wide for building props
- Geometry: enable compression only after visual QA
- Materials: use Principled BSDF and packed textures where possible
- Animation: export only selected actions needed by the game

Runtime notes:

- The app loads files from `/assets/models/...`.
- Building paths are enabled by setting `modelPath` in `src/game/data.ts` after the `.glb` exists.
- Current procedural meshes are kept as loading/fallback visuals while a GLB is unavailable or still loading.
