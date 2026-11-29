# Blitzball swimwear kit (cf-kit/1, namespace `blitzball`, 1.3.1)
Garments and Swim / Tread are unchanged from kit 1.1.0 (built by Character Forge runtime_v2/kitwork/build_kit.py).
1.2.0 added the procedural Float idle. 1.3.0 adds two one-shot clips, `ThrowOverhand` and `KickDrop`, adapted from a licensed animation pack owned by Alex Brandt (game use only; not redistributable). Everything else is CF-authored.

- `blitzball.cfkit.json`: the manifest (superset of ../wardrobe.json).
- `garments/garment_*.glb`: skinned meshes (cf-humanoid-29, bound by bone name; images stripped, textures below).
- `textures/*_tex.png`, `textures/*_tintmask.png`: colour maps and team-tint masks (white = tinted).
- `clips/swim.json`, `clips/tread.json`, `clips/float.json`: CF clip JSON (Swim, Tread, Float), relative Trans motion; work on every race.
- `clips/float.glb`: standalone GLB of the Float clip on the v2 swimmer (boardshorts look), for inspection / preview. The runtime kit loads the JSON.

```js
import CF from '<cf>/2.2.0/cf-runtime.mjs';
await CF.init({ THREE, baseUrl: '<cf>/2.2.0/' });
await CF.loadKit('<this folder>/blitzball.cfkit.json');
let r = CF.normalize(CF.blankRecipe('human'));
r = CF.equip(r, 'legs', 'blitzball/boardshorts').recipe;
r = CF.dye(r, 'blitzball/boardshorts', 'team', '#1e5bd8').recipe;
const b = await CF.build(r); scene.add(b.object3D); b.play('Float');  // or 'Swim' / 'Tread'
```
Garments: `blitzball/trunks` (smallclothes), `blitzball/onepiece` (torso_inner), `blitzball/boardshorts` (legs), `blitzball/boardshorts_asym` (legs, worn over trunks).
Every garment hides the painted smallclothes and the body it covers, auto-fits every race / body type / body slider, and has one tint region `team`.

## 1.3.0 one-shots
- `clips/throw_overhand.json` = `ThrowOverhand` (1.1 s, event `release` at 0.533 s, ball in `hand_r`).
- `clips/kick_drop.json` = `KickDrop` (1.5 s, event `drop` at 0.3 s, `contact` at 0.667 s, right foot).
- Both start on Float t=0 and end on Float; play once, then crossfade back to Float.

1.3.1: KickDrop tucked-leg knee cleanup (pose only); names, events and all other files unchanged.
