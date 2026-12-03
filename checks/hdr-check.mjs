// Decodes the page's base64 HDR text (default ../textures/winter_lake_01_1k.hdr.b64.txt) with three.js's own
// RGBELoader (r170), checks it matches the original Poly Haven .hdr byte for byte when one is given, and finds
// the sun: the centre of the brightest 0.05% of pixels, as a three.js direction.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from './vendor/three.module.js';
import { RGBELoader } from './vendor/RGBELoader.js';

// --control drops the first 16 bytes (the #?RADIANCE header), which must fail.
const [txtPath = new URL('../textures/winter_lake_01_1k.hdr.b64.txt', import.meta.url), hdrPath] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
let bytes = Buffer.from(readFileSync(txtPath, 'utf8'), 'base64');
if (hdrPath) assert.ok(bytes.equals(readFileSync(hdrPath)), 'base64 text does not decode to the original .hdr');
if (process.argv.includes('--control')) bytes = bytes.subarray(16);
const tex = new RGBELoader().setDataType(THREE.FloatType).parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
const { width: W, height: H, data } = tex;
assert.ok(W === 2 * H && data.length === W * H * 4, `unexpected HDR size ${W}x${H}`);
const lum = new Float32Array(W * H);
for (let i = 0; i < W * H; i++) lum[i] = 0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2];
const sorted = Float32Array.from(lum).sort();
const cut = sorted[Math.floor(sorted.length * 0.9995)];
let sx = 0, sy = 0, sz = 0, n = 0;
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  if (lum[y * W + x] < cut) continue;
  // RGBELoader rows run top to bottom; three's equirect: u = atan2(z, x) / 2π + 0.5, v = asin(y) / π + 0.5.
  const u = (x + 0.5) / W, v = 1 - (y + 0.5) / H;
  const phi = (u - 0.5) * 2 * Math.PI, lat = (v - 0.5) * Math.PI;
  sx += Math.cos(lat) * Math.cos(phi); sy += Math.sin(lat); sz += Math.cos(lat) * Math.sin(phi); n++;
}
const d = new THREE.Vector3(sx, sy, sz).normalize();
console.log(`decode ok: ${W}x${H}${hdrPath ? ', byte-identical' : ''}; brightest ${n} px, peak ${sorted[sorted.length - 1].toFixed(1)}, median ${sorted[sorted.length >> 1].toFixed(3)}`);
console.log(`sun direction: ${d.x.toFixed(4)}, ${d.y.toFixed(4)}, ${d.z.toFixed(4)}  (elevation ${THREE.MathUtils.radToDeg(Math.asin(d.y)).toFixed(1)}°)`);
