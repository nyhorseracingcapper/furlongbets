/* Live RaceSim (12/03/2026, James t1037u/t1038u). Additive, display only: no effect on CoPilot picks, probabilities or verdicts.
   Layer 1 = automatic formula strip (setup, pace, track tier, live MTP, top-4 tote, ML->tote drift, NOLO / ROBOT17).
   Layer 2 = Gamblar's own PLAY / PASS call, read from gamblar_live_calls (Supabase table once enabled, else /gamblar_live_calls.json).
   Data: DATA.racesim (inside the encrypted card). Live quotes/status come from the page's existing feeds via ctx. */
(function (root) {
  'use strict';
  var F = { filter: 'all' }, CALLS = {}, CTX = null, HOST = null, SIM = null, polling = false, callsSource = 'json', callsOkAt = 0, callsErr = null;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmtO(x) { return x == null || !isFinite(x) ? '-' : (x < 10 ? x.toFixed(1) : String(Math.round(x))) + '-1'; }
  function etClock(iso) { var d = new Date(iso); if (isNaN(d)) return ''; return d.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }) + ' ET'; }
  function normCall(x) {   // accepts table rows (card_date/track/verdict/...) and file rows
    var trk = x.track || x.trk, race = String(x.race);
    return { key: trk + '|' + race, verdict: (x.verdict || x.decision || '').toUpperCase(), pgm: x.pick_pgm || (x.pick && x.pick.pgm) || null,
      horse: x.pick_horse || (x.pick && x.pick.horse) || null, odds: x.odds_at_call != null ? +x.odds_at_call : (x.odds_dec ? x.odds_dec - 1 : null),
      min: x.min_odds != null ? +x.min_odds : (x.min_dec ? x.min_dec - 1 : null), mtp: x.mtp_at_call != null ? x.mtp_at_call : x.mtp_at_decision,
      at: x.decided_at, why: x.reasoning || x.reason || '', demo: !!x.demo };
  }
  function setCalls(rows) { CALLS = {}; (rows || []).forEach(function (x) { var c = normCall(x); if (c.verdict === 'PLAY' || c.verdict === 'PASS') CALLS[c.key] = c; }); }
  function pollCalls() {
    if (!CTX || (typeof document !== 'undefined' && document.hidden)) return;
    fetch('gamblar_live_calls.json?_=' + Date.now(), { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('calls file ' + r.status); return r.json(); }).then(function (j) {
      callsSource = (j && j.source === 'supabase') ? 'supabase' : 'json';
      if (callsSource === 'supabase' && CTX.supa && CTX.supa.url) {
        return fetch(CTX.supa.url + '/rest/v1/gamblar_live_calls?card_date=eq.' + encodeURIComponent(CTX.mmdd) + '&select=*', { headers: CTX.supa.headers })
          .then(function (r) { if (!r.ok) throw new Error('calls table ' + r.status); return r.json(); }).then(function (rows) { setCalls(rows); });
      }
      setCalls((j && j.date === CTX.mmdd) ? j.calls : []);
    }).then(function () { callsOkAt = Date.now(); callsErr = null; repaint(); }).catch(function (e) { callsErr = String(e && e.message || e); });
  }
  function metrics(r) {
    var hs = [], allLive = true, anyLive = false;
    (r.horses || []).forEach(function (h0) {
      var h = { pgm: h0.pgm, name: h0.name, ml: h0.ml, eng: h0.eng, nolo: h0.nolo, robot: h0.robot || [] };
      var q = CTX.quote(r.trk, r.race, h.pgm), dec = q && q.dec != null ? +q.dec : null;
      if (dec === 0) return; h.dec = dec > 0 ? dec : null; if (h.dec) anyLive = true; else allLive = false; hs.push(h);
    });
    var sm = 0, sl = 0; hs.forEach(function (h) { h.pm = 1 / (h.ml + 1); sm += h.pm; if (h.dec) sl += 1 / h.dec; });
    hs.forEach(function (h) { h.pm /= sm; h.lab = null;
      if (allLive && h.dec) { var mv = Math.log(((1 / h.dec) / sl) / h.pm); h.lab = mv < -0.7 ? 'sev' : mv < -0.25 ? 'drift' : mv < 0.25 ? null : mv < 0.7 ? 'steam' : 'bsteam'; } });
    return { hs: hs, allLive: allLive && hs.length > 0, anyLive: anyLive };
  }
  function stateOf(r) {
    var race = (CTX.races || []).filter(function (x) { return String(x.trk) === String(r.trk) && String(x.race) === String(r.race); })[0];
    var st = race ? CTX.state(race) : null, k = st ? st.k : '';
    var off = /off|final|cancel/.test(k || ''), mtp = null;
    if (st && typeof st.mtp === 'number') mtp = st.mtp; else if (st && typeof st.sec === 'number' && !st.far) mtp = Math.round(st.sec / 60);
    return { off: off, mtp: off ? null : mtp, far: !!(st && st.far), label: st ? st.label : '' };
  }
  function pill(h) {
    if (h.lab === 'sev') return '<span class="lrs-p sev" title="Drifted hard off the morning line. Holdout: won 0.76x what the tote implied, -42% ROI. Exclude underneath.">SEVERE DRIFTER ⚠️</span>';
    if (h.lab === 'drift') return '<span class="lrs-p drift">DRIFT</span>';
    if (h.lab === 'bsteam') return '<span class="lrs-p bsteam">BIG STEAM</span>';
    if (h.lab === 'steam') return '<span class="lrs-p steam">STEAM</span>';
    return '';
  }
  function badges(h) { var s = ''; if (h.nolo) s += '<span class="lrs-p nolo" title="Black Magic +Factor NOLO">NOLO</span>'; (h.robot || []).forEach(function (id) { s += '<span class="lrs-p robot" title="Approved ROBOT17 angle">ROBOT17 ' + esc(id) + '</span>'; }); return s; }
  var SETUP = { CHALK: 'chalk', VULNERABLE_FAV: 'vuln', WIDE_OPEN: 'wide', STANDARD: 'std' };
  function layer1(r, s, m) {
    var t = '<span class="lrs-tag ' + (SETUP[r.setup] || 'std') + '">' + esc(r.setup || 'STANDARD') + '</span><span class="lrs-tag lp">' + esc((r.pace || '').replace(/_/g, ' ')) + '</span>'
      + '<span class="lrs-tag ' + (r.tier === 'MAJOR' ? 'major' : 'minor') + '">' + (r.tier === 'MAJOR' ? 'MAJOR TRACK' : 'MINOR TRACK') + '</span>';
    if (s.off) t += '<span class="lrs-mtp off">OFF</span>';
    else if (s.mtp == null) t += '<span class="lrs-mtp">' + (s.far ? 'OPEN 99+ MTP' : 'Post ' + esc(r.post || '?')) + '</span>';
    else t += '<span class="lrs-mtp' + (s.mtp <= 3 ? ' now' : s.mtp <= 15 ? ' soon' : '') + '">MTP ' + s.mtp + '</span>';
    t += '<span class="lrs-meta">Post ' + esc(r.post || '') + ' ET</span>';
    var top = m.hs.slice().sort(function (a, b) { var ad = a.dec || 1e9, bd = b.dec || 1e9; return ad !== bd ? ad - bd : a.ml - b.ml; }).slice(0, 4);
    var chips = top.map(function (h) {
      return '<span class="lrs-h"><b>#' + esc(h.pgm) + '</b><span class="lrs-nm">' + esc(h.name) + '</span><span class="lrs-o">' + (h.dec ? fmtO(h.dec - 1) : 'ML ' + fmtO(h.ml)) + '</span>'
        + (h.dec ? '<span class="lrs-ml">ML ' + fmtO(h.ml) + '</span>' : '') + '<span class="lrs-en" title="Race-Level Engine win%">eng ' + Math.round(h.eng) + '%</span>' + pill(h) + badges(h) + '</span>';
    }).join('');
    var fl = '';
    m.hs.forEach(function (h) { if (h.lab === 'sev') fl += '<span class="lrs-flag sev">⚠️ <b>SEVERE DRIFTER</b> #' + esc(h.pgm) + ' ' + esc(h.name) + ' · ML ' + fmtO(h.ml) + ' → ' + fmtO(h.dec - 1) + ' · <i>exclude underneath</i></span>'; });
    m.hs.forEach(function (h) { if ((h.nolo || h.robot.length) && top.indexOf(h) < 0) fl += '<span class="lrs-flag ok">#' + esc(h.pgm) + ' ' + esc(h.name) + ' ' + badges(h) + '</span>'; });
    var src = m.anyLive ? (m.allLive ? 'Live tote' : 'Partial tote · drift needs every runner priced') : 'No live tote yet · morning line shown';
    return '<div class="lrs-l1"><div class="lrs-lay">Layer 1 · Live market &amp; setup <i>automatic formula, no judgment</i></div><div class="lrs-tags">' + t + '</div><div class="lrs-hs">' + chips + '</div>'
      + (fl ? '<div class="lrs-flags">' + fl + '</div>' : '') + '<div class="lrs-src">' + src + ' · drift = ML→tote probability move; severe &lt; −0.7 (holdout −42% ROI)</div></div>';
  }
  function layer2(r, s) {
    var c = CALLS[r.trk + '|' + r.race], head = '<div class="lrs-lay">Layer 2 · Gamblar\'s call <i>my own read of the live dossier, not a formula</i></div>';
    var meta = function (c) { return '<span class="lrs-meta">called ' + esc(etClock(c.at)) + (c.mtp != null ? ' · at ' + esc(c.mtp) + ' MTP' : '') + '</span>' + (c.demo ? '<span class="lrs-demo">EXAMPLE</span>' : ''); };
    if (c && c.verdict === 'PLAY') return '<div class="lrs-l2 play">' + head + '<div class="lrs-call"><span class="lrs-badge">GAMBLAR CALL: PLAY</span>' + meta(c) + '</div>'
      + '<div class="lrs-pick">#' + esc(c.pgm) + ' ' + esc(c.horse || '') + ' <span class="lrs-o">@ ' + fmtO(c.odds) + '</span> <span class="lrs-meta">at the call' + (c.min != null ? ' · play at ' + fmtO(c.min) + ' or better' : '') + '</span></div>'
      + '<div class="lrs-why">' + esc(c.why) + '</div></div>';
    if (c && c.verdict === 'PASS') return '<div class="lrs-l2 pass">' + head + '<div class="lrs-call"><span class="lrs-badge">GAMBLAR CALL: PASS</span>' + meta(c) + '</div><div class="lrs-why">' + esc(c.why) + '</div></div>';
    if (s.off) return '<div class="lrs-l2 off">' + head + '<div class="lrs-call"><span class="lrs-badge">NO CALL — RACE WENT OFF</span></div><div class="lrs-sub">No call was posted before the race went off. Not a play.</div></div>';
    var sub = s.mtp == null ? 'Gamblar reads the live dossier at 2–3 MTP and posts PLAY or PASS here.' : (s.mtp <= 3 ? 'In the 2–3 MTP window now: call coming.' : 'Gamblar reads the live dossier at 2–3 MTP and posts here · window opens in about ' + Math.max(1, s.mtp - 3) + ' min.');
    return '<div class="lrs-l2 wait">' + head + '<div class="lrs-call"><span class="lrs-badge">WAITING FOR 2–3 MTP</span></div><div class="lrs-sub">' + sub + '</div></div>';
  }
  function pass(f, i) { return f === 'all' || (f === 'soon' ? (!i.off && i.mtp != null && i.mtp <= 20) : f === 'play' ? i.play : f === 'vuln' ? i.vuln : f === 'live' ? i.live : true); }
  function render(sim) {
    if (!sim || !sim.races) return '<div class="lrs-empty">Live RaceSim data is not in this card.</div>';
    var cnt = { all: 0, soon: 0, play: 0, vuln: 0, live: 0 }, cards = [], next = [];
    var keys = Object.keys(sim.races);
    keys.forEach(function (k) {
      var r = sim.races[k], s = stateOf(r), m = metrics(r), c = CALLS[k];
      var i = { off: s.off, mtp: s.mtp, play: !!(c && c.verdict === 'PLAY'), vuln: r.setup === 'VULNERABLE_FAV', live: m.anyLive };
      cnt.all++; if (i.play) cnt.play++; if (i.vuln) cnt.vuln++; if (i.live) cnt.live++; if (pass('soon', i)) cnt.soon++;
      if (!s.off && s.mtp != null) next.push({ r: r, mtp: s.mtp, c: c });
      if (!pass(F.filter, i)) return;
      cards.push({mtp: s.mtp == null ? 1e9 : s.mtp, h: '<div class="lrs-card" data-trk="' + esc(r.trk) + '" data-race="' + esc(r.race) + '"><div class="lrs-hd"><button type="button" class="lrs-open" data-open="1" data-trk="' + esc(r.trk) + '" data-race="' + esc(r.race) + '">' + esc(r.trk) + ' R' + esc(r.race) + '</button>'
        + '<span class="lrs-cond">' + esc([r.surface, r.dist, r.rtype].filter(Boolean).join(' · ')) + '</span>'
        + (r.cp_pick ? '<span class="lrs-cp">CoPilot #' + esc(r.cp_pick) + (r.cp_verdict ? ' · ' + esc(r.cp_verdict) : '') + '</span>' : '') + '</div>' + layer1(r, s, m) + layer2(r, s) + '</div>'});
    });
    next.sort(function (a, b) { return a.mtp - b.mtp; });
    if (F.filter === 'soon') cards.sort(function (a, b) { return a.mtp - b.mtp; });
    cards = cards.map(function (c) { return c.h; });
    var btn = function (f, label, cls) { return '<button type="button" class="lrs-fb' + (cls ? ' ' + cls : '') + (F.filter === f ? ' on' : '') + '" data-lrsf="' + f + '">' + label + ' <span class="ct">' + cnt[f] + '</span></button>'; };
    var bar = '<div class="lrs-bar">' + btn('all', 'All Races') + btn('soon', '⏱ Going to Post Soon') + btn('play', '✅ Gamblar PLAYs', 'play') + btn('vuln', 'VULNERABLE_FAV') + btn('live', 'Has Live Odds') + '</div>';
    var nx = next.length ? '<div class="lrs-next"><span>Next to post:</span>' + next.slice(0, 4).map(function (n) {
      return '<button type="button" class="lrs-nx" data-goto="1" data-trk="' + esc(n.r.trk) + '" data-race="' + esc(n.r.race) + '">' + esc(n.r.trk) + ' R' + esc(n.r.race) + ' <span class="lrs-m">' + (n.mtp <= 0 ? 'now' : n.mtp + ' min') + '</span>' + (n.c ? (n.c.verdict === 'PLAY' ? ' ✅ PLAY' : ' · PASS') : '') + '</button>'; }).join('') + '</div>' : '';
    var calls = callsOkAt ? 'Gamblar calls checked ' + Math.max(0, Math.round((Date.now() - callsOkAt) / 1000)) + 's ago · ' + Object.keys(CALLS).length + ' posted' : (callsErr ? 'Gamblar calls: not reachable yet' : 'Gamblar calls: loading…');
    return '<div class="lrs-wrap"><div class="lrs-title"><b>⚡ Live RaceSim</b><span>Layer 1 is automatic. Layer 2 is Gamblar\'s own call at 2–3 MTP.</span></div>' + bar + nx
      + '<div class="lrs-status">' + esc(calls) + '</div>' + (cards.join('') || '<div class="lrs-empty">No races match this filter right now.</div>') + '</div>';
  }
  function repaint() { if (HOST && SIM !== undefined && CTX && !HOST.hidden) HOST.innerHTML = render(SIM); }
  function paint(host, sim, ctx) {
    HOST = host; SIM = sim; CTX = ctx;
    if (!host.dataset.lrsBound) {
      host.dataset.lrsBound = '1';
      host.addEventListener('click', function (ev) {
        var f = ev.target.closest && ev.target.closest('[data-lrsf]'); if (f) { F.filter = f.getAttribute('data-lrsf'); repaint(); return; }
        var g = ev.target.closest && ev.target.closest('[data-goto]');
        if (g) { if (F.filter !== 'all') { F.filter = 'all'; repaint(); } var el = host.querySelector('.lrs-card[data-trk="' + g.getAttribute('data-trk') + '"][data-race="' + g.getAttribute('data-race') + '"]'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
        var o = ev.target.closest && ev.target.closest('[data-open]'); if (o && ctx.open) ctx.open(o.getAttribute('data-trk'), o.getAttribute('data-race'));
      });
    }
    if (!polling) { polling = true; pollCalls(); setInterval(pollCalls, 15000); }
    repaint();
  }
  var api = { paint: paint, render: render, _setCalls: setCalls, _normCall: normCall, _metrics: function (r, ctx) { CTX = ctx; return metrics(r); } };
  root.LRS = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
