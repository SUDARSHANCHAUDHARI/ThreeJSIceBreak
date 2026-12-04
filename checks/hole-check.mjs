// Checks that a new crack only breaks out ice that is still solid, and that every cell it cuts
// becomes a hole. Both of those used to be wrong, and in ways no reading of the source shows:
//
//   1. `breakOut` rejected a cell by its centroid, so a cell with its centroid on solid ice and
//      half its body over an old hole still became a floating piece on open water.
//   2. a cell under 0.004 m^2 was skipped before the mask was cut, so the snow stayed standing
//      over water it had been broken off.
//
// So this runs the page's own crack generator and its own solid-ice test over pairs of overlapping
// cracks, and measures the overlap of every accepted cell by sampling points, which does not go
// through the test being checked.
//
//   node hole-check.mjs             exit 0
//   node hole-check.mjs --control   exit 1 (the old centroid-only rule)

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from './vendor/three.module.js';

const page = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? new URL('../index.html', import.meta.url);
const control = process.argv.includes('--control');
const src = readFileSync(page, 'utf8');

const a = src.indexOf('/* ---------- physics'), b = src.indexOf('/* ---------- light');
assert.ok(a > 0 && b > a, 'physics and crack sections not found in the page');
let code = src.slice(a, b);

// The control is the rule as it stood: the centroid alone.
if (control) {
  const old = `function cellOverOpenWater(poly, open) {
  const s = slabFrom(poly);
  return open.some((h) => inPoly(s.cx, s.cz, h));
}
`;
  const next = code.replace(/function cellOverOpenWater\(poly, open\) \{[\s\S]*?\n\}\n/, old);
  assert.notEqual(next, code, 'control: cellOverOpenWater not found in the page');
  code = next;
}

// `code` is this repository's own index.html, not input from anywhere else.
const lib = new Function('THREE', `${code}; return { iceCrack, slabFrom, polyArea, inPoly, polyBox, polysOverlap, cellOverOpenWater, segsCross };`)(THREE);
const { iceCrack, slabFrom, inPoly, polyBox, polysOverlap, cellOverOpenWater } = lib;

const seeded = (seed) => { let s = seed % 2147483647 || 1; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };
const boxesApart = (p, q) => p[0] > q[2] || q[0] > p[2] || p[1] > q[3] || q[1] > p[3];

// 1. The overlap test itself, on shapes worked out by hand. The last pair is the case a corner test
//    alone misses: two crossed bars, no corner of either inside the other.
{
  const sq = (x, z, s) => [[x - s, z - s], [x + s, z - s], [x + s, z + s], [x - s, z + s]];
  const cases = [
    [sq(0, 0, 1), sq(5, 5, 1), false, 'far apart'],
    [sq(0, 0, 1), sq(1.5, 0, 1), true, 'half overlapping'],
    [sq(0, 0, 1), sq(0, 0, 0.3), true, 'one inside the other'],
    [sq(0, 0, 0.3), sq(0, 0, 1), true, 'one inside the other, swapped'],
    [sq(0, 0, 1), sq(2.0001, 0, 1), false, 'edge to edge, a hair apart'],
    [[[-2, -0.3], [2, -0.3], [2, 0.3], [-2, 0.3]], [[-0.3, -2], [0.3, -2], [0.3, 2], [-0.3, 2]], true, 'crossed bars, no corner inside'],
  ];
  for (const [p, q, want, what] of cases) {
    assert.equal(polysOverlap(p, q), want, `overlap test wrong for ${what}`);
  }
  console.log(`overlap test ok: ${cases.length} hand-worked shapes, crossed bars included`);
}

// 2 and 3. Two cracks that overlap: the second must break out only ice the first left behind, and
//    every cell it cuts has to be a hole afterwards.
// The overlap of an accepted cell with open water is measured by sampling a grid over the cell's
// box, counting the points inside the cell and how many of those are also inside a hole. That uses
// only inPoly, so it does not lean on the rule being checked.
const GRID = 24;
function sampleOverWater(cell, open, openBoxes) {
  const box = polyBox(cell);
  const near = [];
  for (let i = 0; i < open.length; i++) if (!boxesApart(box, openBoxes[i])) near.push(open[i]);
  if (!near.length) return { inside: 0, over: 0 };
  let inside = 0, over = 0;
  for (let i = 0; i < GRID; i++) {
    const x = box[0] + ((i + 0.5) / GRID) * (box[2] - box[0]);
    for (let j = 0; j < GRID; j++) {
      const z = box[1] + ((j + 0.5) / GRID) * (box[3] - box[1]);
      if (!inPoly(x, z, cell)) continue;
      inside++;
      if (near.some((h) => inPoly(x, z, h))) over++;
    }
  }
  return { inside, over };
}

const PIECE_R = Number(/PIECE_R = ([\d.]+)/.exec(src)?.[1]);
const MIN_AREA = Number(/slab\.area < ([\d.]+)/.exec(src)?.[1]);
assert.ok(PIECE_R > 0, `could not read PIECE_R from the page, got ${PIECE_R}`);
assert.ok(MIN_AREA > 0, `could not read the minimum piece area from the page, got ${MIN_AREA}`);

let taps = 0, cellsTried = 0, accepted = 0, overWater = 0, worst = 0, slivers = 0;
for (let seed = 1; seed <= 140; seed++) {
  const rand = seeded(seed * 7919);
  const holeR = 0.55 + rand() * 0.35;
  const first = iceCrack(0, 0, holeR, rand);
  // The page pushes every cell it cuts into `holes`, slivers included, so the first crack's cells
  // are the open water the second one meets.
  const open = first.cells.filter((p) => !p.some(([px, pz]) => Math.hypot(px, pz) > PIECE_R));
  const openBoxes = open.map(polyBox);

  // A second tap just outside the first hole, where the page would allow one: on solid ice.
  const ang = rand() * Math.PI * 2, d = holeR * (1.02 + rand() * 0.5);
  const tx = Math.cos(ang) * d, tz = Math.sin(ang) * d;
  if (open.some((h) => inPoly(tx, tz, h))) continue;
  taps++;
  const second = iceCrack(tx, tz, 0.55 + rand() * 0.35, rand);
  for (const cell of second.cells) {
    if (cell.some(([px, pz]) => Math.hypot(px, pz) > PIECE_R)) continue;
    cellsTried++;
    if (cellOverOpenWater(cell, open)) continue;
    accepted++;
    if (slabFrom(cell).area < MIN_AREA) slivers++;
    const { inside, over } = sampleOverWater(cell, open, openBoxes);
    if (over > 0) {
      overWater++;
      worst = Math.max(worst, over / inside);
    }
  }
}

assert.ok(taps > 100, `only ${taps} usable taps out of 140 seeds; the probe is not exercising the overlap`);
assert.ok(cellsTried > 1000, `only ${cellsTried} cells tried; the probe is too small to mean anything`);
assert.ok(accepted > 0, 'the rule rejected every cell of every second crack, so nothing was measured');

// 2. No accepted cell sits over open water, at the resolution sampled.
assert.equal(overWater, 0,
  `${overWater} of ${accepted} accepted cells lie over open water (worst ${(worst * 100).toFixed(1)}% of the cell), so pieces float on water that is already open`);
console.log(`solid ice ok: ${taps} overlapping taps, ${cellsTried} cells, ${accepted} broken out, none over open water (${GRID}x${GRID} samples each)`);

// 3. Slivers are part of what gets accepted, which is what makes the mask cut matter: the page has
//    to cut the mask before it decides whether a cell is big enough to float.
assert.ok(slivers > 0, 'no accepted cell was under the minimum piece area, so this probe cannot speak to the mask');
const cut = src.slice(src.indexOf('function breakOut'), src.indexOf('function push'));
const fill = cut.indexOf('maskX.closePath(); maskX.fill();');
const areaTest = cut.indexOf(`slab.area < ${MIN_AREA}`);
const cap = cut.indexOf('pieces.length >= MAX_PIECES');
assert.ok(fill > 0 && areaTest > 0 && cap > 0, 'breakOut no longer has the mask fill, the area test and the piece cap');
assert.ok(fill < areaTest, 'breakOut skips small cells before it cuts the mask, so their snow stays over open water');
assert.ok(fill < cap, 'breakOut skips cells past the piece cap before it cuts the mask, so their snow stays over open water');
assert.ok(!/pieces\.length >= MAX_PIECES\) break/.test(cut), 'breakOut breaks out of the cell loop at the piece cap, leaving the rest of the hole uncut');
console.log(`mask ok: ${slivers} slivers accepted as holes, and breakOut cuts the mask before both the area test and the piece cap`);
