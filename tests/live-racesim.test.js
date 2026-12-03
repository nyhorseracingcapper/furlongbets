const test = require('node:test'); const assert = require('node:assert');
const LRS = require('../js/live-racesim.js');
test('live racesim: call rows from the table and the file normalize the same', () => {
  const a = LRS._normCall({ card_date: '1203', track: 'FG', race: '1', verdict: 'PLAY', pick_pgm: '1', pick_horse: 'X', odds_at_call: 1, mtp_at_call: 2, reasoning: 'r', decided_at: '2026-12-03T13:00:00-05:00' });
  const b = LRS._normCall({ trk: 'FG', race: '1', decision: 'PLAY', pick: { pgm: '1', horse: 'X' }, odds_dec: 2, mtp_at_decision: 2, reason: 'r', decided_at: '2026-12-03T13:00:00-05:00' });
  assert.deepEqual(a, b);
});
test('live racesim: severe drifter needs every runner priced', () => {
  const r = { trk: 'T', race: '1', horses: [{ pgm: '1', ml: 1, eng: 40 }, { pgm: '2', ml: 2, eng: 30 }, { pgm: '3', ml: 3, eng: 30 }] };
  const q = { 'T|1|1': { dec: 1.6 }, 'T|1|2': { dec: 12 }, 'T|1|3': { dec: 3 } };
  const m = LRS._metrics(r, { quote: (t, rr, p) => q[t + '|' + rr + '|' + p] || null });
  assert.equal(m.hs.find(h => h.pgm === '2').lab, 'sev');
  delete q['T|1|3']; const m2 = LRS._metrics(r, { quote: (t, rr, p) => q[t + '|' + rr + '|' + p] || null });
  assert.equal(m2.allLive, false); assert.equal(m2.hs.find(h => h.pgm === '2').lab, null);
});
test('live racesim: render shows filter bar, waiting and no-call states', () => {
  const sim = { races: { 'T|1': { trk: 'T', race: '1', post: '1:00 PM', setup: 'VULNERABLE_FAV', pace: 'CONTESTED', tier: 'MINOR', horses: [{ pgm: '1', name: 'A', ml: 1, eng: 40, robot: [] }] },
                         'T|2': { trk: 'T', race: '2', post: '1:30 PM', setup: 'CHALK', pace: 'HONEST', tier: 'MINOR', horses: [{ pgm: '1', name: 'B', ml: 1, eng: 50, robot: ['RS482'], nolo: true }] } } };
  LRS._metrics(sim.races['T|1'], { quote: () => null, races: [{ trk: 'T', race: '1' }, { trk: 'T', race: '2' }], state: (x) => x.race === '1' ? { k: 'off' } : { k: 'up', mtp: 12 } });
  const h = LRS.render(sim);
  for (const s of ['All Races', 'Going to Post Soon', 'Gamblar PLAYs', 'VULNERABLE_FAV', 'Has Live Odds', 'NO CALL — RACE WENT OFF', 'WAITING FOR 2–3 MTP', 'MINOR TRACK', 'ROBOT17 RS482', 'NOLO', 'MTP 12']) assert.ok(h.includes(s), s);
});
