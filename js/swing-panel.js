/* SWING (TEST) panel (12/04/2026 v3c, James t1080u "they don't show when I click the race").
   One renderer for every place a race is opened: furlongbets Card view + Live RaceSim, the desktop sheet and the mobile sheet.
   Display only. Swing is an INPUT for Gamblar's call, never a bet and never sized up. Pure functions, no DOM, no network. */
(function (root) {
  'use strict';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmtO(x) { return x == null || !isFinite(x) ? '–' : (x < 10 ? (Math.round(x * 10) / 10).toFixed(1) : String(Math.round(x))) + '-1'; }
  function pct(p) { return p == null || !isFinite(p) ? '–' : (p >= 0.245 && p < 0.25 ? (p * 100).toFixed(1) : Math.round(p * 100)) + '%'; }
  var NOTE = 'SWING (TEST) — input for Gamblar\'s call, not a bet.';
  var RULE = 'Rule: CoPilot top-2 at 25%+, On Target not D/F, ValueCapper loves or lone speed, and a price window under 5-1.';
  /* live = { odds: odds-to-1 (win_dec - 1) or null, off: bool, scr: bool } */
  function state(s, live) {
    if (!s) return null;
    live = live || {};
    if (live.scr) return 'gone';
    var o = live.odds, inw = o != null && o >= s.lo - 1e-9 && o < (s.hi || 5);
    if (live.off) return o == null ? 'offna' : (inw ? 'offin' : 'offout');
    if (o == null) return 'wait';
    return inw ? 'go' : (o < s.lo ? 'short' : 'long');
  }
  function why(s) {
    return ['CoPilot #' + s.rank + ' at ' + pct(s.p)].concat(s.lone ? ['lone speed'] : [], s.love ? ['ValueCapper loves'] : [],
      [s.ot && s.ot !== '--' ? 'On Target ' + s.ot : 'no On Target grade']).join(' · ');
  }
  function panel(key, swing, near, live) {
    var s = swing && swing[key];
    if (!s) {
      var n = near && near[key], body;
      if (n && n.pgm != null) body = 'Closest: #' + esc(n.pgm) + ' ' + esc(n.name || '') + ' (CoPilot #' + esc(n.rank) + ', ' + pct(n.p) + ') — missed on: <b>' + esc((n.fails || []).join(' · ') || 'rule') + '</b>';
      else body = (n && n.why) ? esc(n.why) : 'No horse fits the swing profile.';
      return '<div class="swx none" data-swk="' + esc(key) + '"><div class="swx-row"><span class="swx-tag">SWING (TEST)</span><b class="swx-big">No swing setup in this race</b></div>'
        + '<div class="swx-sub">' + body + '</div><div class="swx-why">' + esc(RULE) + ' ' + esc(NOTE) + '</div></div>';
    }
    var k = state(s, live), o = live && live.odds, win = fmtO(s.lo) + ' to 4.9-1', st, cls;
    if (k === 'go') { st = '✓ SWING — paying ' + fmtO(o) + ', inside the window'; cls = 'go'; }
    else if (k === 'short') { st = 'NOT YET — paying ' + fmtO(o) + ', too short (needs ' + fmtO(s.lo) + ' or longer)'; cls = 'ny'; }
    else if (k === 'long') { st = 'NOT YET — paying ' + fmtO(o) + ', past the 5-1 limit'; cls = 'ny'; }
    else if (k === 'offin') { st = 'CLOSED — went off at ' + fmtO(o) + ', inside the window'; cls = 'closed'; }
    else if (k === 'offout') { st = 'CLOSED — went off at ' + fmtO(o) + ', outside the window (no swing)'; cls = 'closed'; }
    else if (k === 'offna') { st = 'CLOSED — no final price recorded'; cls = 'closed'; }
    else if (k === 'gone') { st = 'NO SWING — #' + s.pgm + ' scratched'; cls = 'closed'; }
    else { st = (live && live.nolive) ? 'Live state needs the live odds feed (open online)' : 'WAITING — odds not posted yet'; cls = 'setup'; }
    return '<div class="swx ' + cls + '" data-swk="' + esc(key) + '"><div class="swx-row"><span class="swx-tag">SWING (TEST)</span><b class="swx-set">SETUP: #' + esc(s.pgm) + ' ' + esc(s.name || '') + ', needs ' + win + '</b></div>'
      + '<div class="swx-row"><b class="swx-big">' + esc(st) + '</b>' + (k === 'go' ? '<span class="swx-stake">TEST STAKE: 1 UNIT ($2) · no size-up</span>' : '') + '</div>'
      + '<div class="swx-why">' + esc(why(s)) + '. ' + esc(NOTE) + '</div></div>';
  }
  /* compact list badge: setup races only */
  function badge(key, swing, live, long) {
    var s = swing && swing[key]; if (!s) return '';
    var k = state(s, live), L = long ? 'SWING (TEST)' : 'SW';
    var t = k === 'go' ? L + ' ✓' : (k === 'short' || k === 'long') ? L + ': NOT YET' : k === 'wait' ? L + ' SETUP' : (k === 'offin' ? L + ' CLOSED ✓' : k === 'gone' ? L + ' SCR' : L + ' CLOSED');
    return '<span class="swx-b ' + (k === 'go' ? 'go' : (k === 'short' || k === 'long') ? 'ny' : k === 'wait' ? 'setup' : 'closed') + '" data-swb="' + esc(key) + '" title="Swing (TEST): input for Gamblar\'s call, not a bet">' + esc(t) + '</span>';
  }
  var api = { state: state, panel: panel, badge: badge, fmtO: fmtO, NOTE: NOTE, RULE: RULE, version: 'swing-panel-3c' };
  root.SWX = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
