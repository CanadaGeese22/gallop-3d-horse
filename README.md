# Gallop — 3D Horse Web App

A [three.js](https://threejs.org) web page showing a horse galloping in place over
scrolling ground, with real HDR lighting, post-processing, and two interchangeable
horses:

1. **Scanned horse (default)** — a game-quality rigged model loaded from
   `assets/bay-horse.glb` with skeletal Walk/Trot/Gallop clips. The Tölt gait is
   the walk cycle played at 1.75× cadence (four-beat, no suspension).
2. **Procedural horse** — sculpted entirely in code (`js/horseAsset.js`): lofted
   organic surfaces, vertex-colour coat, a 21-bone skeleton on a skinned mesh,
   per-leg footfall trajectories solved with two-link IK, walk/trot/tölt/gallop as
   parameter sets, a procedural hair-stroke coat texture with bump relief, mane
   spikes and loose tail strands.

Switch between them with the menu's **Horse** select.

## Run it

ES modules need a static server (opening `index.html` from disk won't work):

```bash
./start.sh              # serves on http://localhost:8000
# or
python3 -m http.server 8000
```

Then open http://localhost:8000

## Controls

Collapsible left drawer (✕ / ☰):

- **Gait** — Walk / Trot / Tölt / Gallop (segmented buttons)
- **Horse** — scanned model ↔ procedural sculpt
- **Speed** — stride rate 0.4× – 2.2×
- **Coat** — bay / black / chestnut / dapple grey / palomino (recolors the
  procedural horse live)
- **Light** — golden hour / midday / neon night (wet-look ground)
- **Fur relief** — coat bump-map strength
- **View** — pause, auto-orbit, dust, AO, reset view
- **drag** — orbit · **scroll / pinch** — zoom · **space** — pause

## How it works

- **Lighting & ground**: real HDR environments from Poly Haven (CC0) are used as
  the sky background *and* as image-based lighting (PMREM), with three
  time-of-day presets. The ground is PBR dirt (albedo + normal + roughness maps,
  also Poly Haven CC0) plus scattered rocks and grass tufts.
- **Rendering**: PCF soft shadows, and an EffectComposer chain of
  SSAO → UnrealBloom → ACES tone mapping → FXAA.
- **Procedural animation** (`js/horseAsset.js`): each body part is a lofted tube
  of rings along a planar curve, weighted to a 21-bone skeleton — one SkinnedMesh
  for the whole horse. Gaits define per-leg footfall timing; hip/knee angles are
  solved per frame with analytic two-link IK, and a canvas-generated hair-stroke
  texture supplies colour and bump relief.
- **No foot sliding**: ground texture and scenery scroll backwards at a speed
  auto-measured from stance-phase hoof bone positions (works for both horses).
  Dust sprites spawn at real touchdown/liftoff events read off the hooves.

## Files

```
index.html             page, UI, import map
js/main.js             scene, presets, post-processing, menu, main loop
js/horseAsset.js       procedural horse: sculpt, skeleton, skinning, gaits, IK
js/three.module.min.js three.js r160 (local copy)
js/addons/**           local copies of three.js example addons
                       (loaders, postprocessing, shaders, math, utils)
assets/bay-horse.glb   scanned "Bay Horse" model
assets/hdris/*.hdr     Poly Haven HDR environments
assets/ground/*        Poly Haven dirt textures
start.sh               convenience server script
```

## Credits & licensing

- Horse model **"Bay Horse" by vinish.dev**, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
  (https://vinish.dev/free-3d-models/)
- HDRIs and ground textures from **Poly Haven**, **CC0**
- Everything else (the procedural horse, gaits, textures, UI) is generated in code.
