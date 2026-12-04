// What the crack canvas costs to upload, and guards against the two tempting ways of making it cheaper
// that would trade a stutter for visible aliasing.
//
// AGENTS.md carried "crack canvas re-uploads every growing frame (stutter)" as a suspicion with no
// number against it. This puts the number there, from the page's own constants, so the finding can be
// argued about as engineering instead of a hunch. It does NOT fix the cost: every way of doing that
// needs a GPU to verify, for reasons the AGENTS.md entry sets out.
//
// The two things it does enforce:
//
//  1. The upload stays GATED. `crackTex.needsUpdate = true` must sit behind the frame loop's `paint`
//     flag, so a frame that drew no new crack segment uploads nothing. Dropping the flag would make the
//     page upload 16 MiB every frame forever, not only while a crack is growing -- a far worse version
//     of the finding, and an easy thing to do by accident when editing the loop.
//  2. Mipmaps stay ON for the crack texture. The obvious way to cut the cost is
//     `generateMipmaps = false`, which removes the chain rebuild -- but the shader samples the canvas
//     with a plain `texture2D(tCrack, vCrackUv)`, i.e. implicit LOD, so without mipmaps the cracks would
//     alias and crawl under minification. The finding being chased here is a flicker; "fixing" it that
//     way swaps a stutter for a shimmer. Same for a NearestFilter minFilter.
//
// Usage, from checks/: node paint-check.mjs [--control-ungated] [--control-nomips]
// --control-ungated moves the upload out from behind `paint`, which must fail.
// --control-nomips turns the crack texture's mipmaps off, which must fail.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const ungated = process.argv.includes('--control-ungated');
const nomips = process.argv.includes('--control-nomips');

let code = src;
if (ungated) code = code.replace('if (paint) crackTex.needsUpdate = true;', 'crackTex.needsUpdate = true;');
if (nomips) code = code.replace('const crackTex = new THREE.CanvasTexture(crackC);', 'const crackTex = new THREE.CanvasTexture(crackC);\ncrackTex.generateMipmaps = false;');

const num = (re, what) => { const m = code.match(re); assert.ok(m, `${what} not found in the page`); return Number(m[1]); };
const CRACK_PX = num(/CRACK_PX = (\d+)/, 'CRACK_PX');
const MASK_PX = num(/MASK_PX = (\d+)/, 'MASK_PX');
const ZONE = num(/const ZONE = (\d+)/, 'ZONE');
const CRACK_SPEED = num(/const CRACK_SPEED = (\d+)/, 'CRACK_SPEED');

/* ---------- 1: the upload is gated on something actually having been drawn ---------- */
assert.ok(
  /if \(paint\) crackTex\.needsUpdate = true;/.test(code),
  'the crack upload is no longer behind the frame loop\'s `paint` flag, so every frame now uploads the whole'
  + ` ${CRACK_PX}x${CRACK_PX} canvas whether or not a crack grew`,
);
// And `paint` must only be set where a segment was actually drawn, or the flag is decoration.
const paintSets = [...code.matchAll(/paint = true/g)].length;
assert.equal(paintSets, 1, `\`paint\` is set in ${paintSets} places; it should be set only where drawSeg runs`);
assert.ok(
  /drawSeg\(g\.segs\[g\.drawn\]\); g\.drawn\+\+; paint = true;/.test(code),
  '`paint` is no longer set next to drawSeg, so it may no longer mean "a new segment was drawn"',
);
// The mask is a separate, far rarer upload: once per break-out, not per frame. Keep it out of the loop.
const frameStart = code.indexOf('function frame(now)');
assert.ok(frameStart > 0, 'the page no longer has `function frame(now)`');
assert.ok(
  !/maskTex\.needsUpdate/.test(code.slice(frameStart)),
  'the mask texture is now uploaded from the frame loop; it only changes when a cell breaks out',
);

/* ---------- 2: mipmaps stay on, because the shader samples with implicit LOD ---------- */
assert.ok(
  /texture2D\(tCrack, vCrackUv\)/.test(code),
  'the crack texture is no longer sampled with an implicit-LOD texture2D; re-derive whether it still needs mipmaps',
);
assert.ok(
  !/crackTex\.generateMipmaps\s*=\s*false/.test(code),
  'the crack texture\'s mipmaps are off. That does cut the per-frame cost, but the shader samples it with'
  + ' implicit LOD, so the cracks would alias and crawl under minification -- trading the stutter in this'
  + ' finding for a shimmer, which is the same class of defect',
);
assert.ok(
  !/crackTex\.minFilter\s*=\s*THREE\.(Nearest|Linear)Filter/.test(code),
  'the crack texture\'s minFilter no longer uses a mipmap, with the same aliasing consequence as turning'
  + ' generateMipmaps off',
);

/* ---------- the numbers ---------- */
const bytes = CRACK_PX * CRACK_PX * 4;
const mib = (b) => (b / 1048576).toFixed(1);
console.log(`crack canvas ${CRACK_PX}x${CRACK_PX} RGBA = ${mib(bytes)} MiB per upload,`
  + ` plus about ${mib(bytes / 3)} MiB of mip-chain writes`);
console.log(`at 60 fps while a crack grows that is ${(bytes * 60 / 2 ** 30).toFixed(2)} GiB/s;`
  + ` cracks run at ${CRACK_SPEED} m/s across a ${ZONE} m zone, so a tap costs roughly a second of it`);
console.log(`mask canvas ${MASK_PX}x${MASK_PX} = ${mib(MASK_PX * MASK_PX * 4)} MiB, uploaded once per break-out, not per frame`);
console.log(`texel sizes: crack ${(ZONE / CRACK_PX * 100).toFixed(2)} cm, mask ${(ZONE / MASK_PX * 100).toFixed(2)} cm`);
console.log('\nupload ok: gated on a segment actually being drawn, mask stays out of the frame loop, mipmaps on');
console.log('NOT measured here: whether this stutters on real hardware, or whether any cheaper upload is correct.');
console.log('icebreak paint-check: all passed');
