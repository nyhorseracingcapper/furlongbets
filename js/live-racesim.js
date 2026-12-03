/* ⚡ Live RaceSim v2 (12/03/2026, James t1040u–t1042u: "smack you in the face whether to bet or not").
   Additive, display only: never changes CoPilot picks, probabilities or verdicts.
   Two layers, kept visibly separate:
     LAYER 1  MARKET RADAR  = automatic formula (live tote vs CoPilot/Engine fair odds, ML->tote drift, pace map, NOLO / ROBOT17).
     LAYER 2  GAMBLAR'S CALL = Gamblar's own PLAY / PASS judgment at 2-3 MTP, read live from gamblar_live_calls (json file or Supabase table).
   The only BET signal on this view is a Gamblar PLAY. The radar says where to look, never what to bet.
   Host-agnostic: LRS.paint(host, sim, ctx) with ctx = { races, mmdd, supa, quote(t,r,p), state(race), open(t,r), callsUrl }. */
(function (root) {
  'use strict';
  var VERSION = 'v2';
  var S = { filter: null, open: {}, sound: false, seen: null, flash: {}, prevOdds: {}, dl: {}, alertAt: 0, alertKey: null, newPlay: {} };
  var CALLS = {}, CTX = null, HOST = null, SIM = null, polling = false, ticking = false, callsSource = 'json', callsOkAt = 0, callsErr = null, lastPaint = 0;
  try { S.sound = root.localStorage && localStorage.getItem('lrs2_sound') === '1'; } catch (e) { }
  function now() { return (typeof window !== 'undefined' && window.__NOW_MS != null) ? window.__NOW_MS : Date.now(); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmtO(x) { return x == null || !isFinite(x) ? '–' : (x < 10 ? (Math.round(x * 10) / 10).toFixed(1) : String(Math.round(x))) + '-1'; }
  function pct(p) { return p == null || !isFinite(p) ? '–' : Math.round(p * 100) + '%'; }
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function etClock(iso) { var d = new Date(iso); if (isNaN(d)) return ''; return d.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }) + ' ET'; }
  function mmss(sec) { if (sec == null || !isFinite(sec)) return '–'; if (sec <= 0) return '0:00'; sec = Math.round(sec); var m = Math.floor(sec / 60), s = sec % 60; return m >= 60 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm' : m + ':' + (s < 10 ? '0' : '') + s; }

  /* ---------- Layer 2: Gamblar's calls ---------- */
  function normCall(x) {   // accepts table rows (card_date/track/verdict/...) and file rows
    var trk = x.track || x.trk, race = String(x.race);
    return { key: trk + '|' + race, verdict: (x.verdict || x.decision || '').toUpperCase(), pgm: x.pick_pgm || (x.pick && x.pick.pgm) || null,
      horse: x.pick_horse || (x.pick && x.pick.horse) || null, odds: x.odds_at_call != null ? +x.odds_at_call : (x.odds_dec ? x.odds_dec - 1 : null),
      min: x.min_odds != null ? +x.min_odds : (x.min_dec ? x.min_dec - 1 : null), mtp: x.mtp_at_call != null ? x.mtp_at_call : x.mtp_at_decision,
      at: x.decided_at, why: x.reasoning || x.reason || '', demo: !!x.demo };
  }
  function setCalls(rows) {
    var next = {};
    (rows || []).forEach(function (x) { var c = normCall(x); if (c.verdict === 'PLAY' || c.verdict === 'PASS') next[c.key] = c; });
    if (S.seen) Object.keys(next).forEach(function (k) { if (next[k].verdict === 'PLAY' && S.seen[k] !== 'PLAY') { S.newPlay[k] = now(); alertPlay(k, next[k]); } });
    S.seen = {}; Object.keys(next).forEach(function (k) { S.seen[k] = next[k].verdict; });
    CALLS = next;
  }
  function callsUrl() { return (CTX && CTX.callsUrl) || 'gamblar_live_calls.json'; }
  function pollCalls() {
    if (!CTX || (typeof document !== 'undefined' && document.hidden)) return;
    fetch(callsUrl() + (callsUrl().indexOf('?') < 0 ? '?' : '&') + '_=' + Date.now(), { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('calls file ' + r.status); return r.json(); }).then(function (j) {
      callsSource = (j && j.source === 'supabase') ? 'supabase' : 'json';
      if (callsSource === 'supabase' && CTX.supa && CTX.supa.url) {
        return fetch(CTX.supa.url + '/rest/v1/gamblar_live_calls?card_date=eq.' + encodeURIComponent(CTX.mmdd) + '&select=*', { headers: CTX.supa.headers })
          .then(function (r) { if (!r.ok) throw new Error('calls table ' + r.status); return r.json(); }).then(function (rows) { setCalls(rows); });
      }
      setCalls((j && j.date === CTX.mmdd) ? j.calls : []);
    }).then(function () { callsOkAt = now(); callsErr = null; repaint(); }).catch(function (e) { callsErr = String(e && e.message || e); repaint(); });
  }
  function schedulePoll() { pollCalls(); setTimeout(schedulePoll, callsSource === 'supabase' ? 5000 : 10000); }

  /* ---------- alert ping (optional) ---------- */
  var AC = null;
  function ping() {
    try {
      AC = AC || new (root.AudioContext || root.webkitAudioContext)();
      [0, 0.16].forEach(function (t, i) {
        var o = AC.createOscillator(), g = AC.createGain(); o.type = 'sine'; o.frequency.value = i ? 1318.5 : 987.8;
        g.gain.setValueAtTime(0.0001, AC.currentTime + t); g.gain.exponentialRampToValueAtTime(0.22, AC.currentTime + t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, AC.currentTime + t + 0.28);
        o.connect(g); g.connect(AC.destination); o.start(AC.currentTime + t); o.stop(AC.currentTime + t + 0.3);
      });
    } catch (e) { }
  }
  function alertPlay(k, c) {
    S.alertAt = now(); S.alertKey = k;
    if (S.sound) ping();
    try { if (typeof document !== 'undefined') { var t0 = document.title.replace(/^🟢 BET [^·]*· /, ''); document.title = '🟢 BET ' + k.replace('|', ' R') + ' · ' + t0; setTimeout(function () { document.title = document.title.replace(/^🟢 BET [^·]*· /, ''); }, 60000); } } catch (e) { }
  }

  /* ---------- Layer 1: market math (formula) ---------- */
  function cardRace(r) {
    if (!CTX || !CTX.races) return null;
    if (!CTX._rmap || CTX._rmapSrc !== CTX.races) { CTX._rmap = {}; CTX._rmapSrc = CTX.races; CTX.races.forEach(function (x) { CTX._rmap[String(x.trk) + '|' + String(x.race)] = x; }); }
    return CTX._rmap[String(r.trk) + '|' + String(r.race)] || null;
  }
  function metrics(r) {
    var cr = cardRace(r), ch = {}, hs = [], allLive = true, anyLive = false, newest = 0;
    ((cr && cr.horses) || []).forEach(function (h) { ch[String(h.pgm)] = h; });
    (r.horses || []).forEach(function (h0) {
      var c = ch[String(h0.pgm)] || {};
      if (c.scr) return;
      var h = { pgm: String(h0.pgm), name: h0.name || c.horse, ml: +h0.ml, eng: h0.eng != null ? h0.eng / 100 : null, nolo: !!h0.nolo, robot: h0.robot || [],
        cp: h0.cp_pct != null ? h0.cp_pct / 100 : (c.p_raw != null ? +c.p_raw : null), fairDec: c.fair_dec || null, rank: c.model_rank || h0.cp_rank || null,
        style: h0.style || null, pace: c.pace || null, htr: h0.cp_htr || c.htr || [], vc: h0.vc_rel || c.rel || '', ot: c.ot || (h0.ot_rank != null ? { rk: h0.ot_rank, stars: h0.ot_stars } : null),
        fade: c.fade || [], tags: c.tags || [], ev: h0.contest_ev != null ? h0.contest_ev : null, tier: h0.cp_tier || null };
      var q = CTX.quote ? CTX.quote(r.trk, r.race, h.pgm) : null, dec = q && q.dec != null ? +q.dec : null;
      if (dec === 0) return;   // scratched on the tote
      h.dec = dec > 0 ? dec : null; h.ts = q && q.ts != null ? +q.ts : null; if (h.ts && h.ts > newest) newest = h.ts;
      h.first = q && q.first > 0 ? +q.first : null;
      if (h.dec) anyLive = true; else allLive = false; hs.push(h);
    });
    var sm = 0, sl = 0, se = 0, sc = 0;
    hs.forEach(function (h) { h.pm = 1 / ((isFinite(h.ml) ? h.ml : 20) + 1); sm += h.pm; if (h.eng != null) se += h.eng; if (h.cp != null) sc += h.cp; });
    hs.forEach(function (h) { h.pm /= sm; h.pt = h.dec ? 1 / h.dec : 1 / ((isFinite(h.ml) ? h.ml : 20) + 1); sl += h.pt; });   // tote implied win% (raw, takeout in; ML stands in for an unpriced runner)
    hs.forEach(function (h) {
      h.ptn = h.pt / sl;                                 // tote win% with takeout removed (drift math only)
      h.pe = h.eng != null && se > 0 ? h.eng / se : null;
      h.pc = h.cp != null && sc > 0 ? h.cp / sc : null;
      h.p = h.pc != null ? h.pc : h.pe;                  // model = CoPilot win% when the card has it, else Race-Level Engine
      h.fair = h.p ? 1 / h.p - 1 : null;
      h.odds = h.dec ? h.dec - 1 : null;
      h.edge = (h.p != null && h.dec) ? h.p * h.dec - 1 : null;   // bettor edge at the live price: model win% x live payout - 1 (live > fair <=> edge > 0)
      h.mv = null; h.lab = null;
      if (allLive && h.dec) { h.mv = Math.log(h.ptn / h.pm); h.lab = h.mv < -0.7 ? 'sev' : h.mv < -0.25 ? 'drift' : h.mv < 0.25 ? null : h.mv < 0.7 ? 'steam' : 'bsteam'; }
    });
    hs.sort(function (a, b) { return (b.p || 0) - (a.p || 0) || a.ml - b.ml; });
    hs.forEach(function (h, i) { h.mrank = i + 1; });
    var ranked = hs.slice().sort(function (a, b) { return (b.pe || 0) - (a.pe || 0); }); ranked.forEach(function (h, i) { h.erank = i + 1; });
    return { hs: hs, allLive: allLive && hs.length > 0, anyLive: anyLive, newest: newest, cr: cr };
  }
  function radar(r, m, c) {
    var top = m.hs.filter(function (h) { return h.mrank <= 3 && (h.p || 0) >= 0.12; });
    var best = null; top.forEach(function (h) { if (h.edge != null && h.lab !== 'sev' && (!best || h.edge > best.edge)) best = h; });
    var cp = (r.cp_verdict || (m.cr && m.cr.verdict) || '').toUpperCase();
    if (!m.anyLive) return { k: 'scan', icon: '📡', label: 'SCANNING', sub: 'tote not up yet · ML preview', h: m.hs[0] || null };
    var ed = function (h) { return ' · ' + (h.edge >= 0 ? '+' : '') + Math.round(h.edge * 100) + '% edge'; };
    if (best && best.edge >= 0.20) return { k: 'target', icon: '🎯', label: 'LIVE TARGET', sub: '#' + best.pgm + ' ' + fmtO(best.odds) + ' vs ' + fmtO(best.fair) + ' fair' + ed(best), h: best };
    if (best && best.edge >= 0) return { k: 'watch', icon: '👀', label: 'WATCHING', sub: '#' + best.pgm + ' ' + fmtO(best.odds) + ' vs ' + fmtO(best.fair) + ' fair' + ed(best), h: best };
    var t = m.hs[0];
    return { k: 'cold', icon: '🧊', label: 'COLD · UNDERLAID', sub: t ? '#' + t.pgm + ' ' + fmtO(t.odds) + ' < ' + fmtO(t.fair) + ' fair' : 'no value on top', h: t || null, cp: cp };
  }
  function stateOf(r) {
    var cr = cardRace(r), st = cr && CTX.state ? CTX.state(cr) : null, k = st ? st.k : '';
    var off = /off|final|cancel/.test(k || ''), mtp = null, sec = null;
    if (st && typeof st.mtp === 'number') mtp = st.mtp;
    if (st && typeof st.sec === 'number' && !st.far) { sec = st.sec; if (mtp == null) mtp = Math.ceil(st.sec / 60); }
    var key = r.trk + '|' + r.race, t = now(), dl = null;
    if (!off && sec != null) {   // smooth the countdown so it ticks every second between tote MTP updates
      var want = t + sec * 1000, prev = S.dl[key];
      dl = (prev && Math.abs(prev - want) < 61000 && prev > t - 5000) ? prev : want; S.dl[key] = dl;
    }
    return { off: off, k: k, mtp: off ? null : mtp, far: !!(st && st.far), live: !!(st && st.live), label: st ? st.label : '', dl: dl, fin: k === 'final' };
  }

  /* ---------- pieces ---------- */
  var PACE = { SOFT_NO_SPEED: ['SOFT · NO SPEED', 'soft', 0.12], LONE_SPEED: ['LONE SPEED', 'soft', 0.22], HONEST: ['HONEST', 'honest', 0.5], CONTESTED: ['CONTESTED', 'hot', 0.74], PACE_MELTDOWN: ['MELTDOWN', 'melt', 0.95] };
  var SETUP = { CHALK: 'chalk', VULNERABLE_FAV: 'vuln', WIDE_OPEN: 'wide', STANDARD: 'std' };
  function cd(st, cls) {   // live ticking countdown chip
    if (st.off) return '<span class="l2-cd off ' + (cls || '') + '">' + (st.fin ? 'FINAL' : 'OFF') + '</span>';
    if (st.dl == null) return '<span class="l2-cd far ' + (cls || '') + '">' + (st.far ? '99+ MTP' : 'LATER') + '</span>';
    var sec = (st.dl - now()) / 1000, u = sec <= 180 ? 'now' : sec <= 600 ? 'hot' : sec <= 900 ? 'soon' : '';
    return '<span class="l2-cd ' + u + ' ' + (cls || '') + '" data-dl="' + Math.round(st.dl) + '"><b>' + mmss(sec) + '</b><i>' + (sec <= 0 ? 'AT POST' : 'MTP') + '</i></span>';
  }
  function movePill(h) {
    if (!h.dec) return '<span class="l2-mv ml">ML ' + fmtO(h.ml) + '</span>';
    var arrow = h.odds < h.ml ? '▼' : h.odds > h.ml ? '▲' : '•';
    var lab = h.lab === 'sev' ? ['sev', '⚠ SEVERE DRIFT'] : h.lab === 'drift' ? ['drift', 'DRIFT'] : h.lab === 'bsteam' ? ['bsteam', '🔥 BIG STEAM'] : h.lab === 'steam' ? ['steam', 'STEAM'] : ['flat', ''];
    var sh = function (x) { return x < 10 ? (Math.round(x * 10) / 10).toFixed(1) : String(Math.round(x)); };
    return '<span class="l2-mv ' + lab[0] + '" title="Morning line ' + fmtO(h.ml) + ' → live ' + fmtO(h.odds) + (h.mv != null ? ' · move ' + h.mv.toFixed(2) : '') + '">' + sh(h.ml) + arrow + sh(h.odds) + (lab[1] ? ' <b>' + lab[1] + '</b>' : '') + '</span>';
  }
  function flashCls(key, h) {
    if (!h.dec) return '';
    var p = S.prevOdds[key], t = now();
    if (p != null && Math.abs(p - h.dec) > 1e-9) S.flash[key] = { at: t, dir: h.dec < p ? 'dn' : 'up' };
    S.prevOdds[key] = h.dec;
    var f = S.flash[key]; return f && t - f.at < 2600 ? ' tick-' + f.dir : '';
  }
  function edgeRow(r, h, maxP, pick) {
    var key = r.trk + '|' + r.race + '|' + h.pgm, live = !!h.dec;
    var tw = clamp(h.pt / maxP * 100, 1, 100), mw = h.p != null ? clamp(h.p / maxP * 100, 1, 100) : 0;
    var e = h.edge, ecls = e == null ? 'na' : e >= 0.20 ? 'big' : e >= 0.05 ? 'pos' : e > -0.05 ? 'even' : 'neg';
    var lo = Math.min(tw, mw), hi = Math.max(tw, mw);
    return '<div class="l2-er' + (pick ? ' pick' : '') + (h.lab === 'sev' ? ' sev' : '') + '">'
      + '<span class="l2-pg">' + esc(h.pgm) + '</span>'
      + '<span class="l2-nm">' + esc(h.name) + badges(h) + '</span>'
      + '<span class="l2-gauge' + (live ? '' : ' ml') + '" title="' + (live ? 'Tote' : 'Morning line') + ' implies ' + pct(h.pt) + ' · model (fair) ' + pct(h.p) + '">'
      + '<i class="g-gap ' + (h.p != null && h.p >= h.pt ? 'over' : 'under') + '" style="left:' + lo.toFixed(1) + '%;width:' + (hi - lo).toFixed(1) + '%"></i>'
      + '<i class="g-tote" style="width:' + tw.toFixed(1) + '%"></i>'
      + (h.p != null ? '<i class="g-fair" style="left:' + mw.toFixed(1) + '%"></i>' : '') + '</span>'
      + '<span class="l2-odds' + flashCls(key, h) + '">' + (live ? fmtO(h.odds) : '<em>ML</em> ' + fmtO(h.ml)) + '</span>'
      + '<span class="l2-fair">' + fmtO(h.fair) + '</span>'
      + '<span class="l2-edge ' + ecls + '">' + (e == null ? '–' : (e >= 0 ? '+' : '') + Math.round(e * 100) + '%') + '</span>'
      + movePill(h) + '</div>';
  }
  function badges(h) {
    var s = '';
    if (h.nolo) s += '<span class="l2-b nolo" title="Black Magic +Factor NOLO">NOLO</span>';
    (h.robot || []).forEach(function (id) { s += '<span class="l2-b robot" title="Approved ROBOT17 angle">R17 ' + esc(id) + '</span>'; });
    return s;
  }
  function edgeBoard(r, m, pickPgm) {
    var rows = m.hs.slice(0, 4);
    if (pickPgm && !rows.some(function (h) { return h.pgm === String(pickPgm); })) { var ph = m.hs.filter(function (h) { return h.pgm === String(pickPgm); })[0]; if (ph) rows = rows.slice(0, 3).concat([ph]); }
    var maxP = 0.05; m.hs.forEach(function (h) { maxP = Math.max(maxP, h.pt, h.p || 0); }); maxP = Math.min(1, maxP * 1.12);
    return '<div class="l2-eb"><div class="l2-eh"><span></span><span>Contender</span><span>Tote % <i class="k-tote"></i> vs fair <i class="k-fair"></i></span><span>Live</span><span>Fair</span><span>Edge</span><span>ML → Live</span></div>'
      + rows.map(function (h) { return edgeRow(r, h, maxP, pickPgm && h.pgm === String(pickPgm)); }).join('') + '</div>';
  }
  function paceMap(r, m) {
    var P = PACE[r.pace] || [String(r.pace || 'PACE ?').replace(/_/g, ' '), 'honest', 0.5];
    var order = (m.cr && m.cr.stage_orders && m.cr.stage_orders.first) || [];
    var live = m.hs.map(function (h) { return h.pgm; }), n = Math.max(1, live.length);
    var used = {};
    var dots = m.hs.map(function (h) {
      var i = order.indexOf(h.pgm), pos;
      if (i >= 0) pos = 8 + (order.filter(function (p) { return live.indexOf(p) >= 0; }).indexOf(h.pgm) / Math.max(1, n - 1)) * 84;
      else { var st = h.style || h.pace, b0 = st === 'E' || st === 'speed' ? 8 : st === 'EP' || st === 'press' ? 28 : st === 'S' || st === 'closer' ? 76 : 50; used[b0] = (used[b0] || 0) + 1; pos = Math.min(94, b0 + (used[b0] - 1) * 5.5); }
      return '<i class="pm-dot' + (h.mrank === 1 ? ' top' : '') + '" style="left:' + pos.toFixed(1) + '%" title="#' + esc(h.pgm) + ' ' + esc(h.name) + '">' + esc(h.pgm) + '</i>';
    }).join('');
    return '<div class="l2-pm ' + P[1] + '"><span class="pm-lbl">PACE <b>' + esc(P[0]) + '</b></span><span class="pm-meter" title="Early-speed pressure"><i style="left:' + Math.round(P[2] * 100) + '%"></i></span>'
      + '<span class="pm-track" title="Projected first-call position: front on the left">' + dots + '</span></div>';
  }
  function callWindow(st) {   // Layer 2 slot before the call: always moving, never a dead box
    if (st.off) return '<div class="l2-slot off"><span class="slot-tag">GAMBLAR</span><b>NO CALL</b><span>race went off without a call · not a play</span></div>';
    if (st.dl == null) return '<div class="l2-slot idle"><span class="slot-tag">GAMBLAR</span><b>CALL AT 2–3 MTP</b><span>reads the live dossier, then posts PLAY or PASS here</span></div>';
    var sec = (st.dl - now()) / 1000, toWin = sec - 180;
    if (toWin <= 0) return '<div class="l2-slot live"><span class="slot-tag">GAMBLAR</span><b><i class="rec"></i>IN THE CALL WINDOW</b><span>reading the live dossier now · PLAY or PASS lands here</span></div>';
    var prog = clamp(1 - toWin / 720, 0, 1);
    return '<div class="l2-slot wait"><span class="slot-tag">GAMBLAR</span><b>CALL WINDOW IN <span class="l2-win" data-dl="' + Math.round(st.dl - 180000) + '">' + mmss(toWin) + '</span></b>'
      + '<span class="slot-bar"><i style="width:' + Math.round(prog * 100) + '%"></i></span></div>';
  }
  function liveCheck(c, h, st) {
    var live = h && h.dec ? h.dec - 1 : null, min = c.min != null ? c.min : null;
    if (st.off) return '<span class="l2-chk lock">🔒 POOLS CLOSED' + (live != null ? ' · final tote ' + fmtO(live) : '') + '</span>';
    if (live == null) return '<span class="l2-chk wait">⏳ WAITING ON LIVE TOTE</span>';
    if (min == null) return '<span class="l2-chk ok">✅ GREEN LIGHT — ' + fmtO(live) + ' live</span>';
    return live >= min - 1e-9 ? '<span class="l2-chk ok">✅ GREEN LIGHT — ' + fmtO(live) + ' ≥ ' + fmtO(min) + ' MIN</span>'
      : '<span class="l2-chk bad">⚠️ PRICE DROPPED BELOW MIN — ' + fmtO(live) + ' &lt; ' + fmtO(min) + '</span>';
  }
  function playBanner(r, c, m, st, big) {
    var h = m.hs.filter(function (x) { return x.pgm === String(c.pgm); })[0] || null, live = h && h.dec ? h.dec - 1 : null;
    var below = live != null && c.min != null && live < c.min - 1e-9, fresh = S.newPlay[r.trk + '|' + r.race] && now() - S.newPlay[r.trk + '|' + r.race] < 20000;
    return '<div class="l2-play' + (below ? ' below' : '') + (big ? ' big' : '') + (fresh ? ' fresh' : '') + '">'
      + '<div class="pl-top"><span class="pl-stamp">BET</span><span class="pl-horse"><b>#' + esc(c.pgm) + '</b> ' + esc(c.horse || (h && h.name) || '') + '</span></div>'
      + '<div class="pl-px"><span class="px live"><i>LIVE</i><b class="' + (h ? flashCls(r.trk + '|' + r.race + '|' + c.pgm + '|b', h).trim() : '') + '">' + fmtO(live) + '</b></span>'
      + '<span class="px vs">vs</span><span class="px min"><i>MIN</i><b>' + fmtO(c.min) + '</b></span>'
      + '<span class="px at"><i>CALLED</i><b>' + fmtO(c.odds) + '</b></span>' + liveCheck(c, h, st) + '</div>'
      + '<div class="pl-by">Gamblar\'s call · ' + esc(etClock(c.at)) + (c.mtp != null ? ' · at ' + esc(c.mtp) + ' MTP' : '') + (c.demo ? ' · <b class="demo">EXAMPLE</b>' : '') + '</div>'
      + (c.why ? '<div class="pl-why">' + esc(c.why) + '</div>' : '') + '</div>';
  }
  function drawer(r, m, c) {
    var cr = m.cr || {}, rows = m.hs.map(function (h) {
      var cons = [h.mrank === 1, h.erank === 1, /loves/i.test(h.vc || ''), h.ot && h.ot.rk === 1];
      return '<tr' + (c && c.pgm === h.pgm ? ' class="pick"' : '') + '><td><b>' + esc(h.pgm) + '</b></td><td class="nm">' + esc(h.name) + badges(h) + '</td><td>' + fmtO(h.ml) + '</td><td class="o">' + (h.dec ? fmtO(h.odds) : '–') + '</td>'
        + '<td>' + pct(h.dec ? h.ptn : null) + '</td><td>' + pct(h.pc) + '</td><td>' + pct(h.pe) + '</td><td>' + fmtO(h.fair) + '</td><td>' + (h.mv != null ? (h.mv >= 0 ? '+' : '') + h.mv.toFixed(2) : '–') + '</td>'
        + '<td class="cons">' + cons.map(function (x, i) { return '<i class="' + (x ? 'on' : '') + '" title="' + ['CoPilot #1', 'Engine #1', 'VC loves', 'OT #1'][i] + '"></i>'; }).join('') + '</td>'
        + '<td class="tg">' + esc([(h.htr || []).slice(0, 3).join(' '), h.vc, h.ot && h.ot.rk ? 'OT#' + h.ot.rk : '', h.ev != null ? 'EV ' + h.ev.toFixed(2) : '', (h.fade || []).length ? 'fade: ' + h.fade.join(',') : ''].filter(Boolean).join(' · ')) + '</td></tr>';
    }).join('');
    return '<div class="l2-dr"><div class="dr-sec"><div class="dr-h">LAYER 1 · Full field <i>formula</i></div><div class="dr-tw"><table class="dr-t"><thead><tr><th>#</th><th>Horse</th><th>ML</th><th>Live</th><th>Tote</th><th>CoPilot</th><th>Engine</th><th>Fair</th><th>Move</th><th title="CoPilot #1 · Engine #1 · VC loves · OT #1">Consensus</th><th>HTR · VC · OT</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
      + '<div class="dr-meta">' + esc([r.surface, r.dist, r.rtype, r.tier === 'MAJOR' ? 'Major track' : 'Minor track', 'Setup ' + (r.setup || 'STANDARD'), 'Post ' + (r.post || '?') + ' ET'].filter(Boolean).join(' · ')) + '</div></div>'
      + ((cr.why || r.cp_why) ? '<div class="dr-sec"><div class="dr-h">CoPilot pre-race <i>formula · ' + esc(r.cp_verdict || cr.verdict || '') + ' #' + esc(r.cp_pick || cr.pick || '') + '</i></div><div class="dr-p">' + esc(cr.why || r.cp_why) + '</div>' + ((cr.gamblar_read || r.cp_read) ? '<div class="dr-p mut">' + esc(cr.gamblar_read || r.cp_read) + '</div>' : '') + '</div>' : '')
      + '<div class="dr-sec g"><div class="dr-h">LAYER 2 · Gamblar\'s reasoning <i>my own read, not a formula</i></div><div class="dr-p">' + (c ? esc(c.why) : 'No call yet. Gamblar posts at 2–3 MTP after reading the full live dossier.') + '</div></div></div>';
  }

  /* ---------- race card ---------- */
  function card(k, r, st, m, c, rad) {
    var open = !!S.open[k], cls = c ? (c.verdict === 'PLAY' ? 'play' : 'pass') : st.off ? 'gone' : 'pre r-' + rad.k;
    var hd = '<div class="c-hd"><button type="button" class="c-id" data-open="1" data-trk="' + esc(r.trk) + '" data-race="' + esc(r.race) + '" title="Open this race on the full card">' + esc(r.trk) + ' <b>R' + esc(r.race) + '</b></button>'
      + cd(st) + '<span class="c-cond">' + esc([r.dist, r.surface].filter(Boolean).join(' ')) + ' · ' + esc(r.post || '') + '</span>';
    var far = !c && !st.off && (st.dl == null || st.dl - now() > 1800000);   // 30+ min out: one clean line until it gets close
    var collapsed = !open && ((c && c.verdict === 'PASS') || (!c && st.off) || far);
    if (c && c.verdict === 'PASS') hd += '<span class="c-stamp pass">PASS</span>';
    else if (c && c.verdict === 'PLAY') hd += '<span class="c-stamp play">BET</span>';
    else if (!st.off) hd += '<span class="c-radar ' + rad.k + '" title="Layer 1 market radar (formula), not a bet signal"><i>' + rad.icon + '</i>' + rad.label + '</span>';
    hd += '<button type="button" class="c-tog" data-tog="' + esc(k) + '" aria-expanded="' + (open ? 'true' : 'false') + '">' + (collapsed ? '▸' : open ? 'Less ▴' : 'Dossier ▾') + '</button></div>';
    if (collapsed) {
      var line = c ? c.why : st.off ? 'No call before the off.' : rad.icon + ' ' + rad.label + ' · ' + rad.sub + ' · Gamblar calls at 2–3 MTP';
      return '<div class="l2-card mini ' + cls + '" data-k="' + esc(k) + '">' + hd + '<div class="c-line">' + esc(line) + '</div></div>';
    }
    var body = '';
    if (c && c.verdict === 'PLAY') body += playBanner(r, c, m, st, false);
    else if (c && c.verdict === 'PASS') body += '<div class="l2-pass"><span class="ps-stamp">PASS</span><div><div class="pl-by">Gamblar\'s call · ' + esc(etClock(c.at)) + (c.mtp != null ? ' · at ' + esc(c.mtp) + ' MTP' : '') + '</div><div class="pl-why">' + esc(c.why) + '</div></div></div>';
    else body += callWindow(st);
    body += '<div class="l1"><div class="l1-h"><span class="lay">LAYER 1 · MARKET RADAR <i>automatic formula — not a bet signal</i></span>'
      + (!c && !st.off ? '<span class="rad-sub ' + rad.k + '">' + esc(rad.sub) + '</span>' : '') + (m.anyLive ? '' : '<span class="scan">ML preview · live tote lands automatically</span>') + '</div>'
      + edgeBoard(r, m, c && c.verdict === 'PLAY' ? c.pgm : null) + paceMap(r, m) + sevFlags(m) + '</div>';
    if (open) body += drawer(r, m, c);
    return '<div class="l2-card ' + cls + (open ? ' open' : '') + '" data-k="' + esc(k) + '">' + hd + body + '</div>';
  }
  function sevFlags(m) {
    var s = m.hs.filter(function (h) { return h.lab === 'sev'; }).map(function (h) { return '<span class="l1-sev">⚠ SEVERE DRIFTER #' + esc(h.pgm) + ' ' + esc(h.name) + ' — exclude underneath</span>'; }).join('');
    return s ? '<div class="l1-flags">' + s + '</div>' : '';
  }

  /* ---------- hero + command strip ---------- */
  function hero(x) {
    if (!x) return '<div class="l2-hero idle"><div class="h-k">RIGHT NOW</div><div class="h-big">Nothing open on the card</div><div class="h-sub">The hero lights up for any Gamblar PLAY or a race 10 minutes from post.</div></div>';
    var r = x.r, st = x.st, m = x.m, c = x.c, k = x.k;
    var head = '<div class="h-row"><span class="h-k">RIGHT NOW</span><button type="button" class="h-id" data-goto="1" data-trk="' + esc(r.trk) + '" data-race="' + esc(r.race) + '">' + esc(r.trk) + ' R' + esc(r.race) + ' ↓</button>' + cd(st, 'xl') + '</div>';
    if (c && c.verdict === 'PLAY') return '<div class="l2-hero play' + (S.alertKey === k && now() - S.alertAt < 20000 ? ' alert' : '') + '">' + head + playBanner(r, c, m, st, true) + '</div>';
    if (c && c.verdict === 'PASS') return '<div class="l2-hero pass">' + head + '<div class="h-big"><span class="ps-stamp xl">PASS</span></div><div class="h-sub">' + esc(c.why) + '</div></div>';
    var rad = x.rad, h = rad.h;
    return '<div class="l2-hero pre r-' + rad.k + '">' + head + '<div class="h-grid"><div>' + callWindow(st) + '</div>'
      + '<div class="h-rad ' + rad.k + '"><span class="lay">MARKET RADAR · formula</span><b><i>' + rad.icon + '</i>' + rad.label + '</b><span>' + esc(rad.sub) + '</span>'
      + (h ? '<span class="h-top">#' + esc(h.pgm) + ' ' + esc(h.name) + '</span>' : '') + '</div></div></div>';
  }
  function strip(cnt, nextUp, feed) {
    var age = feed.newest ? Math.max(0, (now() - feed.newest) / 1000) : null, fc = age == null ? 'down' : age <= 20 ? 'ok' : age <= 90 ? 'lag' : 'down';
    var btn = function (f, label) { return '<button type="button" class="f-pill' + (S.filter === f ? ' on' : '') + ' f-' + f + '" data-lrsf="' + f + '">' + label + ' <span class="ct">' + cnt[f] + '</span></button>'; };
    var calls = callsOkAt ? 'calls synced <b data-ago="' + Math.round(callsOkAt) + '">' + Math.round((now() - callsOkAt) / 1000) + 's</b> ago' : (callsErr ? 'calls feed unreachable' : 'calls loading…');
    return '<div class="l2-strip"><div class="s-row">'
      + '<span class="s-brand">⚡ LIVE RACESIM <i>' + VERSION + '</i></span>'
      + '<span class="s-feed ' + fc + '" title="Newest TwinSpires tote quote"><i class="pulse"></i>TOTE ' + (age == null ? 'WAITING' : '<b data-age="' + Math.round(feed.newest) + '">' + Math.round(age) + 's</b>') + '</span>'
      + '<span class="s-stat"><b>' + feed.tracks + '</b> tracks · <b>' + feed.open + '</b> open</span>'
      + (nextUp ? '<button type="button" class="s-next" data-goto="1" data-trk="' + esc(nextUp.r.trk) + '" data-race="' + esc(nextUp.r.race) + '">NEXT POST <b>' + esc(nextUp.r.trk) + ' R' + esc(nextUp.r.race) + '</b> ' + cd(nextUp.st, 'sm') + '</button>' : '')
      + '<span class="s-calls">' + calls + ' · <b class="g">' + cnt.playsAll + '</b> PLAY · ' + cnt.passes + ' PASS</span>'
      + '<button type="button" class="s-snd' + (S.sound ? ' on' : '') + '" data-snd="1" title="Ping when Gamblar drops a new PLAY">' + (S.sound ? '🔔 ALERT ON' : '🔕 ALERT OFF') + '</button></div>'
      + '<div class="s-row f">' + btn('plays', '🔥 ACTIVE PLAYS') + btn('deck', '⏱️ ON DECK ≤15') + btn('all', 'ALL RACES') + btn('decided', 'DECIDED') + '</div></div>';
  }

  /* ---------- render ---------- */
  function build(sim) {
    var items = [], cnt = { plays: 0, deck: 0, all: 0, decided: 0, playsAll: 0, passes: 0 }, feed = { newest: 0, tracks: 0, open: 0 }, trk = {};
    Object.keys(sim.races).forEach(function (k) {
      var r = sim.races[k], st = stateOf(r), m = metrics(r), c = CALLS[k] || null, rad = radar(r, m, c);
      if (m.newest > feed.newest) feed.newest = m.newest;
      if (!st.off) { feed.open++; trk[r.trk] = 1; }
      var sec = st.dl != null ? (st.dl - now()) / 1000 : null;
      var it = { k: k, r: r, st: st, m: m, c: c, rad: rad, sec: sec, play: !!(c && c.verdict === 'PLAY'), act: !!(c && c.verdict === 'PLAY' && !st.off) };
      it.deck = !st.off && ((sec != null && sec <= 900) || it.act);
      cnt.all++; if (it.act) cnt.plays++; if (it.deck) cnt.deck++; if (c) cnt.decided++; if (it.play) cnt.playsAll++; if (c && c.verdict === 'PASS') cnt.passes++;
      items.push(it);
    });
    feed.tracks = Object.keys(trk).length;
    var ord = function (a, b) { var A = a.st.off ? 2 : 0, B = b.st.off ? 2 : 0; if (A !== B) return A - B; return (a.sec == null ? 1e9 : a.sec) - (b.sec == null ? 1e9 : b.sec) || String(a.k).localeCompare(String(b.k)); };
    items.sort(ord);
    if (S.filter == null) S.filter = cnt.plays ? 'plays' : 'deck';
    var hx = items.filter(function (i) { return i.act; })[0] || items.filter(function (i) { return !i.st.off && i.sec != null && i.sec <= 600; })[0] || items.filter(function (i) { return !i.st.off && i.sec != null; })[0] || null;
    var nextUp = items.filter(function (i) { return !i.st.off && i.sec != null; })[0] || null;
    var show = items.filter(function (i) { return S.filter === 'plays' ? i.act : S.filter === 'deck' ? i.deck : S.filter === 'decided' ? !!i.c : true; });
    if (S.filter === 'decided') show.sort(function (a, b) { return (a.play ? 0 : 1) - (b.play ? 0 : 1) || String(b.c.at).localeCompare(String(a.c.at)); });
    var empty = '';
    if (!show.length) {
      var up = items.filter(function (i) { return !i.st.off; }).slice(0, 3);
      empty = '<div class="l2-empty">' + (S.filter === 'plays' ? 'No active Gamblar PLAY right now.' : S.filter === 'deck' ? 'Nothing within 15 minutes of post.' : S.filter === 'decided' ? 'No calls posted yet today.' : 'No races.') + (up.length ? ' Next up below.' : '') + '</div>';
      show = up;
    }
    return { cnt: cnt, feed: feed, hero: hx, nextUp: nextUp, show: show, empty: empty };
  }
  function render(sim) {
    if (!sim || !sim.races) return '<div class="lrs2"><div class="l2-empty">Live RaceSim data is not in this card.</div></div>';
    var b = build(sim);
    return '<div class="lrs2">' + strip(b.cnt, b.nextUp, b.feed) + hero(b.hero) + b.empty
      + '<div class="l2-list">' + b.show.map(function (i) { return card(i.k, i.r, i.st, i.m, i.c, i.rad); }).join('') + '</div>'
      + '<div class="l2-foot"><b>Layer 1</b> Market Radar = automatic formula (live tote vs CoPilot / Engine fair odds, ML→tote drift, pace). <b>Layer 2</b> = Gamblar\'s own PLAY / PASS at 2–3 MTP after reading the live dossier. Only a Gamblar <b>BET</b> is a bet. Severe drift = move &lt; −0.7 (holdout −42% ROI, exclude underneath).</div></div>';
  }

  /* ---------- DOM morph: update in place so bars glide and drawers stay put ---------- */
  function morph(a, b) {
    if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) { a.parentNode.replaceChild(b, a); return; }
    if (a.nodeType === 3) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
    if (a.nodeType !== 1) return;
    var i, at;
    for (i = a.attributes.length - 1; i >= 0; i--) { at = a.attributes[i].name; if (!b.hasAttribute(at)) a.removeAttribute(at); }
    for (i = 0; i < b.attributes.length; i++) { at = b.attributes[i]; if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value); }
    var ka = a.getAttribute('data-k'), kb = b.getAttribute('data-k'); if (ka !== kb) { a.parentNode.replaceChild(b, a); return; }
    var ac = a.childNodes, bc = Array.prototype.slice.call(b.childNodes);
    for (i = 0; i < bc.length; i++) { if (i < ac.length) morph(ac[i], bc[i]); else a.appendChild(bc[i]); }
    while (a.childNodes.length > bc.length) a.removeChild(a.lastChild);
  }
  var ROOT = null, MOUNT = null;
  function mount(host) {   // Shadow DOM: the v2 desk can't inherit or leak page CSS (the card/play-list styles share class names)
    if (MOUNT && ROOT && ROOT.host === host) return;
    if (!host.attachShadow) { ROOT = host; MOUNT = host; return; }
    ROOT = host.shadowRoot || host.attachShadow({ mode: 'open' });
    ROOT.innerHTML = '';
    var css = document.querySelector('link[href*="live-racesim.css"]'), sty = document.getElementById('lrs2-css');
    if (css) { var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = css.href; ROOT.appendChild(l); }
    if (sty) { var s = document.createElement('style'); s.textContent = sty.textContent; ROOT.appendChild(s); }
    if (root.LRS_CSS_TEXT) { var s2 = document.createElement('style'); s2.textContent = root.LRS_CSS_TEXT; ROOT.appendChild(s2); }
    MOUNT = document.createElement('div'); MOUNT.className = 'lrs2-mount'; ROOT.appendChild(MOUNT);
  }
  function repaint() {
    if (!HOST || !CTX || HOST.hidden || !MOUNT) return;
    var html = render(SIM); lastPaint = now();
    if (!MOUNT.firstChild || !MOUNT.firstChild.classList || !MOUNT.firstChild.classList.contains('lrs2')) { MOUNT.innerHTML = html; return; }
    var t = document.createElement('div'); t.innerHTML = html; morph(MOUNT.firstChild, t.firstChild);
  }
  function tick() {   // 1 s: countdowns and ages tick between tote updates; a full repaint every 5 s keeps windows/stamps honest
    if (!HOST || HOST.hidden || !MOUNT) return;
    if (now() - lastPaint > 5000) { repaint(); return; }
    var t = now();
    MOUNT.querySelectorAll('[data-dl]').forEach(function (el) { var s = (+el.getAttribute('data-dl') - t) / 1000, b = el.querySelector('b') || el; b.textContent = mmss(s); });
    MOUNT.querySelectorAll('[data-age],[data-ago]').forEach(function (el) { var v = +(el.getAttribute('data-age') || el.getAttribute('data-ago')); el.textContent = Math.max(0, Math.round((t - v) / 1000)) + 's'; });
  }
  function paint(host, sim, ctx) {
    HOST = host; SIM = sim; CTX = ctx; mount(host);
    if (!ROOT.__lrsBound) {
      ROOT.__lrsBound = true;
      ROOT.addEventListener('click', function (ev) {
        var t = ev.target && ev.target.closest ? ev.target : null; if (!t) return;
        var f = t.closest('[data-lrsf]'); if (f) { S.filter = f.getAttribute('data-lrsf'); repaint(); return; }
        var s = t.closest('[data-snd]'); if (s) { S.sound = !S.sound; try { localStorage.setItem('lrs2_sound', S.sound ? '1' : '0'); } catch (e) { } if (S.sound) ping(); repaint(); return; }
        var tg = t.closest('[data-tog]'); if (tg) { var k = tg.getAttribute('data-tog'); S.open[k] = !S.open[k]; repaint(); return; }
        var g = t.closest('[data-goto]');
        if (g) { var sel = '.l2-card[data-k="' + g.getAttribute('data-trk') + '|' + g.getAttribute('data-race') + '"]'; if (!MOUNT.querySelector(sel)) { S.filter = 'all'; repaint(); } var el = MOUNT.querySelector(sel); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
        var o = t.closest('[data-open]'); if (o && CTX.open) { CTX.open(o.getAttribute('data-trk'), o.getAttribute('data-race')); return; }
        var mini = t.closest('.l2-card.mini'); if (mini) { S.open[mini.getAttribute('data-k')] = true; repaint(); }
      });
    }
    if (!polling) { polling = true; schedulePoll(); }
    if (!ticking && typeof setInterval !== 'undefined') { ticking = true; setInterval(tick, 1000); }
    repaint();
  }
  var api = { version: VERSION, paint: paint, render: render, _setCalls: setCalls, _normCall: normCall, _state: S,
    _metrics: function (r, ctx) { CTX = ctx; return metrics(r); }, _radar: function (r, ctx) { CTX = ctx; var m = metrics(r); return radar(r, m, null); },
    _ctx: function (ctx) { CTX = ctx; }, _mount: function () { return MOUNT; } };
  root.LRS = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
