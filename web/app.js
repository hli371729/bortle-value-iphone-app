import {
  CLASSES, YEAR, bortleClass, bortleValue, darkAreas, decodeTile, distanceKm, isLand,
  magnitude, overpassQuery, pickPlaces, ratioAt, tilesWithin,
} from './core.js';
import { setPlace, tonightText } from './calendar.js';

const $ = id => document.getElementById(id);
const TILE_CACHE = `tiles-${YEAR}`;
// The second address is the same files from the same author's repository.
const SOURCES = [
  `https://djlorenz.github.io/astronomy/binary_tiles/${YEAR}/`,
  `https://raw.githubusercontent.com/djlorenz/djlorenz.github.io/master/astronomy/binary_tiles/${YEAR}/`,
];
const OVERPASS = 'https://overpass-api.de/api/interpreter';

const miles = /-(US|GB|LR|MM)\b/i.test(navigator.language);
const unitKm = miles ? 1.609344 : 1;
const unit = miles ? 'mi' : 'km';
const RADII = miles ? [30, 60, 120] : [50, 100, 200];
const WIDE = miles ? 600 : 1000;
const showKm = km => `${Math.round(km / unitKm)} ${unit}`;

const store = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full or blocked */ }
  },
};

const tiles = new Map();
let here = store.get('last', null); // { lat, lon, accuracy, time }
let radius = RADII.includes(store.get('radius')) ? store.get('radius') : RADII[1];
let sort = 'dark';
let places = [];
let picked = null;
let land, cities = [];
let searchRun = 0;
let shown = null; // where the map was last drawn for

const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
};

// ---- Atlas tiles, saved on the phone ----

async function unzip(buffer) {
  const head = new Uint8Array(buffer, 0, 2);
  if (head[0] !== 0x1f || head[1] !== 0x8b) return buffer; // already unzipped by the server
  return new Response(new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

const tileKey = id => new URL(`saved-tiles/${id}`, location.href).href;

async function saveTile(id) {
  const cache = await caches.open(TILE_CACHE);
  const saved = await cache.match(tileKey(id));
  if (saved) return saved.arrayBuffer();
  for (const base of SOURCES) {
    try {
      const r = await fetch(`${base}binary_tile_${id}.dat.gz`, { signal: AbortSignal.timeout(20000) });
      if (!r.ok) continue;
      const data = await r.arrayBuffer();
      decodeTile(await unzip(data)); // never save a broken file
      await cache.put(tileKey(id), new Response(data));
      return data;
    } catch { /* try the next address */ }
  }
  throw new Error('no-tile');
}

async function loadTile(id) {
  if (!tiles.has(id)) tiles.set(id, decodeTile(await unzip(await saveTile(id))));
}

/** Loads what it can and returns how many tiles are missing. */
async function loadAround(p, km) {
  const results = await Promise.allSettled(tilesWithin(p, km).map(loadTile));
  return results.filter(r => r.status === 'rejected').length;
}

// ---- Your sky ----

function locate() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject({ code: 2 });
    navigator.geolocation.getCurrentPosition(
      ({ coords: c }) => resolve({ lat: c.latitude, lon: c.longitude, accuracy: c.accuracy, time: Date.now() }),
      reject, { enableHighAccuracy: true, timeout: 45000, maximumAge: 60000 });
  });
}

async function update() {
  $('refresh').disabled = true;
  $('status').textContent = here ? 'Updating your location…' : 'Finding you…';
  try {
    here = await locate();
    store.set('last', here);
    await showHere();
  } catch (e) {
    const why = e?.code === 1
      ? 'Location is off. In iPhone Settings, go to Privacy & Security, Location Services, Safari Websites and allow it. Then tap Update.'
      : 'Couldn’t find your location. Step outside or near a window, then tap Update.';
    $('status').textContent = here
      ? `${why} Showing your reading from ${new Date(here.time).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}.`
      : why;
  } finally {
    $('refresh').disabled = false;
  }
}

function placeName(p) {
  let best = null, bestKm = 80;
  for (const [name, lat, lon] of cities) {
    if (Math.abs(lat - p.lat) > 1) continue;
    const km = distanceKm(p, { lat, lon });
    if (km < bestKm) { best = name; bestKm = km; }
  }
  if (!best) return `${p.lat.toFixed(3)}, ${p.lon.toFixed(3)}`;
  return bestKm < 5 ? best : `${showKm(bestKm)} from ${best}`;
}

const lightText = r => r < 0.01 ? 'Under 1% of natural'
  : r < 1 ? `${Math.round(r * 100)}% of natural` : `${r.toFixed(r < 10 ? 1 : 0)}× natural`;

async function showHere() {
  const p = here;
  if (p.lat < -65 || p.lat >= 75) {
    setPlace(p);
    $('status').textContent = 'The light pollution atlas only covers 65°S to 75°N, so there is no reading here.';
    for (const id of ['reading', 'eye', 'darker', 'offline']) $(id).hidden = true;
    return;
  }
  $('where').textContent = placeName(p);
  setPlace(p);
  await loadAround(p, 0);
  if (p !== here) return; // a newer location arrived meanwhile
  const ratio = ratioAt(tiles, p);
  if (ratio === null) {
    for (const id of ['reading', 'eye', 'darker', 'offline']) $(id).hidden = true;
    $('status').textContent = navigator.onLine === false
      ? 'You’re offline and this area isn’t saved on your phone. Your reading will load when you have signal.'
      : 'Couldn’t download the light pollution data. Check your connection, then tap Update.';
    return;
  }
  showReading(p, ratio);
  $('darker').hidden = $('offline').hidden = false;
  if (shown && distanceKm(shown, p) < .3) { showSaved(); return; }
  drawMap(); // with whatever is saved already
  const missing = await loadAround(p, RADII[2] * unitKm);
  if (p !== here) return;
  shown = missing ? null : p;
  drawMap();
  showSaved();
  findPlaces(); // not awaited, so a slow search never blocks the next update
}

function showReading(p, ratio) {
  const n = bortleClass(ratio);
  $('number').textContent = n;
  $('name').textContent = CLASSES[n - 1][0];
  $('look').textContent = CLASSES[n - 1][1];
  const facts = [
    ['On a finer scale', bortleValue(ratio).toFixed(1)],
    ['Artificial light', lightText(ratio)],
    ['Sky brightness (22 is darkest)', `${magnitude(ratio).toFixed(2)} mag/arcsec²`],
  ];
  facts.push(['Dark and Moon-free tonight', tonightText(p)]);
  const check = store.get('checks', []).findLast(c => distanceKm(c, p) < 2);
  if (check) facts.push([`Your eyes, ${new Date(check.time).toLocaleDateString([], { dateStyle: 'medium' })}`, `Class ${check.n}`]);
  $('facts').replaceChildren(...facts.map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v }))));
  $('status').textContent = p.accuracy > 2000
    ? `Your location is only accurate to about ${showKm(p.accuracy / 1000)}. Turn on Precise Location for a better reading.` : '';
  $('reading').hidden = $('eye').hidden = false;
  drawStars(bortleValue(ratio));
}

// Repeatable random numbers, so the stars don't jump around.
let seed = 42;
const random = () => {
  seed = seed + 0x6D2B79F5 | 0;
  let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};
const STARS = Array.from({ length: 1100 }, (_, i) => {
  const rank = 1 - i / 1100; // brightest first
  return [random(), random(), 0.5 + 1.2 * rank ** 6, 0.35 + 0.65 * rank ** 3];
});
let starLevel = 4;

/** Fewer stars and more glow as the Bortle number rises. */
function drawStars(level = starLevel) {
  starLevel = level;
  const canvas = $('stars'), dpr = Math.min(3, devicePixelRatio || 1);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const c = canvas.getContext('2d'), g = (level - 1) / 8;
  c.scale(dpr, dpr);
  const sky = c.createLinearGradient(0, 0, 0, h);
  const rgb = (...v) => `rgb(${v.map(Math.round).join(' ')})`;
  sky.addColorStop(0, rgb(7 + 22 * g, 9 + 18 * g, 26 + 24 * g));
  sky.addColorStop(.8, rgb(18 + 82 * g, 23 + 30 * g, 56 + 8 * g));
  sky.addColorStop(1, '#0b0f24');
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#fff';
  for (const [x, y, r, a] of STARS.slice(0, 12 + 1088 * (1 - g) ** 2.2)) {
    c.globalAlpha = a * (1 - .6 * g * y);
    c.beginPath(); c.arc(x * w, y * h, r, 0, 7); c.fill();
  }
}

// ---- Map, drawn from the saved tiles so it works offline ----

const RAMP = [[9, 10, 26], [23, 25, 66], [43, 42, 112], [82, 56, 146], [134, 66, 153], [190, 78, 138], [232, 108, 112], [248, 160, 112], [255, 226, 176]];
const project = p => { // position on the map, 0 to 1
  const half = radius * unitKm / 111.2;
  const dLon = ((p.lon - here.lon + 540) % 360) - 180;
  return [.5 + dLon * Math.cos(here.lat * Math.PI / 180) / half / 2, .5 - (p.lat - here.lat) / half / 2];
};
const unproject = (x, y) => {
  const half = radius * unitKm / 111.2;
  return { lat: here.lat - (y - .5) * 2 * half, lon: here.lon + (x - .5) * 2 * half / Math.cos(here.lat * Math.PI / 180) };
};

function drawMap() {
  const canvas = $('light'), n = canvas.width, c = canvas.getContext('2d');
  const image = c.createImageData(n, n);
  for (let y = 0, i = 0; y < n; y++) {
    for (let x = 0; x < n; x++, i += 4) {
      const p = unproject((x + .5) / n, (y + .5) / n);
      const ratio = ratioAt(tiles, p);
      let rgb = [40, 42, 52];
      if (ratio !== null) {
        const v = bortleValue(ratio) - 1, k = Math.min(7, Math.floor(v)), f = v - k;
        rgb = RAMP[k].map((a, j) => a + (RAMP[k + 1][j] - a) * f);
        if (!isLand(land, p)) rgb = [rgb[0] * .45, rgb[1] * .55 + 16, rgb[2] * .5 + 30];
      }
      image.data.set([...rgb, 255], i);
    }
  }
  c.putImageData(image, 0, 0);

  c.font = '600 21px -apple-system, system-ui, sans-serif';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  const taken = [[n / 2 - 40, n / 2 - 24, 80, 48]];
  let labels = 0;
  for (const [name, lat, lon] of cities) { // biggest first
    if (labels === 9) break;
    if (Math.abs(lat - here.lat) > 3) continue;
    const [u, v] = project({ lat, lon });
    if (u < .02 || v < .04 || u > .98 || v > .96) continue;
    const w = c.measureText(name).width, x = u * n + 9 + w > n - 8 ? u * n - 9 - w : u * n + 9, box = [x - 14, v * n - 18, w + 22, 36];
    if (taken.some(t => box[0] < t[0] + t[2] && t[0] < box[0] + box[2] && box[1] < t[1] + t[3] && t[1] < box[1] + box[3])) continue;
    taken.push(box); labels++;
    c.strokeStyle = '#05060fd0'; c.lineWidth = 6;
    c.strokeText(name, x, v * n);
    c.fillStyle = '#fff';
    c.fillText(name, x, v * n);
    c.beginPath(); c.arc(u * n, v * n, 3, 0, 7); c.fill();
  }
  c.fillStyle = '#4aa8ff'; c.strokeStyle = '#fff'; c.lineWidth = 5; // you
  c.beginPath(); c.arc(n / 2, n / 2, 10, 0, 7); c.stroke(); c.fill();
  drawPins();
}

function drawPins() {
  $('pins').replaceChildren(...places.map(p => {
    const [x, y] = project(p);
    const pin = el('button', { type: 'button', className: `pin${picked === p ? ' on' : ''}` },
      el('span', { textContent: bortleClass(p.ratio) }));
    pin.style.left = `${x * 100}%`;
    pin.style.top = `${y * 100}%`;
    pin.setAttribute('aria-label', `${p.name}, Bortle ${bortleClass(p.ratio)}`);
    pin.onclick = () => pick(p);
    return pin;
  }));
}

function placeRow(p, onShow) {
  const text = [el('strong', { textContent: p.name }), el('small', { textContent: `${p.kind}, ${showKm(distanceKm(here, p))}` })];
  const go = el('a', { className: 'go', textContent: 'Go', target: '_blank', rel: 'noopener',
    href: `https://maps.apple.com/?daddr=${p.lat.toFixed(5)},${p.lon.toFixed(5)}&dirflg=d` });
  go.setAttribute('aria-label', `Directions to ${p.name}`);
  const middle = onShow ? el('button', { type: 'button', className: 'show', onclick: onShow }, ...text) : el('div', {}, ...text);
  return el('div', { className: 'place' }, el('b', { textContent: bortleClass(p.ratio), ariaLabel: `Bortle ${bortleClass(p.ratio)}` }), middle, go);
}

function pick(p) {
  picked = p;
  $('picked').replaceChildren(placeRow(p));
  $('picked').hidden = false;
  drawPins();
}

$('light').onclick = e => {
  const box = e.currentTarget.getBoundingClientRect();
  const p = unproject((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height);
  const ratio = ratioAt(tiles, p);
  if (ratio !== null) pick({ ...p, ratio, name: placeName(p), kind: isLand(land, p) ? 'Spot on the map' : 'On the water' });
};

// ---- Places ----

function showPlaces() {
  const by = {
    near: (a, b) => distanceKm(here, a) - distanceKm(here, b),
    dark: (a, b) => bortleClass(a.ratio) - bortleClass(b.ratio) || by.near(a, b),
  };
  places.sort(by[sort]);
  $('sort').hidden = !places.length;
  $('places').replaceChildren(...places.map(p => el('li', {}, placeRow(p, () => {
    pick(p);
    $('map').scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }))));
  drawPins();
}

async function findPlaces() {
  const run = ++searchRun, p = here, km = radius * unitKm, home = ratioAt(tiles, p);
  $('picked').hidden = true;
  picked = null;
  const all = store.get('searches', []);
  const saved = all.find(s => s.radius === radius && distanceKm(s, p) < 10);
  const useSaved = () => {
    places = saved.places.map(s => ({ ...s, ratio: ratioAt(tiles, s) }))
      .filter(s => s.ratio !== null && distanceKm(p, s) <= km && bortleValue(s.ratio) <= bortleValue(home) - .5);
  };
  places = [];
  if (saved) useSaved();
  showPlaces();
  if (saved && Date.now() - saved.time < 30 * 864e5) {
    $('placeStatus').textContent = places.length ? '' : nothing(home);
    return;
  }
  const areas = darkAreas(p, km, home, tiles, land);
  if (!areas.length) { $('placeStatus').textContent = nothing(home); return; }
  $('placeStatus').textContent = 'Looking for parks, campgrounds and beaches…';
  try {
    const r = await fetch(OVERPASS, { method: 'POST', body: new URLSearchParams({ data: overpassQuery(areas) }), signal: AbortSignal.timeout(50000) });
    if (!r.ok) throw new Error(r.status);
    const data = await r.json();
    if (data.remark?.includes('error')) throw new Error(data.remark);
    if (run !== searchRun) return;
    places = pickPlaces(data.elements, areas, p, km, home, tiles);
    store.set('searches', [{ lat: p.lat, lon: p.lon, radius, time: Date.now(), places },
      ...all.filter(s => s !== saved)].slice(0, 20));
    $('placeStatus').textContent = places.length ? '' : nothing(home);
    showPlaces();
  } catch {
    if (run !== searchRun) return;
    if (places.length) { $('placeStatus').textContent = 'Showing places saved earlier.'; return; }
    $('placeStatus').replaceChildren('Couldn’t look up place names. The map still works: tap a dark area to read it and get directions. ',
      el('button', { type: 'button', textContent: 'Try again', onclick: findPlaces }));
  }
}

const nothing = home => `Nothing within ${radius} ${unit} is clearly darker than your Bortle ${bortleClass(home)}. Try a longer distance.`;

// ---- Offline ----

async function missingWithin(range) {
  const cache = await caches.open(TILE_CACHE);
  const have = new Set((await cache.keys()).map(r => r.url));
  return tilesWithin(here, range * unitKm).filter(id => !have.has(tileKey(id)));
}

async function showSaved() {
  const near = await missingWithin(RADII[2]), wide = await missingWithin(WIDE);
  const shell = await caches.match('./');
  const base = near.length || !shell ? 'Some of this area isn’t saved yet. Keep the app open while you have signal.'
    : wide.length ? `Sky readings and the map are saved for ${RADII[2]} ${unit} around you, and work with no signal.`
      : `Sky readings and the map are saved for ${WIDE} ${unit} around you, and work with no signal.`;
  $('saved').textContent = `${base} The Moon calendar and sky events always work. Place searches you’ve already done are saved too. For directions without signal, download the area in Apple Maps.`;
  $('save').hidden = !wide.length;
  $('save').textContent = `Save ${WIDE} ${unit} around here`;
}

$('save').onclick = async () => {
  const button = $('save');
  button.disabled = true;
  const ids = await missingWithin(WIDE);
  let done = 0, failed = 0;
  const next = async () => {
    while (ids.length) {
      try { await saveTile(ids.pop()); } catch { failed++; }
      button.textContent = `Saving, ${++done} of ${done + ids.length}`;
    }
  };
  await Promise.all([next(), next(), next(), next()]);
  button.disabled = false;
  await showSaved();
  if (failed) $('saved').textContent = 'Some of the area didn’t save. Check your connection and try again.';
};

// ---- Controls and start ----

$('radius').replaceChildren(...RADII.map(r => el('option', { value: r, textContent: `${r} ${unit}`, selected: r === radius })));
$('radius').onchange = e => {
  radius = Number(e.target.value);
  store.set('radius', radius);
  drawMap();
  findPlaces();
};
$('sort').onclick = e => {
  const button = e.target.closest('button');
  if (!button) return;
  sort = button.dataset.sort;
  for (const b of $('sort').children) b.setAttribute('aria-pressed', b === button);
  showPlaces();
};
$('scale').replaceChildren(...RAMP.map((c, i) => {
  const s = el('span', { textContent: i + 1 });
  s.style.background = `rgb(${c})`;
  s.style.color = i > 5 ? '#1a0d14' : '#fff';
  return s;
}));
$('classes').replaceChildren(...CLASSES.map(([name, look], i) => el('li', {}, el('button', {
  type: 'button',
  onclick() {
    store.set('checks', [...store.get('checks', []), { n: i + 1, lat: here.lat, lon: here.lon, time: Date.now() }]);
    showReading(here, ratioAt(tiles, here));
    $('eyeDialog').close();
  },
}, el('b', { textContent: i + 1 }), el('span', {}, el('strong', { textContent: name }), look)))));
$('eye').onclick = () => $('eyeDialog').showModal();
$('eyeClose').onclick = () => $('eyeDialog').close();
$('refresh').onclick = update;
$('install').hidden = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

const starSize = new ResizeObserver(() => drawStars());
starSize.observe($('sky'));
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (Date.now() - hiddenAt > 5 * 60000 && !$('refresh').disabled) update();
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.ready.then(() => { if (here && !$('offline').hidden) showSaved(); });
}
navigator.storage?.persist?.().catch(() => {});

const [mask, list] = await Promise.all([
  fetch('data/land.dat').then(r => r.arrayBuffer()).then(unzip),
  fetch('data/cities.json').then(r => r.json()),
]);
land = new Uint8Array(mask);
cities = list;
if (here) showHere().catch(() => {}); // last reading first, then the new one
update();
