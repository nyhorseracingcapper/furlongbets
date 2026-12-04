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
test('v3: call rows from the table and the file normalize the same', () => {
  const a = LRS._normCall({ card_date: '1203', track: 'FG', race: '1', verdict: 'PLAY', pick_pgm: '1', pick_horse: 'X', odds_at_call: 1, mtp_at_call: 2, reasoning: 'r', decided_at: '2026-12-03T13:00:00-05:00' });
  const b = LRS._normCall({ trk: 'FG', race: '1', decision: 'PLAY', pick: { pgm: '1', horse: 'X' }, odds_dec: 2, mtp_at_decision: 2, reason: 'r', decided_at: '2026-12-03T13:00:00-05:00' });
  assert.deepEqual(a, b);
});
test('v3: severe drifter needs every runner priced; edge = model x live payout - 1', () => {
  const r = { trk: 'T', race: '1', horses: [{ pgm: '1', ml: 1, eng: 40 }, { pgm: '2', ml: 2, eng: 30 }, { pgm: '3', ml: 3, eng: 30 }] };
  const q = { 'T|1|1': { dec: 1.6 }, 'T|1|2': { dec: 12 }, 'T|1|3': { dec: 3 } };
  const m = LRS._metrics(r, { quote: (t, rr, p) => q[t + '|' + rr + '|' + p] || null });
  const h2 = m.hs.find(h => h.pgm === '2'); assert.equal(h2.lab, 'sev'); assert.ok(Math.abs(h2.edge - (0.30 * 12 - 1)) < 1e-9);
  delete q['T|1|3']; const m2 = LRS._metrics(r, { quote: (t, rr, p) => q[t + '|' + rr + '|' + p] || null });
  assert.equal(m2.allLive, false); assert.equal(m2.hs.find(h => h.pgm === '2').lab, null);
});
test('v3: radar is TARGET / WATCHING / COLD / SCANNING from live tote vs fair', () => {
  const sim = mk(), st = { 1: { k: 'up', mtp: 8, sec: 480 }, 2: { k: 'up', mtp: 12, sec: 720 }, 3: { k: 'sched', mtp: 60, sec: 3600 } };
  assert.equal(LRS._radar(sim.races['T|1'], ctx({}, st)).k, 'scan');
  assert.equal(LRS._radar(sim.races['T|1'], ctx({ 'T|1|1': { dec: 4 }, 'T|1|2': { dec: 4 }, 'T|1|3': { dec: 5 } }, st)).k, 'target');   // 40% at 3-1
  assert.equal(LRS._radar(sim.races['T|1'], ctx({ 'T|1|1': { dec: 1.5 }, 'T|1|2': { dec: 2.2 }, 'T|1|3': { dec: 3.5 } }, st)).k, 'cold');
  assert.equal(LRS._radar(sim.races['T|1'], ctx({ 'T|1|1': { dec: 2.7 }, 'T|1|2': { dec: 2.5 }, 'T|1|3': { dec: 3.5 } }, st)).k, 'watch');
});

const hasAll = (h, xs) => { for (const s of xs) assert.ok(h.includes(s), 'missing: ' + s); };
function setup(q, st, calls) {
  global.window = { __NOW_MS: T0 };
  LRS._ctx(ctx(q, st)); LRS._state.filter = 'all'; LRS._state.deep = false; LRS._state.pick = null; LRS._setCalls(calls || []);
}
const PLAY1 = (min) => ({ trk: 'T', race: '1', decision: 'PLAY', pick: { pgm: '2', horse: 'Bravo' }, odds_dec: 4.5, min_dec: min, reason: 'my read', decided_at: '2026-12-03T12:57:00-05:00', mtp_at_decision: 3 });
const ST = { 1: { k: 'up', mtp: 4, sec: 240 }, 2: { k: 'up', mtp: 12, sec: 720 }, 3: { k: 'up', mtp: 9, sec: 540 } };
test('v3: PLAY at/above MIN = giant plain-English BET with price gauge in the BET ZONE', () => {
  setup({ 'T|1|1': { dec: 2 }, 'T|1|2': { dec: 4.5 }, 'T|1|3': { dec: 6 } }, ST, [PLAY1(3.5)]);
  LRS._state.pick = 'T|1'; const h = LRS.render(mk());
  hasAll(h, ['hz bet', 'BET #2 Bravo', 'TAKE 3.5-1 NOW — GOOD DOWN TO 2.5-1', 'TOO SHORT', 'MIN ODDS 2.5-1', 'BET ZONE', 'gz in', 'BET #2']);
  assert.ok(!/RADAR|EV |L1 |L2 /.test(h.split('class="dv')[0]), 'no jargon on the primary screen');
});
test('v3: PLAY below MIN flips to HOLD — PRICE TOO SHORT', () => {
  setup({ 'T|1|1': { dec: 1.5 }, 'T|1|2': { dec: 2.8 }, 'T|1|3': { dec: 6 } }, ST, [PLAY1(3.5)]);
  LRS._state.pick = 'T|1'; const h = LRS.render(mk());
  hasAll(h, ['hz hold', 'HOLD — PRICE TOO SHORT', '#2 Bravo is 1.8-1 right now. Wait for 2.5-1+ or skip.', 'gz out', 'HOLD #2']);
});
test('v3: PASS is a crimson PASS — NO BET with one line why', () => {
  setup({ 'T|2|1': { dec: 1.8 }, 'T|2|2': { dec: 3 } }, ST, [{ trk: 'T', race: '2', decision: 'PASS', reason: 'Favorite is underlaid and the pace is wrong for the closers.', decided_at: '2026-12-03T12:58:00-05:00' }]);
  LRS._state.pick = 'T|2'; const h = LRS.render(mk());
  hasAll(h, ['hz pass', 'PASS — NO BET', 'Favorite is underlaid', 'OVERBET']);
});
test('v3: no call yet: WATCHING (value), SKIPPING (too short), WAIT (no odds) — separate from Gamblar\'s call', () => {
  setup({ 'T|1|1': { dec: 4 }, 'T|1|2': { dec: 4 }, 'T|1|3': { dec: 5 } }, ST, []);
  LRS._state.pick = 'T|1'; let h = LRS.render(mk());
  hasAll(h, ['hz value', 'NOT A BET YET — WATCHING #1', 'real value', 'GAMBLAR', 'VALUE #1']);
  setup({ 'T|1|1': { dec: 1.5 }, 'T|1|2': { dec: 2.2 }, 'T|1|3': { dec: 3.5 } }, ST, []);
  LRS._state.pick = 'T|1'; h = LRS.render(mk());
  hasAll(h, ['hz cold', 'SKIPPING — TOO SHORT RIGHT NOW', 'Nobody is offering value right now.', 'NO VALUE']);
  setup({}, ST, []); LRS._state.pick = 'T|3'; h = LRS.render(mk());
  hasAll(h, ['NOT A BET YET — ODDS NOT POSTED', 'WAIT']);
  assert.ok(!h.includes('gz-now'), 'no dead gauge without live odds');
});
test('v3: deep visuals are tucked away; Value Matrix and Pace Flow SVGs render on demand', () => {
  setup({ 'T|1|1': { dec: 2 }, 'T|1|2': { dec: 4.5 }, 'T|1|3': { dec: 6 } }, ST, [PLAY1(3.5)]);
  LRS._state.pick = 'T|1'; let h = LRS.render(mk());
  assert.ok(!h.includes('<svg class="vm"'));
  LRS._state.deep = true; LRS._state.tab = 'value'; h = LRS.render(mk());
  hasAll(h, ['<svg class="vm"', 'GOOD PRICE / OVERLAY', 'OVERBET / TOO SHORT', 'data-hp="2"']);
  LRS._state.tab = 'pace'; h = LRS.render(mk());
  assert.ok(h.includes('<svg class="pf"') || h.includes('class="pf-none"') || h.includes('EARLY SPEED'));
});
test('v3: race switching — the stage follows the picked race; active BET is the auto default', () => {
  setup({ 'T|1|1': { dec: 2 }, 'T|1|2': { dec: 4.5 }, 'T|1|3': { dec: 6 } }, ST, [PLAY1(3.5)]);
  let h = LRS.render(mk()); assert.ok(h.includes('BET #2 Bravo'), 'auto stage = active play');
  LRS._select('T|3'); h = LRS.render(mk());
  assert.ok(!h.includes('hz bet'), 'stage moved off the BET race'); assert.ok(/class="tl[^"]* on"[^>]*data-sel="T\|3"|data-sel="T\|3"[^>]*class="tl[^"]* on/.test(h) || h.includes('T|3'));
});

test('swing (TEST): window from max(5/2, 1.15/p-1) to under 5-1; NOT YET outside; labelled TEST; none without setups', () => {
  const set = { 'T|1': { pgm: '2', name: 'Bravo', p: 0.30, rank: 2, lo: 2.833, hi: 5, ot: 'B', lone: true, love: false } };
  const it = (odds, off) => ({ k: 'T|1', st: { off: !!off }, m: { hs: [{ pgm: '2', name: 'Bravo', odds: odds }] } });
  assert.equal(LRS._swingOf(it(3.5), set).k, 'go');
  assert.equal(LRS._swingOf(it(2.5), set).k, 'short');
  assert.equal(LRS._swingOf(it(5.0), set).k, 'long');
  assert.equal(LRS._swingOf(it(null), set).k, 'wait');
  assert.equal(LRS._swingOf(it(4, true), set).k, 'offin');
  const html = LRS._swingCard(it(3.5), set);
  assert.ok(html.includes('SWING (TEST)') && html.includes('not a bet') && html.includes('✓ SWING') && html.includes('SETUP: #2 Bravo, needs 2.8-1 to 4.9-1'));
  assert.equal(LRS._swingOf({ k: 'T|9', st: {}, m: { hs: [] } }, set), null);
  assert.equal(LRS._swingCard({ k: 'T|9', st: {}, m: { hs: [] } }, {}), '');
});
test('swing (TEST): render() reads sim.swing and adds the tile badge without touching verdicts', () => {
  const sim = mk(); sim.swing = { 'T|1': { pgm: '2', name: 'Bravo', p: 0.35, rank: 2, lo: 2.5, hi: 5, ot: 'A', lone: true, love: true } };
  const st = { 1: { k: 'up', mtp: 8, sec: 480 }, 2: { k: 'up', mtp: 12, sec: 720 }, 3: { k: 'sched', mtp: 60, sec: 3600 } };
  LRS._ctx(ctx({ 'T|1|1': { dec: 2 }, 'T|1|2': { dec: 4.5 }, 'T|1|3': { dec: 6 } }, st));
  LRS._state.pick = 'T|1'; LRS._state.filter = 'all'; LRS._setCalls([]);
  const html = LRS.render(sim); assert.ok(html.includes('SWING (TEST) ✓')); assert.ok(html.includes('SETUP: #2 Bravo') && html.includes('✓ SWING — paying 3.5-1'));
  const plain = mk(); const h2 = LRS.render(plain); assert.ok(!h2.includes('SWING (TEST)'));
});
test('swing v3c: every clicked race shows a Swing section; no-setup races say why (closest candidate + failed rules)', () => {
  const sim = mk(); sim.swing = { 'T|1': { pgm: '2', name: 'Bravo', p: 0.35, rank: 2, lo: 2.5, hi: 5, ot: 'A', lone: true, love: true } };
  sim.swing_near = { 'T|2': { pgm: '1', name: 'Delta', p: 0.21, rank: 1, ot: 'D', vc: 'VC-fades', fails: ['under 25% (21%)', 'On Target D', 'no VC-loves / lone speed (VC-fades)'] } };
  const st = { 1: { k: 'up', mtp: 8, sec: 480 }, 2: { k: 'up', mtp: 12, sec: 720 }, 3: { k: 'sched', mtp: 60, sec: 3600 } };
  LRS._ctx(ctx({ 'T|1|2': { dec: 3 } }, st)); LRS._state.filter = 'all'; LRS._setCalls([]);
  LRS._state.pick = 'T|2'; let h = LRS.render(sim);
  assert.ok(h.includes('No swing setup in this race') && h.includes('Closest: #1 Delta') && h.includes('On Target D') && h.includes('VC-fades') && h.includes('not a bet'));
  LRS._state.pick = 'T|3'; h = LRS.render(sim); assert.ok(h.includes('No swing setup in this race'), 'race with no near entry still shows the section');
  LRS._state.pick = 'T|1'; h = LRS.render(sim); assert.ok(h.includes('NOT YET — paying 2.0-1, too short (needs 2.5-1 or longer)'));
});
test('swing v3c: SWX states, CLOSED, scratched and badges', () => {
  const SWX = require('../js/swing-panel.js'), s = { pgm: '4', name: 'X', p: 0.3, rank: 1, lo: 2.8, hi: 5, ot: 'B', lone: true };
  assert.equal(SWX.state(s, { odds: 6 }), 'long'); assert.equal(SWX.state(s, { odds: 3, off: true }), 'offin'); assert.equal(SWX.state(s, { odds: 2, off: true }), 'offout'); assert.equal(SWX.state(s, { scr: true }), 'gone');
  assert.ok(SWX.panel('A|1', { 'A|1': s }, {}, { odds: 6 }).includes('past the 5-1 limit'));
  assert.ok(SWX.panel('A|1', { 'A|1': s }, {}, { odds: 3, off: true }).includes('CLOSED — went off at 3.0-1, inside the window'));
  assert.ok(SWX.badge('A|1', { 'A|1': s }, { odds: 3 }, false).includes('SW ✓')); assert.equal(SWX.badge('B|1', { 'A|1': s }, {}, false), '');
  assert.ok(SWX.panel('A|1', { 'A|1': s }, {}, { odds: 3 }).includes('TEST STAKE: 1 UNIT ($2) · no size-up'));
});
