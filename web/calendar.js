// Draws the Moon calendar and the sky events list.
import { isMoonFree, moonAt, nightAt, nightOf, noonOf, phaseName, quartersIn, skyEvents } from './astro.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const clock = d => d ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : 'None';
const span = ([a, b]) => `${clock(a)} to ${clock(b)}`;
const sameDay = (a, b) => a.toDateString() === b.toDateString();

let place = null, placeKey = '';
let selected = nightOf(new Date());
let month = new Date(selected.getFullYear(), selected.getMonth(), 1);
let events = [], kind = 'All', eventsDay = '';

/** The Moon's face, lit on the right while waxing as seen from the north. */
function moonSvg(angle) {
  const a = angle * Math.PI / 180, rx = Math.abs(Math.cos(a)) * 46;
  const waxing = angle < 180, crescent = Math.cos(a) > 0;
  const outer = waxing ? 1 : 0, inner = waxing === crescent ? 0 : 1;
  return `<svg class="moon" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="47" fill="#3a4070"/>`
    + `<path d="M50 4A46 46 0 0 ${outer} 50 96A${rx.toFixed(2)} 46 0 0 ${inner} 50 4Z" fill="#f4f1e4"/></svg>`;
}

function darkText(n) {
  if (!n.from) return 'It never gets fully dark';
  if (!n.dark.length) return 'None, the Moon is up';
  return n.dark.map(span).join(', then ');
}

export const tonightText = p => darkText(nightAt(nightOf(new Date()), p));

function drawMonth() {
  const y = month.getFullYear(), m = month.getMonth(), quarters = quartersIn(y, m), tonight = nightOf(new Date());
  $('monthName').textContent = month.toLocaleDateString([], { month: 'long', year: 'numeric' });
  const blanks = '<span></span>'.repeat(month.getDay());
  const count = new Date(y, m + 1, 0).getDate();
  $('days').className = place?.lat < 0 ? 'south' : '';
  $('days').innerHTML = blanks + Array.from({ length: count }, (_, i) => {
    const date = new Date(y, m, i + 1, 12), { angle, lit } = moonAt(new Date(y, m, i + 1, 22));
    const free = place && isMoonFree(nightAt(date, place));
    const name = quarters[i + 1]?.name ?? phaseName(angle);
    const label = `${date.toLocaleDateString([], { month: 'long', day: 'numeric' })}, ${name}, ${Math.round(lit * 100)}% lit${free ? ', dark and mostly Moon-free' : ''}`;
    return `<button type="button" class="day${free ? ' free' : ''}${sameDay(date, tonight) ? ' now' : ''}" data-day="${i + 1}" aria-pressed="${sameDay(date, selected)}" aria-label="${esc(label)}">${moonSvg(angle)}<span>${i + 1}</span></button>`;
  }).join('');
  $('moonHint').textContent = place
    ? 'Blue nights are the best for stargazing, with little or no Moon during the dark hours. Tap a night for times.'
    : 'Allow location to see dark hours and rise and set times. Tap a night for details.';
}

function drawNight() {
  const { angle, lit } = moonAt(new Date(selected.getFullYear(), selected.getMonth(), selected.getDate(), 22));
  const quarter = quartersIn(selected.getFullYear(), selected.getMonth())[selected.getDate()];
  const rows = [];
  if (quarter) rows.push([quarter.name, clock(quarter.time)]);
  if (place) {
    const n = nightAt(selected, place);
    const next = t => t && !sameDay(t, selected) ? `${clock(t)} next day` : clock(t);
    rows.push(['Dark and Moon-free', darkText(n)], ['Sunset', clock(n.sunset)], ['Fully dark', n.from ? span([n.from, n.to]) : 'Never'],
      ['Moonrise', next(n.moonrise)], ['Moonset', next(n.moonset)], ['Sunrise', next(n.sunrise)]);
  }
  $('night').innerHTML = `<div class="nightTop${place?.lat < 0 ? ' south' : ''}">${moonSvg(angle)}<div><strong>${esc(quarter?.name ?? phaseName(angle))}</strong>`
    + `Night of ${esc(selected.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }))}<br>${Math.round(lit * 100)}% lit</div></div>`
    + `<dl>${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
}

function moonNote(e) {
  if (e.lit === undefined) return '';
  const pct = Math.round(e.lit * 100);
  return ` Moon ${pct}% lit${pct < 25 ? ', so little moonlight in the way' : pct > 65 ? ', so moonlight will hide the fainter ones' : ''}.`;
}

function drawEvents() {
  const kinds = ['All', ...new Set(events.map(e => e.type))];
  if (!kinds.includes(kind)) kind = 'All';
  $('kinds').innerHTML = kinds.map(k => `<button type="button" data-kind="${k}" aria-pressed="${k === kind}">${k === 'All' ? k : { Meteors: 'Meteors', Eclipse: 'Eclipses', Planet: 'Planets', Season: 'Seasons', Moon: 'Moon' }[k]}</button>`).join('');
  $('eventHint').textContent = place
    ? 'The next 12 months, in your phone’s time zone. Eclipses are only the ones you can see from here.'
    : 'The next 12 months, in your phone’s time zone. Allow location to check what is visible from where you are.';
  let year = new Date().getFullYear();
  $('eventList').innerHTML = events.filter(e => kind === 'All' || e.type === kind).map(e => {
    const d = e.date, head = d.getFullYear() === year ? '' : `<li class="year">${year = d.getFullYear()}</li>`;
    const after = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    const when = e.night ? `Night of ${d.toLocaleDateString([], { weekday: 'long' })} into ${after.toLocaleDateString([], { weekday: 'long' })}`
      : d.toLocaleDateString([], { weekday: 'long' }) + (e.range ? `, ${span(e.range)}, peak ${clock(d)}` : e.time ? `, ${clock(d)}` : '');
    return `${head}<li><time><b>${d.getDate()}</b>${esc(d.toLocaleDateString([], { month: 'short' }))}</time>`
      + `<div><strong>${esc(e.title)}</strong><span class="when">${esc(when)}</span><p>${esc(e.text + moonNote(e))}</p></div></li>`;
  }).join('');
}

function refreshEvents() {
  eventsDay = new Date().toDateString();
  events = skyEvents(new Date(), 365, place);
  drawEvents();
}

function drawAll() {
  drawMonth();
  drawNight();
  setTimeout(refreshEvents, 30); // let the screen paint first
}

/** Called with each new location. Small moves don't change the calendar. */
export function setPlace(p) {
  const key = `${p.lat.toFixed(1)},${p.lon.toFixed(1)}`;
  if (key === placeKey && eventsDay === new Date().toDateString()) return;
  placeKey = key;
  place = { lat: p.lat, lon: p.lon };
  drawAll();
}

function choose(date) {
  selected = noonOf(date);
  if (selected.getMonth() !== month.getMonth() || selected.getFullYear() !== month.getFullYear()) month = new Date(selected.getFullYear(), selected.getMonth(), 1);
  drawMonth();
  drawNight();
}
const turn = by => { month = new Date(month.getFullYear(), month.getMonth() + by, 1); drawMonth(); };

$('week').innerHTML = Array.from({ length: 7 }, (_, i) => `<span>${esc(new Date(2023, 0, i + 1).toLocaleDateString([], { weekday: 'short' }))}</span>`).join('');
$('prev').onclick = () => turn(-1);
$('next').onclick = () => turn(1);
$('today').onclick = () => choose(nightOf(new Date()));
$('days').onclick = e => {
  const day = e.target.closest('.day')?.dataset.day;
  if (!day) return;
  choose(new Date(month.getFullYear(), month.getMonth(), day));
  $('days').querySelector(`[data-day="${day}"]`).focus({ preventScroll: true });
};
$('kinds').onclick = e => {
  const button = e.target.closest('button');
  if (button) { kind = button.dataset.kind; drawEvents(); }
};
drawAll();
