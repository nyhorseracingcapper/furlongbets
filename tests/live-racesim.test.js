const test = require('node:test'); const assert = require('node:assert');
const LRS = require('../js/live-racesim.js');
const mk = () => ({ races: {
  'T|1': { trk: 'T', race: '1', post: '1:00 PM', setup: 'VULNERABLE_FAV', pace: 'CONTESTED', tier: 'MINOR', horses: [{ pgm: '1', name: 'Alpha', ml: 1, eng: 40, robot: [] }, { pgm: '2', name: 'Bravo', ml: 3, eng: 35, robot: [] }, { pgm: '3', name: 'Charlie', ml: 5, eng: 25, robot: [] }] },
  'T|2': { trk: 'T', race: '2', post: '1:30 PM', setup: 'CHALK', pace: 'SOFT_NO_SPEED', tier: 'MINOR', horses: [{ pgm: '1', name: 'Delta', ml: 1, eng: 50, robot: ['RS482'], nolo: true }, { pgm: '2', name: 'Echo', ml: 2, eng: 50, robot: [] }] },
  'T|3': { trk: 'T', race: '3', post: '2:00 PM', setup: 'STANDARD', pace: 'HONEST', tier: 'MAJOR', horses: [{ pgm: '1', name: 'Fox', ml: 2, eng: 60, robot: [] }, { pgm: '2', name: 'Golf', ml: 2, eng: 40, robot: [] }] } } });
const T0 = Date.UTC(2026, 11, 3, 18, 0, 0);
function ctx(q, states) {
  return { races: [{ trk: 'T', race: '1' }, { trk: 'T', race: '2' }, { trk: 'T', race: '3' }], mmdd: '1203',
    quote: (t, r, p) => q[t + '|' + r + '|' + p] || null, state: (x) => states[x.race] };
}
test('v2: call rows from the table and the file normalize the same', () => {
  const a = LRS._normCall({ card_date: '1203', track: 'FG', race: '1', verdict: 'PLAY', pick_pgm: '1', pick_horse: 'X', odds_at_call: 1, mtp_at_call: 2, reasoning: 'r', decided_at: '2026-12-03T13:00:00-05:00' });
  const b = LRS._normCall({ trk: 'FG', race: '1', decision: 'PLAY', pick: { pgm: '1', horse: 'X' }, odds_dec: 2, mtp_at_decision: 2, reason: 'r', decided_at: '2026-12-03T13:00:00-05:00' });
  assert.deepEqual(a, b);
});
test('v2: severe drifter needs every runner priced; edge = model x live payout - 1', () => {
  const r = { trk: 'T', race: '1', horses: [{ pgm: '1', ml: 1, eng: 40 }, { pgm: '2', ml: 2, eng: 30 }, { pgm: '3', ml: 3, eng: 30 }] };
  const q = { 'T|1|1': { dec: 1.6 }, 'T|1|2': { dec: 12 }, 'T|1|3': { dec: 3 } };
  const m = LRS._metrics(r, { quote: (t, rr, p) => q[t + '|' + rr + '|' + p] || null });
  const h2 = m.hs.find(h => h.pgm === '2'); assert.equal(h2.lab, 'sev'); assert.ok(Math.abs(h2.edge - (0.30 * 12 - 1)) < 1e-9);
  delete q['T|1|3']; const m2 = LRS._metrics(r, { quote: (t, rr, p) => q[t + '|' + rr + '|' + p] || null });
  assert.equal(m2.allLive, false); assert.equal(m2.hs.find(h => h.pgm === '2').lab, null);
});
test('v2: radar is TARGET / WATCHING / COLD / SCANNING from live tote vs fair', () => {
  const sim = mk(), st = { 1: { k: 'up', mtp: 8, sec: 480 }, 2: { k: 'up', mtp: 12, sec: 720 }, 3: { k: 'sched', mtp: 60, sec: 3600 } };
  assert.equal(LRS._radar(sim.races['T|1'], ctx({}, st)).k, 'scan');
  assert.equal(LRS._radar(sim.races['T|1'], ctx({ 'T|1|1': { dec: 4 }, 'T|1|2': { dec: 4 }, 'T|1|3': { dec: 5 } }, st)).k, 'target');   // 40% at 3-1
  assert.equal(LRS._radar(sim.races['T|1'], ctx({ 'T|1|1': { dec: 1.5 }, 'T|1|2': { dec: 2.2 }, 'T|1|3': { dec: 3.5 } }, st)).k, 'cold');
  assert.equal(LRS._radar(sim.races['T|1'], ctx({ 'T|1|1': { dec: 2.7 }, 'T|1|2': { dec: 2.5 }, 'T|1|3': { dec: 3.5 } }, st)).k, 'watch');
});
test('v2: PLAY shows BET stamp, live price check flips when the tote drops below MIN; PASS collapses', () => {
  global.window = { __NOW_MS: T0 };
  const sim = mk(), st = { 1: { k: 'up', mtp: 4, sec: 240 }, 2: { k: 'up', mtp: 12, sec: 720 }, 3: { k: 'off' } };
  const q = { 'T|1|1': { dec: 3.2 }, 'T|1|2': { dec: 4 }, 'T|1|3': { dec: 6 }, 'T|2|1': { dec: 1.8 }, 'T|2|2': { dec: 3 } };
  LRS._ctx(ctx(q, st)); LRS._state.filter = 'all';
  LRS._setCalls([{ trk: 'T', race: '1', decision: 'PLAY', pick: { pgm: '1', horse: 'Alpha' }, odds_dec: 3.4, min_dec: 3.0, reason: 'my read', decided_at: '2026-12-03T12:57:00-05:00', mtp_at_decision: 3 },
                 { trk: 'T', race: '2', decision: 'PASS', reason: 'underlaid', decided_at: '2026-12-03T12:58:00-05:00' }]);
  let h = LRS.render(sim);
  for (const s of ['RIGHT NOW', 'BET', '✅ GREEN LIGHT — 2.2-1 ≥ 2.0-1 MIN', '🔥 ACTIVE PLAYS', '⏱️ ON DECK ≤15', 'ALL RACES', 'DECIDED', 'LAYER 1 · MARKET RADAR', 'l2-card mini pass', 'PASS', 'l2-card mini gone'])
    assert.ok(h.includes(s), s);
  q['T|1|1'] = { dec: 2.6 }; h = LRS.render(sim);
  assert.ok(h.includes('⚠️ PRICE DROPPED BELOW MIN — 1.6-1 &lt; 2.0-1'), 'below min');
  delete global.window;
});
test('v2: no tote yet is never a dead meter (ML preview + scanning), NOLO / ROBOT17 badges and pace map render', () => {
  global.window = { __NOW_MS: T0 };
  const sim = mk(), st = { 1: { k: 'off' }, 2: { k: 'up', mtp: 9, sec: 540 }, 3: { k: 'off' } };
  LRS._ctx(ctx({}, st)); LRS._setCalls([]); LRS._state.filter = 'deck';
  const h = LRS.render(sim);
  for (const s of ['SCANNING', 'ML preview', 'l2-gauge ml', 'NOLO', 'R17 RS482', 'SOFT · NO SPEED', 'pm-dot', 'CALL WINDOW IN']) assert.ok(h.includes(s), s);
  delete global.window;
});
