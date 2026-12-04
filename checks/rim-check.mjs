// The hole rims must not z-fight, and the way that is prevented must not drift.
//
// The defect, read off the page rather than assumed: a resting piece's snowy top is at y = 0, because
// `pos` is (slab.cx, -T / 2, slab.cz) and the geometry is translated by -T / 2, so top = -T/2 + T/2 = 0.
// That is the physics and a stated contract -- a flat piece floats AREAL / RHO_WATER deep so its top ends
// level with the unbroken ice. The sheet is a PlaneGeometry rotated flat with no y offset, so it is at
// y = 0 too. The two are exactly coplanar.
//
// They would not overlap if the mask cut the sheet away cleanly where a piece is, but the cut is one mask
// texel wide -- ZONE / MASK_PX = 1.56 cm -- and softened by the canvas's own edge antialiasing, so along
// that band the sheet still passes alphaTest while the piece is also there. three.js's default depthFunc
// is LessEqualDepth and the two surfaces are triangulated differently, so at equal depth the winner comes
// out of interpolation rounding, per pixel and per camera angle. That is a z-fight.
//
// This check asserts the depth tie is broken, and broken in the renderer rather than by moving geometry:
//
//  1. The sheet material sets polygonOffset with a positive factor and units, so the sheet is pushed away
//     from the camera and the floating piece wins the rim.
//  2. The piece top still rests at exactly y = 0, so the fix did NOT quietly move the physics. If someone
//     later "fixes" this by nudging the piece or the plane instead, that contract breaks and this fails.
//  3. r170 still defaults depthFunc to LessEqualDepth and polygonOffset to off, which is what makes 1 and
//     2 the right pair of claims. If three.js ever changed either default, the reasoning above would need
//     redoing rather than silently still passing.
//
// It does NOT prove the rims looked wrong before or look right now: nothing here rasterises a pixel.
// What it proves is that the two surfaces are coplanar, that the overlap band is real and how wide, and
// that something deterministic now decides the tie.
//
// Usage, from checks/: node rim-check.mjs [--control]
// --control drops the polygonOffset from the sheet material, which must fail.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const three = readFileSync(new URL('./vendor/three.module.js', import.meta.url), 'utf8');
const control = process.argv.includes('--control');
const code = control
  ? src.replace('polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,', '')
  : src;

const num = (re, what) => { const m = code.match(re); assert.ok(m, `${what} not found in the page`); return Number(m[1]); };
const ZONE = num(/const ZONE = (\d+)/, 'ZONE');
const MASK_PX = num(/MASK_PX = (\d+)/, 'MASK_PX');
const ICE_T = num(/ICE_T = ([\d.]+)/, 'ICE_T');
const SNOW_T = num(/SNOW_T = ([\d.]+)/, 'SNOW_T');
const T = ICE_T + SNOW_T;

/* ---------- the coplanarity, from the page's own numbers ---------- */
// A resting piece: centre at -T/2, geometry translated by -T/2, so its top face is at -T/2 + T/2.
assert.ok(
  /pos: new THREE\.Vector3\(slab\.cx, -T \/ 2, slab\.cz\)/.test(code),
  'a piece no longer starts with its centre at -T / 2, so re-derive where its top sits',
);
assert.ok(
  /geo\.translate\(-slab\.cx, -T \/ 2, -slab\.cz\)/.test(code),
  'the piece geometry is no longer translated by -T / 2, so re-derive where its top sits',
);
const pieceTopY = -T / 2 + T / 2;
assert.equal(pieceTopY, 0, `a resting piece's top is at ${pieceTopY}, not 0`);
// The sheet: a plane rotated flat, with no y offset of its own.
assert.ok(/const sheet = new THREE\.Mesh\(new THREE\.PlaneGeometry\(ZONE, ZONE\)/.test(code), 'the sheet is no longer a ZONE x ZONE plane');
assert.ok(/sheet\.rotation\.x = -Math\.PI \/ 2;/.test(code), 'the sheet is no longer rotated flat');
assert.ok(!/sheet\.position\.y/.test(code), 'the sheet now has its own y offset; re-derive whether it is still coplanar with a resting piece');
const overlapCm = (ZONE / MASK_PX) * 100;
console.log(`coplanar: a resting piece's top and the sheet are both at y = 0`);
console.log(`the mask cut is ${overlapCm.toFixed(2)} cm wide (ZONE ${ZONE} m / MASK_PX ${MASK_PX}), and softened by canvas antialiasing,`);
console.log(`so along that band both surfaces have fragments at the same depth`);

/* ---------- r170's defaults, which are what make this a fight at all ---------- */
assert.ok(
  /this\.depthFunc = LessEqualDepth;/.test(three),
  "r170 no longer defaults depthFunc to LessEqualDepth; the rim tie may resolve differently now, so re-derive this check",
);
assert.ok(
  /this\.polygonOffset = false;/.test(three),
  'r170 no longer defaults polygonOffset to off, so setting it explicitly may no longer mean what this check assumes',
);

/* ---------- the tie is broken in the renderer, not the physics ---------- */
const sheetMat = code.match(/const sheet = new THREE\.Mesh\([\s\S]{0,600}?\}\), 1, 0\)\);/);
assert.ok(sheetMat, 'the sheet material block is not where this check reads it');
assert.ok(
  /polygonOffset: true/.test(sheetMat[0]),
  'the sheet no longer sets polygonOffset, so its depth ties with a resting piece at the hole rims and the'
  + ' winner is decided by interpolation rounding per pixel: the rim z-fights',
);
const factor = Number(sheetMat[0].match(/polygonOffsetFactor: (-?[\d.]+)/)?.[1]);
const units = Number(sheetMat[0].match(/polygonOffsetUnits: (-?[\d.]+)/)?.[1]);
assert.ok(factor >= 1, `polygonOffsetFactor is ${factor}; it must be at least 1, the smallest slope-scaled offset the GL spec guarantees to resolve`);
assert.ok(units >= 1, `polygonOffsetUnits is ${units}; it must be at least 1, the smallest resolvable depth step`);
// Pushing the sheet AWAY is the right sign: the piece is what fills the hole, so it should win the rim.
assert.ok(factor > 0 && units > 0, 'the offset pulls the sheet toward the camera, which would hide the floating piece at the rim instead');
console.log(`tie broken in the depth test: sheet polygonOffset factor ${factor}, units ${units} (pushed away, so the piece wins the rim)`);

// And the physics was not quietly moved to achieve it.
assert.ok(
  /const restY = -T \/ 2;/.test(readFileSync(new URL('./ice-check.mjs', import.meta.url), 'utf8')),
  'ice-check no longer pins the resting centre height, so a geometric nudge here would go unnoticed',
);
console.log('physics untouched: the piece top is still exactly level with the unbroken ice, as the contract says');
console.log('NOT measured here: whether the rims ever visibly fought, or whether they look right now.');
console.log('icebreak rim-check: all passed');
