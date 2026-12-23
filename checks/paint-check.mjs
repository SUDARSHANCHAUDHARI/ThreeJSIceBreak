// Cracks reach the GPU as the rectangle that was drawn on, not as the whole canvas, and nothing that was
// drawn is left out of that rectangle.
//
// The page used to set `crackTex.needsUpdate` on every growing frame, re-sending 2048 x 2048 RGBA each
// time. It now grows a dirty rectangle in `drawSeg` and copies only that with copyTextureToTexture.
// A wrong rectangle is silent on screen until a crack is missing or in the wrong place, so this runs the
// page's own drawSeg and uploadCracks over real cracks from iceCrack and checks:
//
//  1. Every stroke of a frame lies inside the rectangle that frame uploads, the patch is read from that
//     same rectangle of the crack canvas, and it lands there in the flipped texture.
//  2. The upload stays gated on the frame loop's `paint` flag, set only where drawSeg runs, and the frame
//     loop never re-sends a whole canvas.
//  3. Mipmaps stay ON for the crack texture: the shader samples it with a plain
//     `texture2D(tCrack, vCrackUv)`, so without them the cracks would alias and crawl.
//
// Usage, from checks/: node paint-check.mjs [--control-ungated|--control-nomips|--control-noflip|--control-nopad|--control-noslot]
// --control-ungated re-sends the whole canvas every frame, which must fail.
// --control-nomips turns the crack texture's mipmaps off, which must fail.
// --control-noflip places the patch without allowing for flipY, which must fail.
// --control-nopad drops the stroke width from the rectangle, which must fail.
// --control-noslot leaves the active texture slot to chance before the copy, which must fail.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from './vendor/three.module.js';

const src = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const has = (flag) => process.argv.includes(flag);

let code = src;
const swap = (from, to) => { assert.ok(code.includes(from), `control: not found in the page: ${from}`); code = code.replace(from, to); };
if (has('--control-ungated')) swap('if (paint) uploadCracks();', 'crackTex.needsUpdate = true;');
if (has('--control-nomips')) swap('const crackTex = new THREE.CanvasTexture(crackC);', 'const crackTex = new THREE.CanvasTexture(crackC);\ncrackTex.generateMipmaps = false;');
if (has('--control-noflip')) swap('patchAt.set(x0, CRACK_PX - y0 - h)', 'patchAt.set(x0, y0)');
if (has('--control-nopad')) swap('const pad = 7;', 'const pad = 0;');
if (has('--control-noslot')) swap('renderer.state.activeTexture(renderer.getContext().TEXTURE0);', '');

const num = (re, what) => { const m = code.match(re); assert.ok(m, `${what} not found in the page`); return Number(m[1]); };
const CRACK_PX = num(/CRACK_PX = (\d+)/, 'CRACK_PX');
const MASK_PX = num(/MASK_PX = (\d+)/, 'MASK_PX');
const ZONE = num(/const ZONE = (\d+)/, 'ZONE');
const CRACK_SPEED = num(/const CRACK_SPEED = (\d+)/, 'CRACK_SPEED');

/* ---------- 1: the upload is gated on something actually having been drawn ---------- */
assert.ok(
  /if \(paint\) uploadCracks\(\);/.test(code),
  'the crack upload is no longer the dirty rectangle behind the frame loop\'s `paint` flag',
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
  !/(maskTex|crackTex)\.needsUpdate/.test(code.slice(frameStart)),
  'the frame loop re-sends a whole canvas; the mask only changes when a cell breaks out and cracks go by rectangle',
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

/* ---------- 3: the rectangle really covers what was drawn, and lands where it came from ---------- */
const cut = (from, to) => { const a = code.indexOf(from), b = code.indexOf(to, a); assert.ok(a >= 0 && b > a, `section not found: ${from}`); return code.slice(a, b); };
const cracks = new Function('THREE', `${cut('/* ---------- physics', '/* ---------- light')}; return { iceCrack };`)(THREE);
const drawing = cut('// The part of crackC drawn on', '// The edge of a new hole');
const toCrackPx = code.match(/const toCrackPx = .*;/)[0];

let strokes = [], source = null, uploads = [], from = null;
const crackC = {};
const crackX = {
  beginPath() {}, moveTo(x, y) { from = [x, y]; }, lineTo(x, y) { this.to = [x, y]; },
  stroke() { strokes.push({ a: from, b: this.to, half: this.lineWidth / 2 }); },
};
const patch = {};
const document = { createElement: () => Object.assign(patch, { getContext: () => ({ drawImage: (img, sx, sy, sw, sh, dx, dy, dw, dh) => { source = { img, sx, sy, sw, sh, dx, dy, dw, dh }; } }) }) };
// r170 binds the destination to slot 0 but skips making slot 0 active when it is already bound there, so
// the page has to do it. Every frame below starts with another slot active, as a real render leaves it.
const TEXTURE0 = 0x84C0;
let slot = null;
const renderer = {
  getContext: () => ({ TEXTURE0 }),
  state: { activeTexture: (s) => { slot = s; } },
  copyTextureToTexture: (s, d, region, at) => {
    assert.equal(slot, TEXTURE0, 'texture slot 0 is not active at the copy, so the patch goes to whatever texture is');
    uploads.push({ d, region, x: at.x, y: at.y, w: s.image.width, h: s.image.height });
  },
};
const crackTex = {};
const { drawSeg, uploadCracks } = new Function('THREE', 'document', 'renderer', 'crackC', 'crackX', 'crackTex', 'CRACK_PX', 'ZONE',
  `${toCrackPx}\n${drawing}\nreturn { drawSeg, uploadCracks };`)(THREE, document, renderer, crackC, crackX, crackTex, CRACK_PX, ZONE);

const seeded = (seed) => { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };
let frames = 0, total = 0, worst = 0;
for (let tap = 1; tap <= 60; tap++) {
  const rand = seeded(tap * 7919);
  const x = (rand() - 0.5) * 9, z = (rand() - 0.5) * 9, holeR = 0.55 + rand() * 0.35;
  const segs = [];
  for (const l of cracks.iceCrack(x, z, holeR, rand).lines) for (let s = 0; s + 1 < l.length; s++) segs.push({ a: l[s], b: l[s + 1], d: Math.hypot(l[s][0] - x, l[s][1] - z) });
  segs.sort((p, q) => p.d - q.d);
  for (let drawn = 0, t = 1; drawn < segs.length; t++) {
    strokes = []; uploads = []; source = null; slot = TEXTURE0 + 3;
    while (drawn < segs.length && segs[drawn].d <= (t / 60) * CRACK_SPEED) drawSeg(segs[drawn++]);
    if (!strokes.length) continue;
    uploadCracks();
    assert.equal(uploads.length, 1, 'a frame that drew a segment must upload exactly once');
    const u = uploads[0], top = CRACK_PX - u.y - u.h;   // back to canvas rows
    assert.deepEqual(source, { img: crackC, sx: u.x, sy: top, sw: u.w, sh: u.h, dx: 0, dy: 0, dw: u.w, dh: u.h },
      'the patch was not read from the rectangle it is written to (flipY row order)');
    assert.ok(u.d === crackTex && u.region === null, 'the whole patch goes into crackTex');
    assert.ok([u.x, u.y, u.w, u.h].every(Number.isInteger) && u.x >= 0 && u.y >= 0 && u.x + u.w <= CRACK_PX && u.y + u.h <= CRACK_PX, 'rectangle off the texture');
    for (const { a, b, half } of strokes) {
      const reach = half + 1;   // round cap plus a pixel of antialiasing
      assert.ok(Math.min(a[0], b[0]) - reach >= u.x && Math.max(a[0], b[0]) + reach <= u.x + u.w
        && Math.min(a[1], b[1]) - reach >= top && Math.max(a[1], b[1]) + reach <= top + u.h,
      `tap ${tap}: a ${half * 2} px stroke reaches outside the uploaded rectangle`);
    }
    frames++; total += u.w * u.h * 4; worst = Math.max(worst, u.w * u.h * 4);
  }
}
strokes = []; uploads = [];
uploadCracks();
assert.equal(uploads.length, 0, 'with nothing drawn there is nothing to upload');

/* ---------- the numbers ---------- */
const full = CRACK_PX * CRACK_PX * 4;
const mib = (b) => (b / 1048576).toFixed(2);
console.log(`rectangle ok: ${frames} growing frames over 60 taps, every stroke inside its upload`);
console.log(`upload per growing frame: mean ${mib(total / frames)} MiB, worst ${mib(worst)} MiB (the whole canvas is ${mib(full)} MiB)`);
console.log(`mask canvas ${MASK_PX}x${MASK_PX} = ${mib(MASK_PX * MASK_PX * 4)} MiB, uploaded once per break-out, not per frame`);
console.log('NOT measured here: the GPU still rebuilds the crack mip chain each growing frame, and nothing is rasterised.');
console.log('icebreak paint-check: all passed');
