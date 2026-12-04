# ThreeJSIceBreak Repository Instructions

## Scope

ThreeJSIceBreak is a single static page, `index.html`, plus six files in `textures/` (one HDR light, one surroundings photo, three snow maps and the water normals), with no build step. Its runtime is three.js r170 (with `OrbitControls`, `GroundedSkybox`, `RGBELoader` and `Water`; ES modules from jsDelivr through an import map, pinned to an exact version) and Google Fonts. Do not add a framework, bundler, physics library, backend or analytics unless the project owner explicitly asks.

## Behavior contracts

- Lake ice is 12 cm thick under 1.5 cm of snow; ice 917 kg/m³, snow 300 kg/m³, water 1000 kg/m³. A flat loose piece settles `AREAL / RHO_WATER` deep, so its snowy top ends level with the unbroken ice.
- A loose piece bobs at its natural period, about 0.679 s for this ice, and a tilted piece rights itself and comes to rest flat.
- Crack pieces tile the hole exactly (their areas sum to the outline's area) and no piece crosses itself.
- A crack cell breaks out only where the ice is still solid: `cellOverOpenWater` rejects any overlap with an existing hole, not just a centroid inside one. Where a new crack reaches into an old hole, the cells that reach in are left alone.
- Every cell that does break out becomes a hole in the mask, whether or not it also floats as a piece. `breakOut` cuts the mask before it tests the piece area or the piece cap, or the snow of a cell too small to float stays standing over open water.
- Tapping the ice cracks it; tapping a floating piece pushes it under; tapping open water rocks the nearby pieces. Enter cracks the ice near the middle.
- Pointers are tracked per `pointerId` in `downs`, never in one shared object, and a gesture that ever had two fingers down taps on neither release. A single `down` lets the second finger of a pinch overwrite the first, and the release then gets measured against the wrong start point.
- The light is Poly Haven's Winter Lake 01 HDRI (CC0), stored as base64 text in `textures/winter_lake_01_1k.hdr.b64.txt`. The page fetches it, decodes it to bytes and loads it with `RGBELoader` from a blob URL into `scene.environment`. No `RoomEnvironment`.
- The visible lake is `textures/winter_lake_01_4k.jpg` (at most 4096 × 2048) on a `GroundedSkybox` whose ground sits just under the water. The shadow light and the water's sun glint point from `SUN`, the HDR's brightest pixels. If the HDR changes, find the new direction with `checks/hdr-check.mjs` and update `SUN`.
- The snow is Poly Haven Snow 02 (`snow_02_diff_2k.jpg`, `snow_02_nor_gl_1k.jpg`, `snow_02_rough_1k.jpg`) and the water normals are three.js's `waternormals.jpg` (MIT). They load from `textures/` by relative path; keep them next to `index.html`. No canvas-painted surface where a photo texture exists.
- The sheet's `polygonOffset` is what stops the hole rims z-fighting, and it must stay positive. A resting piece's snowy top and the sheet are both at exactly `y = 0` by contract, and the mask cut is one texel wide, so they overlap; the offset decides the tie in the depth test. Do not "fix" a rim artifact by moving the piece or the plane instead — that breaks the contract above for something that is only a render-order tie.
- Shadow softness comes from `PCFSoftShadowMap`'s own fixed one-texel kernel. Do not set `shadow.radius` on the sun: r170 ignores it under that filter. Softening the shadows means changing `shadowMap.type`, which changes every shadow edge in the scene.
- The hamburger button opens and closes the settings with correct `aria-expanded`.
- `prefers-reduced-motion` draws the cracks at once and stops the water moving.
- When WebGL is unavailable, the page shows the `#nogl` message instead of a blank screen.
- The owner has not approved the look yet. Change it only when asked, one part at a time.

## Verification

Syntax-check the module script before committing:

```sh
awk '/<script type="module">/{f=1;next}/<\/script>/{f=0}f' index.html > /tmp/icebreak-check.mjs && node --check /tmp/icebreak-check.mjs
```

The Node checks in `checks/` need three.js r170 in `checks/vendor/` (ignored by Git). From `checks/`, fetch it once:

```sh
mkdir -p vendor
curl -sSfL https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js -o vendor/three.module.js
curl -sSfL https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/loaders/RGBELoader.js | sed "s#from 'three'#from './three.module.js'#" > vendor/RGBELoader.js
```

Then run each check and its control from `checks/`. Each check reads `../index.html` or `../textures/`:

```sh
node ice-check.mjs              # exit 0: settle depth, bob period, a tilted piece rights itself, cracks tile 300 holes exactly
node ice-check.mjs --control    # exit 1: ice and water densities swapped in the page code must fail
node hdr-check.mjs              # exit 0: the HDR text decodes to a 2:1 image; prints the sun direction
node hdr-check.mjs --control    # exit 1: the same bytes without the Radiance header must fail
node hole-check.mjs             # exit 0: the overlap test on hand-worked shapes, then overlapping taps break out no cell over open water, and breakOut cuts the mask first
node hole-check.mjs --control   # exit 1: the old centroid-only rule floats pieces on open water
node tap-check.mjs              # exit 0: ten recorded gestures through the page's own pointer handlers
node tap-check.mjs --control    # exit 1: the single-`down` handler, which taps on three pinch shapes
node paint-check.mjs            # exit 0: prints what a crack upload costs; the upload is gated on a segment being drawn, the mask stays out of the frame loop, mipmaps stay on
node paint-check.mjs --control-ungated   # exit 1: the upload moved out from behind the `paint` flag
node paint-check.mjs --control-nomips    # exit 1: the crack texture's mipmaps turned off, which would alias
node rim-check.mjs              # exit 0: a resting piece's top and the sheet are both at y=0 and overlap over a 1.56 cm mask cut, and the sheet's polygonOffset breaks the depth tie without moving any geometry
node rim-check.mjs --control    # exit 1: the polygonOffset dropped, leaving the rims to fight
```

`paint-check.mjs` measures a cost; it does not prove a stutter. It exists mainly to stop the two cheap-looking fixes (dropping mipmaps, dropping the `paint` gate) from being applied without the trade-off being noticed.

`tap-check.mjs` runs the page's own `pointerdown`/`pointerup`/`pointercancel` listeners against stub pointer events, so keep the `const downs = new Map();` block intact and above `function tap()`.

`hole-check.mjs` runs the page's own `iceCrack` and `cellOverOpenWater` over pairs of overlapping cracks and measures each accepted cell's overlap by sampling points with `inPoly`, so the measurement does not go through the rule being checked.

`ice-check.mjs` and `hole-check.mjs` cut the page's own code from "physics" up to "light" and run it, so keep those two section comments. `hdr-check.mjs` also takes the text path and the original Poly Haven `.hdr` to confirm they match byte for byte.

A shader or WebGL error does not show up in these checks. It only appears in the browser console, so serve the folder (`python3 -m http.server -b 127.0.0.1`) and ask the owner to confirm the render. The bind address is not optional: `http.server` listens on every interface by default and serves dot-directories, so without it anyone on the same network can read the whole repository folder, generated local state and caches included. Do not use browser automation, screenshots, recordings or traces unless the project owner explicitly authorizes that exact action in the current request.

## Repository safety

- Use `SUDARSHANCHAUDHARI <sunny.sudarshan@gmail.com>` for Git operations.
- Stage files explicitly; do not use `git add .`.
- Never commit `.env*`, credentials, private keys, host-local state, or generated caches.
- This repository is **public**: the project owner approved public visibility on 2026-12-04. Everything committed here is world-readable, so never add anything that should not be.
- Do not add GitHub Actions workflows.

## Open code-review findings (2026-11-12)

Found by reading the code on 2026-11-12; nothing has been fixed. Parked until the owner finishes his manual test. Fix only what he confirms on screen. "Verified" means checked in the code and r170 source; the rest are reviewer findings or suspicions not yet seen in a browser.

- ~~Medium (verified): new pieces are rejected only by centroid, so taps near an old hole make pieces overlapping old ones (reviewer probe: 190 of 197).~~ **Fixed 2026-12-04.** `cellOverOpenWater` tests the whole outline. Covered by `checks/hole-check.mjs`, whose control reproduces the defect: 474 of 3510 cells over open water, the worst more than half submerged.
- ~~Medium (verified): cells under 0.004 m^2 are skipped before the mask is cut, leaving flat snow patches floating over water (reviewer probe: 54% of cracks).~~ **Fixed 2026-12-04.** `breakOut` cuts the mask and records the hole before it tests the area or the piece cap, and the cap no longer breaks out of the cell loop. Covered by `checks/hole-check.mjs`.
- ~~Low: a quick two-finger pinch counts as a tap.~~ **Fixed 2026-12-04, and the defect is narrower than it was written.** `down` was a single object with no `pointerId`, so the second `pointerdown` of a pinch overwrote the first and a release was measured against the *other* finger's start. A wide spread or squeeze was rejected by that accident — the far finger's start is tens of pixels away, past the 8-pixel limit — so only three shapes cracked the ice: fingers starting close together and pinched a little, either direction, and a second finger tapped down and up while the first is held. Pointers are now tracked per `pointerId` and any gesture that ever had two fingers down taps on neither release. Covered by `checks/tap-check.mjs`, which replays ten gestures through the page's own handlers; its `--control` fails on exactly those three and passes the other seven.
- ~~Flicker (suspicion): resting piece tops sit at y=0, same as the sheet, so hole rims may z-fight.~~ **Fixed 2026-12-04, and the coplanarity was real.** Read off the code rather than assumed: a piece starts at `pos` `(slab.cx, -T / 2, slab.cz)` with its geometry translated by `-T / 2`, so its top face is at exactly `y = 0`, which is the physics contract — it floats `AREAL / RHO_WATER` deep so its top ends level with the unbroken ice. The sheet is a `PlaneGeometry` rotated flat with no `y` offset, so also exactly `y = 0`. They would not overlap if the mask cut the sheet away cleanly, but the cut is **one mask texel, 1.56 cm**, softened by the canvas's own edge antialiasing, so along that band the sheet still passes `alphaTest` while the piece is there too. r170 defaults `depthFunc` to `LessEqualDepth` and the two surfaces are triangulated differently, so at equal depth the winner falls out of interpolation rounding, per pixel and per camera angle. Fixed with `polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1` on the sheet material — **in the depth test, not the physics.** A geometric nudge would also have worked (depth quantisation is 0.0075 mm at 2.5 m and 0.119 mm at 10 m, inside `ice-check`'s 0.5 mm budget) but would have made the "top ends level" contract false in the code to fix what is only a render-order tie. Factor and units of 1 are not tuned: the GL spec defines the offset in multiples of the smallest resolvable depth difference, so 1 is the smallest value guaranteed to do anything, and the factor scales with the polygon's own depth slope, which covers the grazing angles this plane is mostly seen at. The sign pushes the sheet away, so the floating piece wins the rim — correct, since the piece is what fills the hole. Covered by `checks/rim-check.mjs`, with `--control`. **Whether the rims ever visibly fought is unconfirmed**: nothing here rasterises a pixel.
- Cost (measured 2026-12-04, not fixed): the crack canvas re-uploads every growing frame. **The number, which this finding never carried: 2048 × 2048 RGBA is 16.0 MiB per upload plus about 5.3 MiB of mip-chain writes, so about 0.94 GiB/s at 60 fps for the roughly one second a tap's cracks take to run out.** The upload is already as rare as the current approach allows — `crackTex.needsUpdate` sits behind the frame loop's `paint` flag, so a frame that draws no new segment uploads nothing, and the mask is uploaded once per break-out rather than per frame. Making it genuinely cheaper is **browser work, and three plausible fixes were rejected here for stated reasons**:
  1. **`generateMipmaps = false`** (or a non-mipmap `minFilter`). Removes the chain rebuild, but `withCracks` samples the canvas with a plain `texture2D(tCrack, vCrackUv)` — implicit LOD — so the cracks would alias and crawl under minification. That trades this stutter for a shimmer, which is the same class of defect.
  2. **Partial upload** via `renderer.copyTextureToTexture` with a dirty rectangle. r170 does support it and does rebuild the mipmaps afterwards (`level === 0 && dstTexture.generateMipmaps` → `generateMipmap`), but with a canvas source it depends on `UNPACK_SKIP_PIXELS`/`UNPACK_SKIP_ROWS` applying to a DOM-element upload, and on how `UNPACK_FLIP_Y_WEBGL` orders the destination rows. Neither can be verified without running it, and getting either wrong uploads the wrong region — a silent, look-breaking failure.
  3. **Throttling the upload** to a fixed rate, or drawing several frames of crack ahead. Both change how smoothly a crack grows and both need a tuned constant.
  `checks/paint-check.mjs` records the cost and guards against fix 1 being applied silently, with `--control-ungated` and `--control-nomips`. It does **not** claim the page stutters: nothing here rasterises a pixel.
- ~~Low (verified): `shadow.radius` does nothing with `PCFSoftShadowMap` in r170; the soft branch never reads `shadowRadius`.~~ **Fixed 2026-12-04.** Confirmed in the r170 shader: `getShadow`'s `SHADOWMAP_TYPE_PCF_SOFT` branch uses a bare `texelSize` and never reads `shadowRadius`, which appears only in the `SHADOWMAP_TYPE_PCF` branch. The dead line was deleted and a comment left in its place.
- ~~Low: `RGBELoader().load` has no onError, so a failed HDR shows no message and the blob URL is never revoked.~~ **Fixed 2026-12-04.** The fetch's own `.catch` cannot see a loader failure, so a bad decode was silent and the blob URL leaked. The handler revokes the URL and says the ice will not refract the room.
