// Known-answer check for index.html's tap handling: a pinch must never crack the ice.
//
// The page used a single `down` object with no pointer id. A pinch sends two pointerdowns, so the second
// overwrote the first, and the release of either finger was then measured against the OTHER finger's
// start position.
//
// That is narrower than "a quick pinch taps", which is how the finding was first written, and the
// difference is worth recording. A wide spread or squeeze was already rejected: measured against the
// far finger's start, the release is tens of pixels away, well past the 8-pixel limit. Three shapes did
// get through, and all three are measured below:
//   * fingers starting close together and pinched a little -- every release lands within 8px of the
//     other finger's start, so it reads as a tap;
//   * the same squeezing rather than spreading;
//   * a second finger tapped down and up while the first is held, which looks exactly like a tap on its
//     own and can only be told apart by knowing another finger is down.
//
// This runs the page's own handlers against recorded pointer sequences and counts the taps, over both
// the shapes that were broken and the ones that worked, so the fix cannot pass by refusing everything.
//
// The `new Function` below runs the page's own listener block, read from this repository's index.html.
// Retyping the handlers here would let the check drift from the page, which is the fault it prevents.
//
// Usage, from checks/: node tap-check.mjs [--control]
// --control restores the single-`down` handler and must fail.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const control = process.argv.includes('--control');

const block = src.slice(src.indexOf('const downs = new Map();'), src.indexOf('function tap() {'));
assert.ok(block.includes('downs.set(e.pointerId'), 'the pointer handlers are not in index.html in the form this check reads');
for (const line of ['if (!down || down.multi) return;', 'if (moved > 8 || ms > 450) return;']) {
  assert.ok(block.includes(line), `the pointerup handler no longer contains: ${line}`);
}

// The old handler, for --control: one object, no pointer id.
const OLD = `
let down = null;
canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
canvas.addEventListener('pointerup', (e) => {
  if (!down) return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), ms = performance.now() - down.t;
  down = null;
  if (moved > 8 || ms > 450) return;
  const rect = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  tap();
});
`;

// Replay a gesture through whichever handler is under test, and count the taps it fires.
function taps(events) {
  const listeners = new Map();
  let now = 0;
  const canvas = {
    addEventListener(type, fn) { (listeners.get(type) ?? listeners.set(type, []).get(type)).push(fn); },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
  };
  let count = 0;
  const env = {
    canvas,
    performance: { now: () => now },
    ndc: { set() {} },
    raycaster: { setFromCamera() {} },
    camera: {},
    tap: () => { count++; },
    Math,
  };
  new Function(...Object.keys(env), control ? OLD : block)(...Object.values(env));
  for (const e of events) {
    now = e.t;
    for (const fn of listeners.get(e.type) ?? []) fn(e);
  }
  return count;
}

const P = (type, pointerId, clientX, clientY, t) => ({ type, pointerId, clientX, clientY, t });

const gestures = [
  // name, events, taps expected
  ['one finger taps', [P('pointerdown', 1, 600, 400, 0), P('pointerup', 1, 601, 401, 120)], 1],
  ['one finger drags to look around', [P('pointerdown', 1, 600, 400, 0), P('pointerup', 1, 680, 430, 300)], 0],
  ['one finger rests too long', [P('pointerdown', 1, 600, 400, 0), P('pointerup', 1, 600, 400, 900)], 0],
  // A pinch out: the fingers start 20px apart and spread. Each finger moves far, but the FIRST release
  // is measured against the second finger's start in the old code, which is only 20px away.
  ['pinch out', [
    P('pointerdown', 1, 600, 400, 0), P('pointerdown', 2, 620, 400, 30),
    P('pointerup', 1, 540, 400, 200), P('pointerup', 2, 680, 400, 210),
  ], 0],
  // A pinch in, quick, with one finger almost still -- the worst case for the old distance test.
  ['pinch in, one finger still', [
    P('pointerdown', 1, 600, 400, 0), P('pointerdown', 2, 700, 400, 20),
    P('pointerup', 2, 604, 402, 160), P('pointerup', 1, 601, 401, 170),
  ], 0],
  // Both fingers down, one lifts, then the other is released on its own well inside the tap window.
  ['second finger lifted, first released alone', [
    P('pointerdown', 1, 600, 400, 0), P('pointerdown', 2, 700, 400, 20),
    P('pointerup', 2, 700, 400, 100), P('pointerup', 1, 601, 400, 160),
  ], 0],
  // Fingers starting close together, pinched a little: every finger moves under 8px from the OTHER
  // finger's start, so the old distance test waved it through.
  ['small pinch, fingers close together', [
    P('pointerdown', 1, 600, 400, 0), P('pointerdown', 2, 604, 400, 20),
    P('pointerup', 1, 598, 400, 150), P('pointerup', 2, 606, 400, 160),
  ], 0],
  // The same, squeezing rather than spreading.
  ['small pinch inward', [
    P('pointerdown', 1, 600, 400, 0), P('pointerdown', 2, 612, 400, 20),
    P('pointerup', 1, 605, 402, 140), P('pointerup', 2, 607, 401, 150),
  ], 0],
  // A real tap after a pinch has fully ended must still work, or the fix has broken the page.
  ['tap after a pinch ends', [
    P('pointerdown', 1, 600, 400, 0), P('pointerdown', 2, 700, 400, 20),
    P('pointerup', 1, 540, 400, 200), P('pointerup', 2, 760, 400, 210),
    P('pointerdown', 3, 400, 300, 900), P('pointerup', 3, 401, 300, 1000),
  ], 1],
  // A cancelled pointer must not tap, and must not poison the next gesture.
  ['pointer cancelled, then a tap', [
    P('pointerdown', 1, 600, 400, 0), P('pointercancel', 1, 600, 400, 50),
    P('pointerdown', 2, 400, 300, 500), P('pointerup', 2, 401, 300, 600),
  ], 1],
];

let wrong = 0;
for (const [name, events, want] of gestures) {
  const got = taps(events);
  const ok = got === want;
  if (!ok) wrong++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name.padEnd(38)} ${got} tap(s), expected ${want}`);
}
assert.equal(wrong, 0, `${wrong} of ${gestures.length} gestures behaved wrongly; a pinch that cracks the ice is the fault this check exists for`);
console.log(`\ntap ok: all ${gestures.length} gestures behave, including the three shapes the single-\`down\` handler cracked the ice on`);
console.log('icebreak tap-check: all passed');
