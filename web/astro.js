// Moon calendar and sky events, worked out on the phone so they need no signal.
// Uses Astronomy Engine by Don Cross (MIT). No browser features here.
import * as A from './vendor/astronomy.js';

const DAY = 864e5;
const observer = p => new A.Observer(p.lat, p.lon, 0);

function altitude(body, date, obs) {
  const eq = A.Equator(body, date, obs, true, true);
  return A.Horizon(date, obs, eq.ra, eq.dec, 'normal').altitude;
}

export const noonOf = date => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
/** The evening a night starts on: 2 AM on the 14th belongs to the 13th. */
export const nightOf = date => noonOf(new Date(date.getTime() - DAY / 2));

/** Moon angle (0 new, 90 first quarter, 180 full) and share of the disc lit. */
export function moonAt(date) {
  return { angle: A.MoonPhase(date), lit: A.Illumination(A.Body.Moon, date).phase_fraction };
}

/** For nights between the exact phases that quartersIn lists. */
export const phaseName = angle =>
  ['Waxing crescent', 'Waxing gibbous', 'Waning gibbous', 'Waning crescent'][Math.floor(angle / 90) % 4];

/** Exact new, quarter and full Moons in a month, keyed by day of the month. */
export function quartersIn(year, month) {
  const end = new Date(year, month + 1, 1), out = {};
  for (let q = A.SearchMoonQuarter(new Date(year, month, 1)); q.time.date < end; q = A.NextMoonQuarter(q)) {
    out[q.time.date.getDate()] = { name: ['New Moon', 'First quarter', 'Full Moon', 'Last quarter'][q.quarter], time: q.time.date };
  }
  return out;
}

/**
 * One night, noon to noon. `dark` lists the times when the Sun is 18 degrees or
 * more below the horizon and the Moon is down.
 */
export function nightAt(date, place) {
  const obs = observer(place), noon = noonOf(date), end = new Date(noon.getTime() + DAY);
  const within = t => t && t.date < end ? t.date : null;
  const rise = (body, dir, from = noon) => within(A.SearchRiseSet(body, obs, dir, from, 1));
  const night = {
    sunset: rise(A.Body.Sun, -1), sunrise: rise(A.Body.Sun, 1),
    moonrise: rise(A.Body.Moon, 1), moonset: rise(A.Body.Moon, -1),
    from: within(A.SearchAltitude(A.Body.Sun, obs, -1, noon, 1, -18)), to: null, dark: [], hours: 0,
  };
  if (night.from) night.to = within(A.SearchAltitude(A.Body.Sun, obs, 1, night.from, 1, -18)) ?? end;
  else if (altitude(A.Body.Sun, noon, obs) < -18) { night.from = noon; night.to = end; }
  else return night;

  let t = night.from, up = altitude(A.Body.Moon, t, obs) > -0.8;
  while (t < night.to) {
    const change = A.SearchRiseSet(A.Body.Moon, obs, up ? -1 : 1, t, 1.2)?.date;
    const stop = change && change < night.to ? change : night.to;
    if (!up && stop - t > 60000) night.dark.push([t, stop]);
    t = stop > t ? stop : new Date(t.getTime() + 60000);
    up = !up;
  }
  night.hours = night.dark.reduce((sum, [a, b]) => sum + (b - a) / 36e5, 0);
  return night;
}

/** True when the Moon leaves at least three quarters of the dark hours alone. */
export const isMoonFree = n => n.hours > 0 && n.hours >= .75 * (n.to - n.from) / 36e5;

// Peak solar longitude (J2000), rate under ideal skies, and radiant declination,
// from the International Meteor Organization's shower calendar.
const SHOWERS = [
  ['Quadrantids', 283.15, 80, 49, 'Best before dawn. The peak lasts only a few hours.'],
  ['Lyrids', 32.32, 18, 34, 'Best after midnight.'],
  ['Eta Aquariids', 45.5, 50, -1, 'Best in the last hours before dawn.'],
  ['Southern Delta Aquariids', 127.5, 25, -16, 'Best around 2 AM.'],
  ['Perseids', 140.0, 100, 58, 'Best from midnight to dawn.'],
  ['Orionids', 208, 20, 16, 'Best after midnight.'],
  ['Leonids', 235.27, 15, 22, 'Best after midnight.'],
  ['Geminids', 262.2, 150, 33, 'Good from mid-evening, best around 2 AM.'],
  ['Ursids', 270.7, 10, 75, 'Best before dawn.'],
];

function meteorShowers(start, end, place) {
  const out = [];
  for (const [name, longitude, rate, dec, tip] of SHOWERS) {
    if (place && 90 - Math.abs(place.lat - dec) < 10) continue; // never gets high enough
    for (let from = new Date(start.getTime() - DAY); from < end;) {
      const years = (from - Date.UTC(2000, 0, 1)) / DAY / 365.25;
      const peak = A.SearchSunLongitude((longitude + years * 0.01397) % 360, from, 370)?.date;
      if (!peak) break;
      const evening = nightOf(peak);
      if (peak < end && evening.getTime() + DAY > start.getTime()) {
        const lit = moonAt(new Date(evening.getTime() + 14 * 36e5)).lit;
        out.push({
          type: 'Meteors', title: `${name} peak`, date: evening, night: true, lit,
          text: `Up to ${rate} an hour under a perfect sky, and fewer in most places. ${tip}`,
        });
      }
      from = new Date(peak.getTime() + 300 * DAY);
    }
  }
  return out;
}

function eclipses(start, end, place) {
  const out = [], obs = place && observer(place);
  for (let e = A.SearchLunarEclipse(start); e.peak.date < end; e = A.NextLunarEclipse(e.peak)) {
    if (e.kind === 'penumbral') continue; // barely visible by eye
    const half = e.sd_partial; // minutes either side of the peak
    const from = new Date(e.peak.date - half * 60000), to = new Date(e.peak.date.getTime() + half * 60000);
    const seen = obs && [from, e.peak.date, to].map(t => altitude(A.Body.Moon, t, obs) > 0);
    if (seen && !seen.some(Boolean)) continue;
    out.push({
      type: 'Eclipse', title: `${e.kind === 'total' ? 'Total' : 'Partial'} lunar eclipse`, date: e.peak.date, time: true, range: [from, to],
      text: `${e.kind === 'total' ? 'The Moon turns dark red.' : 'Earth’s shadow covers part of the Moon.'}${seen && !seen.every(Boolean) ? ' The Moon is below your horizon for part of it.' : ''} Safe to watch with your eyes.`,
    });
  }
  if (!obs) return out;
  for (let e = A.SearchLocalSolarEclipse(start, obs); e.peak.time.date < end; e = A.NextLocalSolarEclipse(e.peak.time, obs)) {
    const up = e.peak.altitude > 0;
    out.push({
      type: 'Eclipse', title: `${{ total: 'Total', annular: 'Annular' }[e.kind] ?? 'Partial'} solar eclipse`, date: e.peak.time.date, time: true,
      range: [e.partial_begin.time.date, e.partial_end.time.date],
      text: `${up ? `Covers ${Math.max(1, Math.round(e.obscuration * 100))}% of the Sun where you are.` : 'The Sun is below your horizon at the peak, so you see only part of it.'} Use eclipse glasses.`,
    });
  }
  return out;
}

const PLANETS = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn'];

function planets(start, end) {
  const out = [];
  for (const [name, text] of [
    ['Mars', 'At its brightest for about two years, and up all night.'],
    ['Jupiter', 'At its brightest this year, and up all night. Binoculars show its moons.'],
    ['Saturn', 'At its brightest this year, and up all night. A small telescope shows the rings.'],
    ['Uranus', 'At its best this year. Use binoculars.'],
    ['Neptune', 'At its best this year. Use a telescope.'],
  ]) {
    for (let t = A.SearchRelativeLongitude(name, 0, start); t.date < end; t = A.SearchRelativeLongitude(name, 0, t.AddDays(30))) {
      out.push({ type: 'Planet', title: `${name} at opposition`, date: t.date, text });
    }
  }
  for (const name of ['Mercury', 'Venus']) {
    for (let e = A.SearchMaxElongation(name, start); e.time.date < end; e = A.SearchMaxElongation(name, e.time.AddDays(5))) {
      const evening = e.visibility === 'evening';
      out.push({
        type: 'Planet', title: `${name} farthest from the Sun`, date: e.time.date,
        text: `Look ${evening ? 'west after sunset' : 'east before sunrise'}. It is ${Math.round(e.elongation)}° from the Sun.`,
      });
    }
  }
  const pairs = PLANETS.flatMap((a, i) => PLANETS.slice(i + 1).map(b => [a, b]));
  const gapAt = (a, b, t) => A.AngleBetween(A.GeoVector(a, t, true), A.GeoVector(b, t, true));
  const days = Math.ceil((end - start) / DAY) + 1, tracks = pairs.map(() => []);
  for (let d = -1; d <= days; d++) {
    const t = new Date(start.getTime() + d * DAY);
    const v = Object.fromEntries(PLANETS.map(p => [p, A.GeoVector(p, t, true)]));
    pairs.forEach(([a, b], i) => tracks[i].push(A.AngleBetween(v[a], v[b])));
  }
  pairs.forEach(([a, b], i) => {
    const g = tracks[i];
    for (let d = 1; d < g.length - 1; d++) {
      if (g[d] > 2.5 || g[d] > g[d - 1] || g[d] >= g[d + 1]) continue;
      let best = null, gap = 99;
      for (let h = -24; h <= 24; h++) {
        const t = new Date(start.getTime() + (d - 1) * DAY + h * 36e5), s = gapAt(a, b, t);
        if (s < gap) { gap = s; best = t; }
      }
      const sun = A.Elongation(a, best);
      if (gap > 2 || sun.elongation < 15 || best < start || best >= end) continue;
      out.push({
        type: 'Planet', title: `${a} and ${b} close together`, date: best,
        text: `${gap.toFixed(1)}° apart${gap < .6 ? ', about a Moon’s width or less' : ''}. Look ${sun.visibility === 'evening' ? 'after sunset' : 'before sunrise'}.`,
      });
    }
  });
  return out;
}

function sunAndMoon(start, end) {
  const out = [];
  for (let y = start.getFullYear(); y <= end.getFullYear(); y++) {
    const s = A.Seasons(y);
    for (const [t, title, text] of [
      [s.mar_equinox, 'March equinox', 'Day and night are about equal.'],
      [s.jun_solstice, 'June solstice', 'Shortest night of the year in the north, longest in the south.'],
      [s.sep_equinox, 'September equinox', 'Day and night are about equal.'],
      [s.dec_solstice, 'December solstice', 'Longest night of the year in the north, shortest in the south.'],
    ]) out.push({ type: 'Season', title, date: t.date, time: true, text });
  }
  for (let t = A.SearchMoonPhase(180, start, 40); t.date < end; t = A.SearchMoonPhase(180, t.AddDays(20), 40)) {
    const km = A.Illumination(A.Body.Moon, t).geo_dist * A.KM_PER_AU;
    if (km < 360000) out.push({ type: 'Moon', title: 'Supermoon', date: t.date, time: true, text: `A full Moon at its closest, ${Math.round(km / 1000)},000 km away. It washes out faint stars.` });
  }
  return out;
}

/** Everything worth going outside for, in date order. Place is optional. */
export function skyEvents(start, days, place) {
  const end = new Date(start.getTime() + days * DAY);
  return [...meteorShowers(start, end, place), ...eclipses(start, end, place), ...planets(start, end), ...sunAndMoon(start, end)]
    .filter(e => e.date < end && (e.night ? e.date.getTime() + DAY > start.getTime() : e.date >= start))
    .sort((a, b) => a.date - b.date);
}
