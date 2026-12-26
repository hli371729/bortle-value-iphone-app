// Dates here are published ones, checked in UTC.
process.env.TZ = 'UTC';
import assert from 'node:assert/strict';
import test from 'node:test';
const { isMoonFree, nightAt, quartersIn, skyEvents } = await import('../astro.js');
const day = d => d.toISOString().slice(0, 10);
const find = (events, title) => events.filter(e => e.title === title).map(e => day(e.date));

test('oppositions, solstice and meteor showers in 2027', () => {
  const e = skyEvents(new Date('2027-01-01T00:00Z'), 364, { lat: 42.65, lon: -73.75 });
  assert.deepEqual(find(e, 'Mars at opposition'), ['2027-02-19']);
  assert.deepEqual(find(e, 'June solstice'), ['2027-06-21']);
  assert.equal(find(e, 'Geminids peak').length, 1);
  assert.match(find(e, 'Geminids peak')[0], /2027-12-1[34]/);
  assert.ok(e.every((x, i) => !i || e[i - 1].date <= x.date));
});

test('eclipses depend on where you are', () => {
  const at = (from, p) => skyEvents(new Date(from), 40, p).filter(e => e.type === 'Eclipse').map(e => `${e.title} ${day(e.date)}`);
  assert.deepEqual(at('2027-07-15T00:00Z', { lat: 36, lon: -5.6 }), ['Total solar eclipse 2027-08-02']);
  assert.deepEqual(at('2027-07-15T00:00Z', { lat: 42.65, lon: -73.75 }), []);
  assert.deepEqual(at('2025-03-01T00:00Z', { lat: 42.65, lon: -73.75 }), ['Total lunar eclipse 2025-03-14', 'Partial solar eclipse 2025-03-29']);
});

test('Moon phases and dark hours', () => {
  const q = quartersIn(2027, 0);
  assert.equal(q[7].name, 'New Moon');
  assert.equal(q[22].name, 'Full Moon');
  const london = { lat: 51.5, lon: 0 };
  assert.ok(isMoonFree(nightAt(new Date(2027, 0, 7), london)));
  assert.equal(nightAt(new Date(2027, 0, 21), london).hours, 0);
  assert.equal(nightAt(new Date(2027, 5, 20), { lat: 69.6, lon: 18.9 }).from, null); // midnight sun
});
