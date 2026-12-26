// Reading the light pollution atlas and turning it into a Bortle estimate.
// No browser features here, so tests/core.test.mjs can run it in Node.

export const YEAR = 2025;
const SIZE = 600; // points per tile side, 1/120 degree apart

export const wrapLon = lon => lon >= -180 && lon < 180 ? lon : ((lon + 180) % 360 + 360) % 360 - 180;

export function distanceKm(a, b) {
  const r = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * r / 2) ** 2
    + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** "x_y" of the 5 degree tile, or null outside 65S to 75N. */
export function tileId({ lat, lon }) {
  if (!(lat >= -65 && lat < 75)) return null;
  return `${Math.floor((wrapLon(lon) + 180) / 5) + 1}_${Math.floor((lat + 65) / 5) + 1}`;
}

/** Tile bytes: a two-byte start value, then one-byte steps north and east. */
export function decodeTile(buffer) {
  const raw = new Int8Array(buffer);
  if (raw.length !== SIZE * SIZE + 1) throw new Error('Bad atlas tile');
  const out = new Int16Array(SIZE * SIZE);
  let start = 128 * raw[0] + raw[1];
  for (let row = 0; row < SIZE; row++) {
    if (row) start += raw[SIZE * row + 1];
    let level = start;
    out[SIZE * row] = level;
    for (let col = 1; col < SIZE; col++) out[SIZE * row + col] = level += raw[SIZE * row + col + 1];
  }
  return out;
}

const toRatio = level => Math.max(0, 5 / 195 * (Math.exp(0.0195 * level) - 1));

function cell({ lat, lon }) {
  const clamp = v => Math.min(SIZE - 1, Math.floor(v * 120));
  return [clamp((lat + 65) % 5), clamp((wrapLon(lon) + 180) % 5)];
}

/** Artificial brightness divided by natural, or null if the tile isn't loaded. */
export function ratioAt(tiles, p) {
  const tile = tiles.get(tileId(p));
  if (!tile) return null;
  const [row, col] = cell(p);
  return toRatio(tile[SIZE * row + col]);
}

/** Average over the surrounding 0.1 degree square. */
function areaRatio(tiles, p) {
  const tile = tiles.get(tileId(p));
  if (!tile) return null;
  const [row, col] = cell(p).map(v => v - v % 12);
  let sum = 0;
  for (let r = row; r < row + 12; r++) for (let c = col; c < col + 12; c++) sum += tile[SIZE * r + c];
  return toRatio(sum / 144);
}

/** Magnitudes per square arcsecond. 22 is a natural dark sky. */
export const magnitude = ratio => 22 - 2.5 * Math.log10(1 + ratio);

// Upper ratio limit of classes 1 to 8. Classes 4 to 6 follow the National Park
// Service comparison at djlorenz.github.io/astronomy/lp/bortle.html, where the
// usual conversion often read a class too dark. 7 to 9 continue the same steps.
export const LIMITS = [0.01, 0.11, 0.33, 1, 3, 9, 27, 46.77];

export function bortleClass(ratio) {
  const i = LIMITS.findIndex(limit => ratio < limit);
  return i < 0 ? 9 : i + 1;
}

/** Bortle on a finer scale, always 1 to 9. Class 5 covers 4.5 to 5.5. */
export function bortleValue(ratio) {
  const n = bortleClass(ratio);
  if (n === 1) return 1 + 0.5 * ratio / LIMITS[0];
  if (n === 9) return Math.min(9, 8.5 + 0.5 * Math.log(ratio / LIMITS[7]) / Math.log(Math.sqrt(3)));
  const low = LIMITS[n - 2];
  return n - 0.5 + Math.log(ratio / low) / Math.log(LIMITS[n - 1] / low);
}

export function isLand(mask, { lat, lon }) {
  const row = Math.min(1799, Math.max(0, Math.floor((lat + 90) * 10)));
  const col = Math.min(3599, Math.floor((wrapLon(lon) + 180) * 10));
  return (mask[row * 450 + (col >> 3)] >> (col & 7) & 1) === 1;
}

/** Centres of the 0.1 degree squares within a radius and inside the atlas. */
export function cellsWithin(origin, km) {
  const dLat = km / 111;
  const dLon = Math.min(180, km / (111 * Math.cos(Math.min(89, Math.abs(origin.lat) + dLat) * Math.PI / 180)));
  const out = [];
  for (let r = Math.floor((origin.lat - dLat) * 10); r <= Math.floor((origin.lat + dLat) * 10); r++) {
    for (let c = Math.floor((origin.lon - dLon) * 10); c <= Math.floor((origin.lon + dLon) * 10); c++) {
      const p = { lat: (r + 0.5) / 10, lon: wrapLon((c + 0.5) / 10) };
      if (tileId(p) && distanceKm(origin, p) <= km) out.push(p);
    }
  }
  return out;
}

export const tilesWithin = (origin, km) =>
  [...new Set([tileId(origin), ...cellsWithin(origin, km).map(tileId)].filter(Boolean))];

export const MIN_GAIN = 0.5; // Bortle steps that count as clearly darker

/** Nearest well-spaced areas in each darker class, classes taking turns. */
export function darkAreas(origin, km, homeRatio, tiles, mask, max = 16) {
  const limit = bortleValue(homeRatio) - MIN_GAIN;
  const byClass = Array.from({ length: 9 }, () => []);
  for (const p of cellsWithin(origin, km)) {
    if (!isLand(mask, p)) continue;
    const ratio = areaRatio(tiles, p);
    if (ratio === null || bortleValue(ratio) > limit) continue;
    byClass[bortleClass(ratio) - 1].push({ ...p, ratio, km: distanceKm(origin, p) });
  }
  const queues = byClass.filter(q => q.length);
  queues.forEach(q => q.sort((a, b) => b.km - a.km)); // nearest last
  const picked = [];
  while (picked.length < max && queues.some(q => q.length)) {
    for (const q of queues) {
      while (q.length && picked.length < max) {
        const next = q.pop();
        if (picked.every(p => distanceKm(p, next) >= 18)) { picked.push(next); break; }
      }
    }
  }
  return picked;
}

export const CLASSES = [
  ['Excellent dark sky', 'The Milky Way casts faint shadows. Trees and gear around you are nearly invisible.'],
  ['Truly dark sky', 'The summer Milky Way shows lots of structure. Clouds look like dark holes in the stars.'],
  ['Rural sky', 'The Milky Way still looks complex. There is a little glow low on the horizon.'],
  ['Rural/suburban sky', 'The Milky Way is clear overhead but lacks detail. Domes of light sit over nearby towns.'],
  ['Suburban sky', 'The Milky Way is weak overhead and gone near the horizon. Clouds are brighter than the sky.'],
  ['Bright suburban sky', 'The Milky Way shows only faintly straight up. The lowest part of the sky glows grayish white.'],
  ['Suburban/urban sky', 'The Milky Way is invisible or nearly so. The whole sky has a grayish tint.'],
  ['City sky', 'The sky glows gray or orange. Some stars in familiar constellations are missing.'],
  ['Inner-city sky', 'The whole sky is bright. Little beyond the Moon, planets and brightest stars is visible.'],
];

/** One OpenStreetMap request covering every dark area. */
export function overpassQuery(areas) {
  const kinds = ['["leisure"~"^(park|nature_reserve)$"]', '["boundary"~"^(national_park|protected_area)$"]',
    '["tourism"~"^(camp_site|viewpoint)$"]', '["natural"="beach"]'];
  return '[out:json][timeout:40];' + areas.map(a => {
    const near = `(around:9000,${a.lat.toFixed(2)},${a.lon.toFixed(2)})`;
    return `(${kinds.map(k => `nwr${near}${k}["name"]["access"!~"^(private|no)$"];`).join('')});out tags center 60;`;
  }).join('');
}

function kindOf(t) {
  if (t.boundary === 'national_park') return 'National park';
  if (t.tourism === 'camp_site') return 'Campground';
  if (t.tourism === 'viewpoint') return 'Viewpoint';
  if (t.natural === 'beach') return 'Beach';
  if (t.leisure === 'nature_reserve' || t.boundary) return 'Nature area';
  return 'Park';
}

/** Rates each place at its own spot and keeps up to three per area. */
export function pickPlaces(elements, areas, origin, km, homeRatio, tiles) {
  const limit = bortleValue(homeRatio) - MIN_GAIN;
  const groups = areas.map(() => []);
  for (const e of elements) {
    const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
    if (lat === undefined || !e.tags?.name) continue;
    const p = { lat, lon };
    const ratio = ratioAt(tiles, p);
    if (ratio === null || bortleValue(ratio) > limit || distanceKm(origin, p) > km) continue;
    let best = 0;
    areas.forEach((a, i) => { if (distanceKm(a, p) < distanceKm(areas[best], p)) best = i; });
    groups[best].push({ ...p, name: e.tags.name, kind: kindOf(e.tags), ratio });
  }
  const found = [];
  for (const group of groups) {
    let kept = 0;
    group.sort((a, b) => (a.kind === 'Park') - (b.kind === 'Park') || a.ratio - b.ratio);
    for (const p of group) {
      if (kept === 3) break;
      if (found.some(f => f.name === p.name || distanceKm(f, p) < 1)) continue;
      found.push(p);
      kept++;
    }
  }
  return found;
}
