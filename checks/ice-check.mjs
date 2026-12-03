// Known-answer checks for index.html, run against real three.js r170. Cuts the page's own physics and crack
// sections out of the file.
//  1. A flat 0.6 m square piece (12 cm ice under 1.5 cm snow, 114.54 kg/m²), let go 2 mm too high, settles
//     114.54 / 1000 = 11.454 cm deep: its snowy top ends level with the unbroken ice (y = 0).
//  2. It bobs at the natural frequency sqrt(rho_w g / areal mass), a period of about 0.679 s (drag shortens it
//     by well under 1%). The formula holds only while the piece never goes fully under, hence the small release.
//  3. A piece let go tilted 20° rights itself and comes to rest flat.
//  4. Crack pieces tile the hole exactly (areas sum to the outline's area) and none crosses itself.
// --control swaps the ice and water densities in the page code, which must fail check 1.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from './vendor/three.module.js';

const page = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? new URL('../index.html', import.meta.url);
const src = readFileSync(page, 'utf8');
const a = src.indexOf('/* ---------- physics'), b = src.indexOf('/* ---------- light');
assert.ok(a > 0 && b > a, 'physics and crack sections not found in the page');
let code = src.slice(a, b);
if (process.argv.includes('--control')) code = code.replace('const RHO_ICE = 917, RHO_SNOW = 300, RHO_WATER = 1000,', 'const RHO_ICE = 1000, RHO_SNOW = 300, RHO_WATER = 917,');
const lib = new Function('THREE', `${code}; return { stepPiece, slabFrom, iceCrack, polyArea, T, WATER_Y, AREAL };`)(THREE);

const square = (s) => [[-s / 2, -s / 2], [s / 2, -s / 2], [s / 2, s / 2], [-s / 2, s / 2]];
function piece(y, tiltDeg) {
  const slab = lib.slabFrom(square(0.6));
  return {
    ...slab, pos: new THREE.Vector3(0, y, 0),
    quat: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(tiltDeg)),
    vel: new THREE.Vector3(), ang: new THREE.Vector3(),
  };
}
const dt = 1 / 240, T = lib.T;
const restY = -T / 2;   // centre height when the top is level with the unbroken ice
const areal = 917 * 0.12 + 300 * 0.015;

// 1 and 2: settle height and bob period.
{
  const p = piece(restY + 0.002, 0);
  const ups = [];
  let prev = p.pos.y - restY;
  for (let s = 0; s < 240 * 15; s++) {
    lib.stepPiece(p, dt);
    const now = p.pos.y - restY;
    if (prev < 0 && now >= 0 && s < 240 * 4) ups.push(s * dt);
    prev = now;
  }
  const top = p.pos.y + T / 2;
  assert.ok(Math.abs(top) < 0.0005, `top of the piece rests at ${(top * 1000).toFixed(2)} mm, expected 0`);
  const draft = lib.WATER_Y - (p.pos.y - T / 2);
  assert.ok(Math.abs(draft - areal / 1000) < 0.0005, `floats ${(draft * 100).toFixed(3)} cm deep, expected ${(areal / 10).toFixed(3)}`);
  console.log(`settle ok: top at ${(top * 1000).toFixed(3)} mm, ${(draft * 100).toFixed(3)} cm under water (expected ${(areal / 10).toFixed(3)})`);
  const period = (ups[ups.length - 1] - ups[0]) / (ups.length - 1);
  const expected = (2 * Math.PI) / Math.sqrt((1000 * 9.8) / areal);
  assert.ok(ups.length >= 3 && Math.abs(period - expected) / expected < 0.03, `bob period ${period?.toFixed(4)} s, expected ${expected.toFixed(4)}`);
  console.log(`bob ok: period ${period.toFixed(4)} s over ${ups.length - 1} cycles (expected ${expected.toFixed(4)})`);
}
// 3. Rights itself.
{
  const p = piece(restY, 20);
  for (let s = 0; s < 240 * 15; s++) lib.stepPiece(p, dt);
  const n = new THREE.Vector3(0, 1, 0).applyQuaternion(p.quat);
  assert.ok(n.y > 0.9995 && p.ang.length() < 0.01 && p.vel.length() < 0.001, `not flat and still: normal y ${n.y}, w ${p.ang.length()}, v ${p.vel.length()}`);
  console.log(`tilt ok: from 20° to normal y ${n.y.toFixed(6)}`);
}
// 4. Cracks tile the hole.
{
  const seeded = (seed) => { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };
  const cross = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  let runs = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const { cells, outline } = lib.iceCrack(1, -2, 0.5 + (seed % 5) * 0.25, seeded(seed * 4271));
    let sum = 0;
    for (const poly of cells) {
      sum += Math.abs(lib.polyArea(poly));
      const n = poly.length;
      for (let e1 = 0; e1 < n; e1++) for (let e2 = e1 + 2; e2 < n; e2++) {
        if (e1 === 0 && e2 === n - 1) continue;
        const P = poly[e1], Q = poly[(e1 + 1) % n], U = poly[e2], V = poly[(e2 + 1) % n];
        assert.ok(!(cross(P, Q, U) * cross(P, Q, V) < -1e-12 && cross(U, V, P) * cross(U, V, Q) < -1e-12), `piece crosses itself, seed ${seed}`);
      }
    }
    const hole = Math.abs(lib.polyArea(outline));
    assert.ok(Math.abs(sum - hole) < hole * 1e-9, `pieces ${sum} vs hole ${hole}, seed ${seed}`);
    runs++;
  }
  console.log(`cracks ok: ${runs} holes tiled exactly, no piece crosses itself`);
}
