// Run with: node --test
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import * as core from '../core.js';

const bytes = name => { const b = gunzipSync(readFileSync(new URL(name, import.meta.url))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const tiles = new Map([['22_22', core.decodeTile(bytes('tile_22_22.dat.gz'))]]);
const mask = new Uint8Array(bytes('../data/land.dat'));

test('matches the atlas website and gives sensible classes', () => {
  for (const [lat, lon, mag, n] of [
    [40.758, -73.9855, 16.738386542439237, 9], // Times Square
    [41.05, -71.95, 20.999160579589216, 5],    // Montauk
    [42.05, -74.45, 21.573652868534133, 4],    // Catskills
    [44.0, -74.6, 21.90698514957947, 2],       // Adirondacks
  ]) {
    const ratio = core.ratioAt(tiles, { lat, lon });
    assert.ok(Math.abs(core.magnitude(ratio) - mag) < 1e-9);
    assert.equal(core.bortleClass(ratio), n);
  }
});

test('Bortle is always 1 to 9 and has no jumps', () => {
  for (let r = 0; r < 1000; r += .05) assert.ok(core.bortleValue(r) >= 1 && core.bortleValue(r) <= 9);
  core.LIMITS.forEach((l, i) => {
    assert.ok(Math.abs(core.bortleValue(l) - i - 1.5) < 1e-3);
    assert.ok(Math.abs(core.bortleValue(l * .999999) - i - 1.5) < 1e-3);
  });
});

test('tile numbers', () => {
  assert.equal(core.tileId({ lat: -65, lon: 180 }), '1_1');
  assert.equal(core.tileId({ lat: 74.99, lon: 179.99 }), '72_28');
  assert.equal(core.tileId({ lat: 78, lon: 15 }), null);
});

test('dark areas near Albany are on land, spaced out and darker', () => {
  const origin = { lat: 42.65, lon: -73.75 }, home = core.ratioAt(tiles, origin);
  const areas = core.darkAreas(origin, 100, home, tiles, mask);
  assert.ok(areas.length > 5 && areas.length <= 16);
  areas.forEach((a, i) => {
    assert.ok(a.km <= 100 && core.isLand(mask, a) && core.bortleValue(a.ratio) <= core.bortleValue(home) - .5);
    for (const b of areas.slice(i + 1)) assert.ok(core.distanceKm(a, b) >= 18);
  });
});
