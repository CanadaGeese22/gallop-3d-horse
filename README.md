# Gallop — 3D Horse Web App

A self-contained web app showing a sculpted, rigged horse galloping in place,
rendered with [three.js](https://threejs.org) (bundled locally, works offline).

**No external 3D assets.** The horse is generated entirely in code at load
time (`js/horseAsset.js`): lofted organic surfaces for barrel / neck / head /
legs / tail, a vertex-colour bay coat with dark points, a 21-bone skeleton,
and skinned skeletal animation driven by footfall trajectories + two-link IK
per leg. Gaits (walk / trot / tölt / gallop) are parameter sets on the same rig.

## Run it

ES modules need to be served over HTTP (opening `index.html` directly from disk
won't work). Any static server is fine:

```bash
./start.sh          # serves on http://localhost:8000
# or
python3 -m http.server 8000
# or
npx serve .
```

Then open http://localhost:8000

## Controls (left menu)

- **Gait** — Walk / Trot / Tölt / Gallop (segmented buttons)
- **Speed** — stride rate 0.4× – 2.2×
- **Coat** — bay / black / chestnut / dapple grey / palomino (recolours the
  vertex-colour coat, mane and ears live)
- **Light** — golden hour / midday / dusk (sun, sky dome, fog, exposure)
- **Fur relief** — coat bump-map strength
- **View** — pause, auto-orbit, dust, reset camera
- **drag** — orbit · **scroll/pinch** — zoom · **space** — pause
- ✕ / ☰ collapses and re-opens the menu

## How it works

- `js/horseAsset.js` builds the horse mesh: each body part is a lofted tube of
  elliptical rings along a planar curve (body, neck, head, jaw, mane, tail,
  four legs). Rings carry bone weights, so the whole horse is one SkinnedMesh.
- Gaits define per-leg footfall timing (stance sweep at constant speed +
  swing arc with fold), phase offsets, stride period and body bob. Hip/knee
  angles are solved per frame with analytic two-link IK, so hooves plant
  cleanly and folds tuck under the chest (forelegs) / belly (hindlegs).
- The ground texture and scenery stream backwards at a speed auto-measured
  from the stance-phase hooves, so planted feet never slide. Dust puffs spawn
  at real touchdown/liftoff events read off the hoof bones.

## Files

```
index.html             page, UI, import map
js/main.js             scene, lighting, ground, dust, camera, loop
js/horseAsset.js       the horse: sculpt, skeleton, skinning, gaits, IK
js/three.module.min.js three.js r160 (local copy)
start.sh               convenience server script
```