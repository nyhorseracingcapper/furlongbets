/* ⚡ Live RaceSim v3 (+ SWING (TEST) tile 12/04/2026) (12/03/2026, James t1044u "try harder", steer: "No having to figure things out, make it clear as day about the betting situation").
   Split-screen race desk: telemetry bar, left race rail, ONE main stage per race with a giant plain-English decision.
   Display only: never changes CoPilot picks, probabilities or verdicts. Two layers, always labelled:
     GAMBLAR'S CALL (Layer 2) = Gamblar's own PLAY / PASS at 2-3 MTP, read live from gamblar_live_calls. The only BET signal.
     MARKET READ  (Layer 1) = automatic formula: live tote vs CoPilot fair odds, morning-line -> tote money move, pace. Never a bet by itself.
   Every number is real card / tote data; nothing is invented. Host-agnostic: LRS.paint(host, sim, ctx). */
(function (root) {
  'use strict';
  var VERSION = 'v3';
  var S = { filter: null, pick: null, tab: 'value', deep: false, field: false, sound: false, seen: null, hl: {}, hist: {}, dl: {}, alertAt: 0, alertKey: null };
  var CALLS = {}, CTX = null, HOST = null, SIM = null, polling = false, ticking = false, callsSource = 'json', callsOkAt = 0, callsErr = null, lastPaint = 0;
  try { S.sound = root.localStorage && localStorage.getItem('lrs2_sound') === '1'; } catch (e) { }
  function now() { return (typeof window !== 'undefined' && window.__NOW_MS != null) ? window.__NOW_MS : Date.now(); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmtO(x) { return x == null || !isFinite(x) ? '–' : (x < 10 ? (Math.round(x * 10) / 10).toFixed(1) : String(Math.round(x))) + '-1'; }
  function pct(p) { return p == null || !isFinite(p) ? '–' : Math.round(p * 100) + '%'; }
  function sgn(e) { return (e >= 0 ? '+' : '−') + Math.abs(Math.round(e * 100)) + '%'; }
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function etClock(iso) { var d = new Date(iso); if (isNaN(d)) return ''; return d.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }) + ' ET'; }
  function mmss(sec) { if (sec == null || !isFinite(sec)) return '–'; if (sec <= 0) return '0:00'; sec = Math.round(sec); var m = Math.floor(sec / 60), s = sec % 60; return m >= 60 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm' : m + ':' + (s < 10 ? '0' : '') + s; }
  function firstSentence(t) { t = String(t || '').trim(); var m = t.match(/^(.{30,}?[.!?])(\s|$)/); return m ? m[1] : t; }

  /* ---------- saddlecloths (standard US racing colors) ---------- */
  var SC = { 1: ['#d7262e', '#fff'], 2: ['#f4f4f4', '#111'], 3: ['#1f5fd6', '#fff'], 4: ['#ffd400', '#111'], 5: ['#0a8a3e', '#fff'], 6: ['#111', '#ffd400', '#ffd400'],
    7: ['#ff7a00', '#111'], 8: ['#ff7ab6', '#111'], 9: ['#18c6c6', '#111'], 10: ['#6a2ca0', '#fff'], 11: ['#9aa0a6', '#111'], 12: ['#a6e22e', '#111'],
    13: ['#8b5a2b', '#fff'], 14: ['#0b2a5b', '#ffd400'], 15: ['#c7b7e8', '#111'], 16: ['#1e6f7a', '#fff'] };
  function scOf(p) { var n = parseInt(p, 10); return SC[n] || ['#3a4a60', '#fff']; }
  function sc(p, cls) { var c = scOf(p); return '<span class="sc ' + (cls || '') + '" style="background:' + c[0] + ';color:' + c[1] + ';border-color:' + (c[2] || 'rgba(255,255,255,.35)') + '">' + esc(p) + '</span>'; }

  /* ---------- Gamblar's calls (Layer 2) ---------- */
  function normCall(x) {
    var trk = x.track || x.trk, race = String(x.race);
    return { key: trk + '|' + race, verdict: (x.verdict || x.decision || '').toUpperCase(), pgm: x.pick_pgm || (x.pick && x.pick.pgm) || null,
      horse: x.pick_horse || (x.pick && x.pick.horse) || null, odds: x.odds_at_call != null ? +x.odds_at_call : (x.odds_dec ? x.odds_dec - 1 : null),
      min: x.min_odds != null ? +x.min_odds : (x.min_dec ? x.min_dec - 1 : null), mtp: x.mtp_at_call != null ? x.mtp_at_call : x.mtp_at_decision,
      at: x.decided_at, why: x.reasoning || x.reason || '', demo: !!x.demo };
  }
  function setCalls(rows) {
    var next = {};
    (rows || []).forEach(function (x) { var c = normCall(x); if (c.verdict === 'PLAY' || c.verdict === 'PASS') next[c.key] = c; });
    if (S.seen) Object.keys(next).forEach(function (k) { if (next[k].verdict === 'PLAY' && S.seen[k] !== 'PLAY') alertPlay(k); });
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
  function alertPlay(k) {
    S.alertAt = now(); S.alertKey = k; S.pick = k;   // a new PLAY jumps straight onto the main stage
    if (S.sound) ping();
    try { if (typeof document !== 'undefined') { var t0 = document.title.replace(/^🟢 BET [^·]*· /, ''); document.title = '🟢 BET ' + k.replace('|', ' R') + ' · ' + t0; setTimeout(function () { document.title = document.title.replace(/^🟢 BET [^·]*· /, ''); }, 60000); } } catch (e) { }
  }

  /* ---------- market math (Layer 1, formula) ---------- */
  function cardRace(r) {
    if (!CTX || !CTX.races) return null;
    if (!CTX._rmap || CTX._rmapSrc !== CTX.races) { CTX._rmap = {}; CTX._rmapSrc = CTX.races; CTX.races.forEach(function (x) { CTX._rmap[String(x.trk) + '|' + String(x.race)] = x; }); }
    return CTX._rmap[String(r.trk) + '|' + String(r.race)] || null;
  }
  function oddsNum(s) { var m = /^(\d+(?:\.\d+)?)(?:[-\/](\d+(?:\.\d+)?))?$/.exec(String(s || '').trim()); return m ? (+m[1]) / (m[2] ? +m[2] : 1) : null; }
  function histNote(key, h) {   // session odds trail, seeded morning line -> first tote -> every tick seen
    var a = S.hist[key];
    if (!a) { a = S.hist[key] = [{ t: 0, o: h.ml, ml: true }]; if (h.first && h.first > 1) a.push({ t: 1, o: h.first - 1 }); }
    if (h.dec) { var o = h.dec - 1, l = a[a.length - 1]; if (l.ml || Math.abs(l.o - o) > 1e-9) { a.push({ t: now(), o: o }); if (a.length > 60) a.splice(1, 1); } }
    return a;
  }
  function metrics(r) {
    var cr = cardRace(r), ch = {}, hs = [], allLive = true, anyLive = false, newest = 0;
    ((cr && cr.horses) || []).forEach(function (h) { ch[String(h.pgm)] = h; });
    (r.horses || []).forEach(function (h0) {
      var c = ch[String(h0.pgm)] || {};
      if (c.scr) return;
      var h = { pgm: String(h0.pgm), name: h0.name || c.horse, ml: +h0.ml, eng: h0.eng != null ? h0.eng / 100 : null, nolo: !!h0.nolo, robot: h0.robot || [],
        cp: h0.cp_pct != null ? h0.cp_pct / 100 : (c.p_raw != null ? +c.p_raw : null), cpRank: c.model_rank || h0.cp_rank || null,
        vcFair: c.vc_fair_dec ? c.vc_fair_dec - 1 : oddsNum(h0.vc_line), otRank: (c.ot && c.ot.rk) || h0.ot_rank || null,
        style: h0.style || null, pace: c.pace || null, fr: [h0.fr1, h0.fr2, h0.fr3], htr: h0.cp_htr || c.htr || [], vc: h0.vc_rel || c.rel || '', fade: c.fade || [] };
      var q = CTX.quote ? CTX.quote(r.trk, r.race, h.pgm) : null, dec = q && q.dec != null ? +q.dec : null;
      if (dec === 0) return;
      h.dec = dec > 0 ? dec : null; h.ts = q && q.ts != null ? +q.ts : null; if (h.ts && h.ts > newest) newest = h.ts;
      h.first = q && q.first > 0 ? +q.first : null;
      if (h.dec) anyLive = true; else allLive = false; hs.push(h);
    });
    var sm = 0, sl = 0, se = 0, sc0 = 0;
    hs.forEach(function (h) { h.pm = 1 / ((isFinite(h.ml) ? h.ml : 20) + 1); sm += h.pm; if (h.eng != null) se += h.eng; if (h.cp != null) sc0 += h.cp; });
    hs.forEach(function (h) { h.pm /= sm; h.pt = h.dec ? 1 / h.dec : 1 / ((isFinite(h.ml) ? h.ml : 20) + 1); sl += h.pt; });
    hs.forEach(function (h) {
      h.ptn = h.pt / sl; h.pe = h.eng != null && se > 0 ? h.eng / se : null; h.pc = h.cp != null && sc0 > 0 ? h.cp / sc0 : null;
      h.p = h.pc != null ? h.pc : h.pe; h.fair = h.p ? 1 / h.p - 1 : null; h.odds = h.dec ? h.dec - 1 : null;
      h.edge = (h.p != null && h.dec) ? h.p * h.dec - 1 : null;   // model win chance x live payout - 1
      h.mv = null; h.lab = null;
      if (allLive && h.dec) { h.mv = Math.log(h.ptn / h.pm); h.lab = h.mv < -0.7 ? 'sev' : h.mv < -0.25 ? 'drift' : h.mv < 0.25 ? null : h.mv < 0.7 ? 'steam' : 'bsteam'; }
      h.trail = histNote(r.trk + '|' + r.race + '|' + h.pgm, h);
    });
    hs.sort(function (a, b) { return (b.p || 0) - (a.p || 0) || a.ml - b.ml; });
    hs.forEach(function (h, i) { h.mrank = i + 1; });
    var fav = hs.slice().sort(function (a, b) { return (a.odds != null ? a.odds : a.ml + 100) - (b.odds != null ? b.odds : b.ml + 100); })[0] || null;
    return { hs: hs, allLive: allLive && hs.length > 0, anyLive: anyLive, newest: newest, cr: cr, fav: fav };
  }
  function radar(r, m) {
    var top = m.hs.filter(function (h) { return h.mrank <= 3 && (h.p || 0) >= 0.12; });
    var best = null; top.forEach(function (h) { if (h.edge != null && h.lab !== 'sev' && (!best || h.edge > best.edge)) best = h; });
    if (!m.anyLive) return { k: 'scan', h: m.hs[0] || null };
    if (best && best.edge >= 0.20) return { k: 'target', h: best };
    if (best && best.edge >= 0) return { k: 'watch', h: best };
    return { k: 'cold', h: m.fav || m.hs[0] || null };
  }
  function stateOf(r) {
    var cr = cardRace(r), st = cr && CTX.state ? CTX.state(cr) : null, k = st ? st.k : '';
    var off = /off|final|cancel/.test(k || ''), mtp = null, sec = null;
    if (st && typeof st.mtp === 'number') mtp = st.mtp;
    if (st && typeof st.sec === 'number' && !st.far) { sec = st.sec; if (mtp == null) mtp = Math.ceil(st.sec / 60); }
    var key = r.trk + '|' + r.race, t = now(), dl = null;
    if (!off && sec != null) { var want = t + sec * 1000, prev = S.dl[key]; dl = (prev && Math.abs(prev - want) < 61000 && prev > t - 5000) ? prev : want; S.dl[key] = dl; }
    return { off: off, k: k, mtp: off ? null : mtp, far: !!(st && st.far), dl: dl, fin: k === 'final' };
  }

  /* ---------- plain-English decision (what to do right now) ---------- */
  function decide(it) {
    var r = it.r, m = it.m, c = it.c, st = it.st, rad = it.rad, h;
    if (c && c.verdict === 'PLAY') {
      h = m.hs.filter(function (x) { return x.pgm === String(c.pgm); })[0] || null;
      var live = h && h.odds != null ? h.odds : null, name = c.horse || (h && h.name) || '';
      if (st.off) return { k: 'done', tile: 'BET #' + c.pgm, head: 'BET #' + c.pgm + ' ' + name, sub: 'Race is off.' + (live != null ? ' Pools closed at ' + fmtO(live) + '.' : ''), h: h, min: c.min, c: c };
      if (live == null) return { k: 'bet', tile: 'BET #' + c.pgm, head: 'BET #' + c.pgm + ' ' + name, sub: 'Gamblar says bet it' + (c.min != null ? ' at ' + fmtO(c.min) + ' or better' : '') + ' — waiting for the live price.', h: h, min: c.min, c: c };
      if (c.min != null && live < c.min - 1e-9) return { k: 'hold', tile: 'HOLD #' + c.pgm, head: 'HOLD — PRICE TOO SHORT', sub: '#' + c.pgm + ' ' + name + ' is ' + fmtO(live) + ' right now. Wait for ' + fmtO(c.min) + '+ or skip.', h: h, min: c.min, c: c };
      return { k: 'bet', tile: 'BET #' + c.pgm, head: 'BET #' + c.pgm + ' ' + name, sub: 'TAKE ' + fmtO(live) + ' NOW' + (c.min != null ? ' — GOOD DOWN TO ' + fmtO(c.min) : ''), h: h, min: c.min, c: c };
    }
    if (c && c.verdict === 'PASS') return { k: 'pass', tile: 'PASS', head: 'PASS — NO BET', sub: firstSentence(c.why) || 'Gamblar passed this race.', h: m.fav, c: c };
    if (st.off) return { k: 'off', tile: 'OFF', head: 'NO BET — RACE IS OFF', sub: 'Gamblar did not call this race before the off.', h: m.fav };
    h = rad.h;
    if (rad.k === 'scan') return { k: 'wait', tile: 'WAIT', head: 'NOT A BET YET — ODDS NOT POSTED', sub: h ? 'No live odds yet. CoPilot\'s top horse is #' + h.pgm + ' ' + h.name + ' (morning line ' + fmtO(h.ml) + ').' : 'No live odds yet.', h: h };
    if (rad.k === 'target') return { k: 'value', tile: 'VALUE #' + h.pgm, head: 'NOT A BET YET — WATCHING #' + h.pgm, sub: '#' + h.pgm + ' ' + h.name + ' is paying ' + fmtO(h.odds) + ' (fair is ' + fmtO(h.fair) + ' — real value). Waiting for Gamblar\'s final call at 3 MTP.', h: h, fairMin: h.fair };
    if (rad.k === 'watch') return { k: 'watch', tile: 'WATCH #' + h.pgm, head: 'NOT A BET YET — WATCHING #' + h.pgm, sub: '#' + h.pgm + ' ' + h.name + ' is paying ' + fmtO(h.odds) + ', about fair (' + fmtO(h.fair) + '). Small value only. Waiting for Gamblar\'s call at 3 MTP.', h: h, fairMin: h.fair };
    return { k: 'cold', tile: 'NO VALUE', head: 'SKIPPING — TOO SHORT RIGHT NOW', sub: h ? 'Favorite #' + h.pgm + ' ' + h.name + ' is ' + (h.lab === 'steam' || h.lab === 'bsteam' ? 'hammered to ' : 'only ') + fmtO(h.odds) + '. Nobody is offering value right now.' : 'Nobody is offering value right now.', h: h, fairMin: h ? h.fair : null };
  }
  function passWhy(t) {
    var s = [], x = String(t || '');
    if (/underlaid|overbet|too short|below .*min|short price/i.test(x)) s.push('OVERBET');
    if (/chalk|fade/i.test(x)) s.push('CHALK TRAP');
    if (/drift/i.test(x)) s.push('MONEY LEAVING');
    if (/pace/i.test(x)) s.push('PACE');
    if (/scratch/i.test(x)) s.push('SCRATCH');
    return s.slice(0, 3);
  }
  var PACE = { SOFT_NO_SPEED: ['SLOW · NO SPEED', 'soft'], LONE_SPEED: ['SOFT · LONE SPEED', 'soft'], HONEST: ['HONEST', 'honest'], CONTESTED: ['HOT · CONTESTED', 'hot'], PACE_MELTDOWN: ['MELTDOWN', 'melt'] };
  function paceWord(r) { return PACE[r.pace] || [String(r.pace || 'UNKNOWN').replace(/_/g, ' '), 'honest']; }
  function moneyWord(h) {
    if (!h || !h.dec) return ['NO ODDS YET', 'na'];
    if (h.lab === 'sev') return ['MONEY LEAVING ⚠', 'bad']; if (h.lab === 'drift') return ['DRIFTING', 'warn'];
    if (h.lab === 'bsteam') return ['HEAVY STEAM 🔥', 'good']; if (h.lab === 'steam') return ['STEAMING', 'good'];
    if (h.mv == null) return ['WAITING ON FULL BOARD', 'na']; return ['STEADY', 'na'];
  }
  function valueWord(h) {
    if (!h || h.edge == null) return ['VALUE: NO PRICE YET', 'na'];
    if (h.edge >= 0.20) return ['VALUE: ' + sgn(h.edge) + ' OVERLAY', 'good'];
    if (h.edge >= 0) return ['VALUE: ABOUT FAIR (' + sgn(h.edge) + ')', 'warn'];
    return ['VALUE: OVERBET (' + sgn(h.edge) + ')', 'bad'];
  }

  /* ---------- pieces ---------- */
  function cd(st, cls) {
    if (st.off) return '<span class="cd off ' + (cls || '') + '">' + (st.fin ? 'FINAL' : 'OFF') + '</span>';
    if (st.dl == null) return '<span class="cd far ' + (cls || '') + '">' + (st.far ? '99+ MTP' : 'LATER') + '</span>';
    var sec = (st.dl - now()) / 1000, u = sec <= 180 ? 'now' : sec <= 600 ? 'hot' : sec <= 900 ? 'soon' : '';
    return '<span class="cd ' + u + ' ' + (cls || '') + '" data-dl="' + Math.round(st.dl) + '"><b>' + mmss(sec) + '</b><i>' + (sec <= 0 ? 'AT POST' : 'MTP') + '</i></span>';
  }
  function logPos(o, lo, hi) { return clamp((Math.log(o + 1) - Math.log(lo + 1)) / (Math.log(hi + 1) - Math.log(lo + 1)) * 100, 0, 100); }
  function gauge(d) {   // plain-English price bar: TOO SHORT | MIN | BET ZONE, live marker
    var h = d.h, live = h && h.odds != null ? h.odds : null, mark = d.min != null ? d.min : d.fairMin, isMin = d.min != null;
    if (mark == null || !isFinite(mark)) return '';
    var called = d.c && d.c.odds != null ? d.c.odds : null, vals = [mark, live, called].filter(function (x) { return x != null && isFinite(x); });
    var lo = Math.max(0.05, Math.min.apply(null, vals) * 0.45), hi = Math.max.apply(null, vals) * 2.1 + 0.5;
    var mp = logPos(mark, lo, hi), lp = live != null ? logPos(live, lo, hi) : null, inZone = live != null && live >= mark - 1e-9;
    var zone = isMin ? 'BET ZONE' : 'VALUE ZONE', mlab = isMin ? 'MIN ODDS ' + fmtO(mark) : 'FAIR PRICE ' + fmtO(mark);
    return '<div class="gz' + (live == null ? ' nolive' : inZone ? ' in' : ' out') + '"><div class="gz-bar">'
      + '<i class="gz-short" style="width:' + mp.toFixed(1) + '%"><em>TOO SHORT</em></i><i class="gz-zone" style="left:' + mp.toFixed(1) + '%"><em>' + zone + ' →</em></i>'
      + '<i class="gz-min" style="left:' + mp.toFixed(1) + '%"><span>' + mlab + '</span></i>'
      + (called != null ? '<i class="gz-called" style="left:' + logPos(called, lo, hi).toFixed(1) + '%" title="Gamblar\'s price at the call"><span>CALLED ' + fmtO(called) + '</span></i>' : '')
      + (lp != null ? '<i class="gz-now" style="left:' + lp.toFixed(1) + '%"><span>NOW ' + fmtO(live) + '</span></i>' : '')
      + '</div></div>';
  }
  function pills(d, r) {
    var h = d.h, v = valueWord(h), mo = moneyWord(h), p = paceWord(r);
    return '<div class="pills"><span class="pill ' + v[1] + '">' + esc(v[0]) + '</span><span class="pill ' + mo[1] + '">MONEY: ' + esc(mo[0]) + '</span><span class="pill pace ' + p[1] + '">PACE: ' + esc(p[0]) + '</span></div>';
  }
  function callStatus(it) {   // Layer 2 status line, always moving before the call
    var c = it.c, st = it.st;
    if (c) return '<div class="l2s done"><span class="tag">GAMBLAR\'S CALL</span><b>' + (c.verdict === 'PLAY' ? 'BET' : 'PASS') + '</b><span>' + esc(etClock(c.at)) + (c.mtp != null ? ' · at ' + esc(c.mtp) + ' MTP' : '') + (c.demo ? ' · <b class="demo">EXAMPLE</b>' : '') + '</span></div>';
    if (st.off) return '<div class="l2s off"><span class="tag">GAMBLAR\'S CALL</span><b>NO CALL</b><span>race went off</span></div>';
    if (st.dl == null) return '<div class="l2s idle"><span class="tag">GAMBLAR\'S CALL</span><b>AT 3 MTP</b><span>he reads the live dossier, then posts BET or PASS</span></div>';
    var toWin = (st.dl - now()) / 1000 - 180;
    if (toWin <= 0) return '<div class="l2s live"><span class="tag">GAMBLAR\'S CALL</span><b><i class="rec"></i>CALLING NOW</b><span>BET or PASS lands here any second</span></div>';
    return '<div class="l2s wait"><span class="tag">GAMBLAR\'S CALL</span><b>IN <span data-dl="' + Math.round(st.dl - 180000) + '">' + mmss(toWin) + '</span></b><span class="bar"><i style="width:' + Math.round(clamp(1 - toWin / 720, 0, 1) * 100) + '%"></i></span></div>';
  }

  /* ---------- SWING (TEST) v2 (James 12/04 1:37 PM ET: "Yes, put Swing Bet on live RaceSim as a labeled test tile and grade it daily.") ----------
     Display only, an input for Gamblar's call, never a bet. Static setups come from the card's racesim data (sim.swing, written by
     live_racesim.add_swing after scratches): CoPilot top-2 starter, win chance >= 25%, On-Target grade not D/F, ValueCapper loves it or lone speed.
     Live gate here: tote odds from max(5/2, 1.15/p - 1) up to (not including) 5-1. Research: /workspace/swing_v2 (small sample, unproven). */
  var SWING = {};
  function swingOf(it) {
    var s = SWING[it.k];
    if (!s) return null;
    var h = it.m.hs.filter(function (x) { return x.pgm === String(s.pgm); })[0] || null;
    if (!h) return { k: 'gone', s: s, h: null };
    var live = h.odds, off = it.st.off;
    if (live == null) return { k: off ? 'offna' : 'wait', s: s, h: h };
    var inw = live >= s.lo - 1e-9 && live < s.hi;
    if (off) return { k: inw ? 'offin' : 'offout', s: s, h: h, live: live };
    return { k: inw ? 'go' : (live < s.lo ? 'short' : 'long'), s: s, h: h, live: live };
  }
  function swingCard(it) {
    var w = swingOf(it), note = 'SWING (TEST) — input for Gamblar\'s call, not a bet.';
    if (!w) return Object.keys(SWING).length ? '<div class="sw none"><span class="sw-tag">SWING (TEST)</span><b>NO SWING SETUP</b><span class="sw-m">this race does not fit the swing profile</span></div>' : '';
    var s = w.s, win = fmtO(s.lo) + ' to 4.9-1', k = w.k, nm = '#' + s.pgm + ' ' + (s.name || ''), big, sub;
    var why = ['CoPilot #' + s.rank + ' at ' + pct(s.p)].concat(s.lone ? ['lone speed'] : [], s.love ? ['ValueCapper loves'] : [], [s.ot && s.ot !== '--' ? 'On Target ' + s.ot : 'no On Target grade']).join(' · ');
    if (k === 'go') { big = 'SWING ✓ ' + nm; sub = 'Paying ' + fmtO(w.live) + ' — inside the swing window ' + win + '.'; }
    else if (k === 'short') { big = 'NOT YET — ' + nm; sub = 'Paying ' + fmtO(w.live) + '. Too short: needs ' + fmtO(s.lo) + ' or longer.'; }
    else if (k === 'long') { big = 'NOT YET — ' + nm; sub = 'Paying ' + fmtO(w.live) + '. Past the 5-1 limit: the swing only works under 5-1.'; }
    else if (k === 'wait') { big = 'SWING SETUP — ' + nm; sub = 'Odds not posted. Needs ' + win + '.'; }
    else if (k === 'offin') { big = 'SWING (CLOSED) — ' + nm; sub = 'Race is off. Closed at ' + fmtO(w.live) + ', inside the window.'; }
    else if (k === 'offout') { big = 'NO SWING (CLOSED) — ' + nm; sub = 'Race is off. Closed at ' + fmtO(w.live) + ', outside the window.'; }
    else if (k === 'gone') { big = 'NO SWING — ' + nm + ' SCRATCHED'; sub = ''; }
    else { big = 'SWING SETUP — ' + nm; sub = 'No price recorded.'; }
    var cls = k === 'go' ? 'go' : (k === 'offin' ? 'closed' : (k === 'wait' ? 'setup' : 'ny'));
    var stake = k === 'go' ? '<span class="sw-stake">TEST STAKE: 1 UNIT ($2) · no size-up</span>' : '';
    return '<div class="sw ' + cls + '"><div class="sw-row"><span class="sw-tag">SWING (TEST)</span><b class="sw-big">' + esc(big) + '</b>' + stake + '</div>'
      + (sub ? '<div class="sw-sub">' + esc(sub) + '</div>' : '') + '<div class="sw-why">' + esc(why) + '. ' + esc(note) + '</div></div>';
  }
  function swingBadge(it) {
    var w = swingOf(it); if (!w) return '';
    return w.k === 'go' ? '<span class="tl-sw go">SWING (TEST) ✓</span>' : (w.k === 'short' || w.k === 'long') ? '<span class="tl-sw ny">SWING: NOT YET</span>' : w.k === 'wait' ? '<span class="tl-sw ny">SWING SETUP</span>' : '';
  }
  function hero(it) {
    var r = it.r, d = it.d, k = d.k, fresh = S.alertKey === it.k && now() - S.alertAt < 20000;
    var horse = d.h && (k === 'bet' || k === 'hold' || k === 'done') ? '<div class="hz-horse">' + sc(d.h.pgm, 'xl') + '<span>' + esc((d.c && d.c.horse) || d.h.name) + '</span>' + (d.h.odds != null ? '<b class="hz-odds">' + fmtO(d.h.odds) + '</b>' : '') + '</div>' : '';
    var lay = (k === 'value' || k === 'watch' || k === 'cold' || k === 'wait') ? '<div class="hz-lay">MARKET READ · automatic, not a bet — Gamblar makes the call</div>' : '';
    var pass = k === 'pass' ? '<div class="hz-why">' + passWhy(d.c.why).map(function (x) { return '<span>' + x + '</span>'; }).join('') + '</div>' : '';
    return '<section class="hz ' + k + (fresh ? ' fresh' : '') + '">'
      + '<div class="hz-top"><span class="hz-race">' + esc(r.trk) + ' <b>R' + esc(r.race) + '</b></span><span class="hz-cond">' + esc([r.dist, r.surface].filter(Boolean).join(' ')) + ' · post ' + esc(r.post || '?') + '</span>' + cd(it.st, 'xl') + '</div>'
      + callStatus(it) + lay
      + '<h2 class="hz-head">' + esc(d.head) + '</h2>' + '<div class="hz-sub">' + (d.h && (k === 'value' || k === 'watch' || k === 'cold' || k === 'wait') ? sc(d.h.pgm, 'lg') + ' ' : '') + esc(d.sub) + '</div>' + pass + horse
      + gauge(d) + pills(d, r) + swingCard(it)
      + (d.c && d.c.verdict === 'PLAY' && d.c.why ? '<div class="hz-reason"><b>Gamblar:</b> ' + esc(d.c.why) + '</div>' : '')
      + '</section>';
  }

  /* ---------- deep visuals (tucked below) ---------- */
  function spark(h) {
    var a = h.trail || []; if (a.length < 2) return '<svg class="spk" viewBox="0 0 80 22"></svg>';
    var ys = a.map(function (p) { return 1 / (p.o + 1); }), lo = Math.min.apply(null, ys), hi = Math.max.apply(null, ys), sp = Math.max(hi - lo, 0.02);
    var pts = ys.map(function (y, i) { return (2 + i / (ys.length - 1) * 76).toFixed(1) + ',' + (19 - (y - lo) / sp * 16).toFixed(1); });
    var up = ys[ys.length - 1] >= ys[0];
    return '<svg class="spk ' + (up ? 'up' : 'dn') + '" viewBox="0 0 80 22" aria-label="morning line to live price trail"><polyline points="' + pts.join(' ') + '"/><circle cx="' + pts[pts.length - 1].split(',')[0] + '" cy="' + pts[pts.length - 1].split(',')[1] + '" r="2.4"/></svg>';
  }
  function matrix(it) {
    var m = it.m, W = 560, H = 300, L = 46, R = 14, T = 16, B = 34, w = W - L - R, hgt = H - T - B;
    var os = m.hs.map(function (h) { return h.odds != null ? h.odds : h.ml; }).filter(function (o) { return isFinite(o); });
    var xmin = 0.3, xmax = Math.max(20, Math.min(99, Math.max.apply(null, os.concat([5])) * 1.4));
    var ymax = Math.max(0.3, Math.min(1, Math.max.apply(null, m.hs.map(function (h) { return h.p || 0; }).concat([0.1])) * 1.25));
    var X = function (o) { return L + (Math.log(o) - Math.log(xmin)) / (Math.log(xmax) - Math.log(xmin)) * w; }, Y = function (p) { return T + hgt - clamp(p / ymax, 0, 1) * hgt; };
    var curve = [], i, o; for (i = 0; i <= 48; i++) { o = Math.exp(Math.log(xmin) + i / 48 * (Math.log(xmax) - Math.log(xmin))); curve.push(X(o).toFixed(1) + ',' + (T + hgt - (1 / (o + 1)) / ymax * hgt).toFixed(1)); }
    var over = 'M' + curve.join(' L') + ' L' + (L + w) + ',' + T + ' L' + L + ',' + T + ' Z', under = 'M' + curve.join(' L') + ' L' + (L + w) + ',' + (T + hgt) + ' L' + L + ',' + (T + hgt) + ' Z';
    var xt = [0.5, 1, 2, 3, 5, 10, 20, 50].filter(function (t) { return t >= xmin && t <= xmax; }).map(function (t) { return '<line class="gr" x1="' + X(t).toFixed(1) + '" x2="' + X(t).toFixed(1) + '" y1="' + T + '" y2="' + (T + hgt) + '"/><text class="ax" x="' + X(t).toFixed(1) + '" y="' + (T + hgt + 14) + '" text-anchor="middle">' + fmtO(t) + '</text>'; }).join('');
    var ys = []; for (var p = 0.1; p < ymax; p += (ymax > 0.6 ? 0.2 : 0.1)) ys.push(p);
    var yt = ys.map(function (p) { return '<line class="gr" x1="' + L + '" x2="' + (L + w) + '" y1="' + Y(p).toFixed(1) + '" y2="' + Y(p).toFixed(1) + '"/><text class="ax" x="' + (L - 6) + '" y="' + (Y(p) + 3).toFixed(1) + '" text-anchor="end">' + Math.round(p * 100) + '%</text>'; }).join('');
    var sel = S.hl[it.k] || (it.d.h && it.d.h.pgm);
    var dots = m.hs.slice().reverse().map(function (h) {
      if (h.p == null) return '';
      var oo = h.odds != null ? h.odds : h.ml, cx = X(clamp(oo, xmin, xmax)), cy = Y(h.p), c = scOf(h.pgm), on = sel === h.pgm;
      return '<g class="dot' + (h.odds == null ? ' ml' : '') + (on ? ' on' : '') + '" data-hp="' + esc(h.pgm) + '" tabindex="0"><title>#' + esc(h.pgm) + ' ' + esc(h.name) + ' · paying ' + fmtO(oo) + ' · fair ' + fmtO(h.fair) + '</title>'
        + (h.lab === 'sev' ? '<circle class="sev" cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="17"/>' : '') + (on ? '<circle class="ring" cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="16"/>' : '')
        + '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="11.5" fill="' + c[0] + '" stroke="' + (c[2] || 'rgba(255,255,255,.55)') + '"/><text x="' + cx.toFixed(1) + '" y="' + (cy + 4).toFixed(1) + '" text-anchor="middle" fill="' + c[1] + '">' + esc(h.pgm) + '</text></g>';
    }).join('');
    var svg = '<svg class="vm" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Good price map: live odds against our win chance"><defs><clipPath id="vmc"><rect x="' + L + '" y="' + T + '" width="' + w + '" height="' + hgt + '"/></clipPath></defs>'
      + '<g clip-path="url(#vmc)"><path class="z-over" d="' + over + '"/><path class="z-under" d="' + under + '"/></g>' + xt + yt
      + '<polyline class="fair" points="' + curve.join(' ') + '" clip-path="url(#vmc)"/>'
      + '<text class="zl over" x="' + (L + w - 8) + '" y="' + (T + 16) + '" text-anchor="end">GOOD PRICE / OVERLAY</text><text class="zl under" x="' + (L + 8) + '" y="' + (T + hgt - 8) + '">OVERBET / TOO SHORT</text>'
      + '<text class="ax t" x="' + (L + w / 2) + '" y="' + (H - 3) + '" text-anchor="middle">PAYING NOW (live odds) →</text><text class="ax t" transform="translate(11,' + (T + hgt / 2) + ') rotate(-90)" text-anchor="middle">WIN CHANCE (CoPilot) ↑</text>'
      + dots + '</svg>';
    var hh = m.hs.filter(function (h) { return h.pgm === sel; })[0] || m.hs[0], info = '';
    if (hh) {
      var v = valueWord(hh), mo = moneyWord(hh);
      info = '<div class="vi"><div class="vi-h">' + sc(hh.pgm, 'lg') + '<b>' + esc(hh.name) + '</b></div>'
        + '<div class="vi-g"><span>Paying now</span><b>' + (hh.odds != null ? fmtO(hh.odds) : 'not posted') + '</b><span>Fair price</span><b class="gold">' + fmtO(hh.fair) + '</b>'
        + '<span>Win chance</span><b>' + pct(hh.p) + '</b><span>Morning line</span><b>' + fmtO(hh.ml) + '</b></div>'
        + '<div class="pills sm"><span class="pill ' + v[1] + '">' + esc(v[0]) + '</span><span class="pill ' + mo[1] + '">MONEY: ' + esc(mo[0]) + '</span></div>'
        + '<div class="vi-n">Tap any number on the map.' + (hh.nolo ? ' <span class="bd nolo">NOLO</span>' : '') + (hh.robot || []).map(function (x) { return ' <span class="bd robot">ROBOT17 ' + esc(x) + '</span>'; }).join('') + '</div></div>';
    }
    var strip = '<div class="cs"><div class="cs-h"><span></span><span>Horse</span><span>Paying</span><span>Fair</span><span>Price vs fair</span><span>Odds trail</span><span>Money</span></div>' + m.hs.slice(0, 4).map(function (h) {
      var lo = 0.4, hi = Math.max(12, (h.odds || h.ml || 1) * 2.2, (h.fair || 1) * 2.2), fp = h.fair != null ? logPos(h.fair, lo, hi) : null, lp = h.odds != null ? logPos(h.odds, lo, hi) : null, mo = moneyWord(h);
      return '<div class="cs-r' + (sel === h.pgm ? ' on' : '') + '" data-hp="' + esc(h.pgm) + '">' + sc(h.pgm) + '<span class="nm">' + esc(h.name) + '</span><b class="o">' + (h.odds != null ? fmtO(h.odds) : 'ML ' + fmtO(h.ml)) + '</b><span class="f">' + fmtO(h.fair) + '</span>'
        + '<span class="rw">' + (fp != null ? '<i class="rw-z" style="left:' + fp.toFixed(1) + '%"></i><i class="rw-f" style="left:' + fp.toFixed(1) + '%"></i>' : '') + (lp != null ? '<i class="rw-n ' + (h.edge >= 0 ? 'g' : 'r') + '" style="left:' + lp.toFixed(1) + '%"></i>' : '') + '</span>'
        + spark(h) + '<span class="pill xs ' + mo[1] + '">' + esc(mo[0]) + '</span></div>';
    }).join('') + '</div>';
    return '<div class="vmw">' + svg + info + '</div>' + strip;
  }
  function paceFlow(it) {
    var r = it.r, m = it.m, cr = m.cr || {}, so = cr.stage_orders, live = m.hs.map(function (h) { return h.pgm; }), cols, src;
    var keep = function (a) { return (a || []).map(String).filter(function (p) { return live.indexOf(p) >= 0; }); };
    if (so && so.first && so.first.length) { cols = [keep(so.first), keep(so.second || so.first), keep(so.finish || so.second || so.first)]; src = 'Projected running order at each call, from the card\'s pace model.'; }
    else if (m.hs.some(function (h) { return h.fr[0] != null; })) {
      cols = [0, 1, 2].map(function (j) { return m.hs.filter(function (h) { return h.fr[j] != null; }).slice().sort(function (a, b) { return a.fr[j] - b.fr[j]; }).map(function (h) { return h.pgm; }); });
      src = 'Order by each horse\'s pace figure rank: early, middle and late fractions.';
    } else return '<div class="pf-none">This card has no projected running order for this race.</div>';
    var n = Math.max(cols[0].length, cols[1].length, cols[2].length, 1), W = 560, top = 44, row = Math.min(26, Math.max(18, 230 / n)), H = top + n * row + 14, xs = [135, 300, 470];
    var lines = '', marks = '';
    live.forEach(function (p) {
      var pts = cols.map(function (c, j) { var i = c.indexOf(p); return i < 0 ? null : [xs[j], top + i * row + row / 2]; });
      var c = scOf(p), top3 = m.hs.filter(function (h) { return h.pgm === p; })[0], hot = (it.d.h && it.d.h.pgm === p) || (top3 && top3.mrank === 1);
      var seg = pts.filter(Boolean); if (seg.length > 1) lines += '<polyline class="pfl' + (hot ? ' hot' : '') + '" stroke="' + (c[2] || c[0]) + '" points="' + seg.map(function (q) { return q[0] + ',' + q[1].toFixed(1); }).join(' ') + '"/>';
      pts.forEach(function (q) { if (!q) return; marks += '<g class="pfd' + (hot ? ' hot' : '') + '"><circle cx="' + q[0] + '" cy="' + q[1].toFixed(1) + '" r="' + (row / 2 - 1.5).toFixed(1) + '" fill="' + c[0] + '" stroke="' + (c[2] || 'rgba(255,255,255,.5)') + '"/><text x="' + q[0] + '" y="' + (q[1] + 4).toFixed(1) + '" text-anchor="middle" fill="' + c[1] + '">' + esc(p) + '</text></g>'; });
    });
    var hdr = ['EARLY SPEED · 1st call', 'TURN · 2nd call', 'STRETCH KICK · finish'].map(function (t, j) { return '<text class="pfh" x="' + xs[j] + '" y="20" text-anchor="middle">' + t + '</text>'; }).join('');
    var pos = ''; for (var i = 0; i < n; i++) pos += '<text class="ax" x="22" y="' + (top + i * row + row / 2 + 4).toFixed(1) + '" text-anchor="middle">' + (i === 0 ? 'LEAD' : (i + 1)) + '</text>';
    var p = paceWord(r);
    return '<div class="pf-top"><span class="pill pace ' + p[1] + '">PACE: ' + esc(p[0]) + '</span><span class="pf-c">' + esc([r.dist, r.surface].filter(Boolean).join(' ')) + '</span><span class="pf-src">' + esc(src) + '</span></div>'
      + '<svg class="pf" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Pace flow: who leads early and who closes"><rect class="pfz" x="60" y="30" width="150" height="' + (H - 34) + '" rx="10"/><rect class="pfz" x="225" y="30" width="150" height="' + (H - 34) + '" rx="10"/><rect class="pfz fin" x="390" y="30" width="165" height="' + (H - 34) + '" rx="10"/>'
      + hdr + pos + lines + marks + '</svg>';
  }
  function consensus(it) {
    var m = it.m, hs = m.hs; if (!hs.length) return '';
    var by = function (f) { var b = null; hs.forEach(function (h) { var v = f(h); if (v != null && isFinite(v) && (!b || v < b.v)) b = { v: v, h: h }; }); return b ? b.h : null; };
    var P = [['CoPilot', by(function (h) { return h.cpRank != null ? h.cpRank : (h.pc != null ? -h.pc : null); })], ['Engine', by(function (h) { return h.pe != null ? -h.pe : null; })],
             ['ValueCapper', by(function (h) { return h.vcFair; })], ['On Target', by(function (h) { return h.otRank; })]];
    var cnt = {}; P.forEach(function (x) { if (x[1]) cnt[x[1].pgm] = (cnt[x[1].pgm] || 0) + 1; });
    var top = Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; })[0], agree = top ? cnt[top] : 0;
    var alerts = '';
    hs.forEach(function (h) {
      if (h.lab === 'sev') alerts += '<span class="al bad">⚠ MONEY LEAVING #' + esc(h.pgm) + ' ' + esc(h.name) + ' — leave it out of exotics</span>';
      if (h.nolo) alerts += '<span class="al nolo">NOLO #' + esc(h.pgm) + '</span>';
      (h.robot || []).forEach(function (x) { alerts += '<span class="al robot">ROBOT17 ' + esc(x) + ' #' + esc(h.pgm) + '</span>'; });
    });
    return '<div class="cn"><div class="cn-h">WHO EACH SOURCE LIKES BEST' + (agree >= 2 ? ' <b>' + agree + ' of 4 agree on #' + esc(top) + '</b>' : ' <b class="mut">no agreement</b>') + '</div><div class="cn-r">'
      + P.map(function (x) { return '<span class="cn-p' + (x[1] && x[1].pgm === top && agree >= 2 ? ' ag' : '') + '"><i>' + x[0] + '</i>' + (x[1] ? sc(x[1].pgm) + '<b>' + esc(x[1].name) + '</b>' : '<b class="mut">no rating</b>') + '</span>'; }).join('')
      + '</div>' + (alerts ? '<div class="cn-a">' + alerts + '</div>' : '') + '</div>';
  }
  function field(it) {
    var m = it.m, cr = m.cr || {}, r = it.r;
    var rows = m.hs.map(function (h) {
      var mo = moneyWord(h), v = h.edge == null ? '–' : sgn(h.edge);
      return '<tr><td>' + sc(h.pgm) + '</td><td class="nm">' + esc(h.name) + '</td><td>' + fmtO(h.ml) + '</td><td class="o">' + (h.odds != null ? fmtO(h.odds) : '–') + '</td><td class="gold">' + fmtO(h.fair) + '</td>'
        + '<td class="' + (h.edge == null ? '' : h.edge >= 0.2 ? 'g' : h.edge < 0 ? 'r' : '') + '">' + v + '</td><td>' + esc(mo[0]) + '</td><td>' + pct(h.pc) + '</td><td>' + pct(h.pe) + '</td>'
        + '<td class="tg">' + esc([(h.htr || []).slice(0, 3).join(' '), h.vc, h.otRank ? 'On Target #' + h.otRank : '', (h.fade || []).length ? 'fades: ' + h.fade.join(', ') : ''].filter(Boolean).join(' · ')) + '</td></tr>';
    }).join('');
    return '<div class="fd"><div class="fdw"><table><thead><tr><th>#</th><th>Horse</th><th>Morning line</th><th>Paying now</th><th>Fair price</th><th>Value</th><th>Money</th><th>Win chance (CoPilot)</th><th>Win chance (Engine)</th><th>Notes</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
      + ((cr.why || r.cp_why) ? '<div class="fd-p"><b>CoPilot before the race (formula):</b> ' + esc(cr.why || r.cp_why) + '</div>' : '')
      + (it.c ? '<div class="fd-p g"><b>Gamblar\'s full reasoning:</b> ' + esc(it.c.why) + '</div>' : '') + '</div>';
  }
  function deep(it) {
    var tab = S.tab === 'pace' ? 'pace' : 'value';
    return '<section class="dv' + (S.deep ? ' open' : '') + '"><button type="button" class="dv-t" data-deep="1">' + (S.deep ? '▾' : '▸') + ' DEEP VISUALS <i>price map · pace flow · who likes who · full field</i></button>'
      + (S.deep ? '<div class="dv-tabs"><button type="button" class="tab' + (tab === 'value' ? ' on' : '') + '" data-tab="value">⚡ Good-Price Map</button><button type="button" class="tab' + (tab === 'pace' ? ' on' : '') + '" data-tab="pace">🏇 Pace Flow</button></div>'
        + '<div class="dv-b">' + (tab === 'value' ? matrix(it) : paceFlow(it)) + '</div>' + consensus(it)
        + '<button type="button" class="dv-t sub" data-field="1">' + (S.field ? '▾' : '▸') + ' FULL FIELD</button>' + (S.field ? field(it) : '') : '')
      + '</section>';
  }

  /* ---------- rail + telemetry ---------- */
  var TILE = { bet: 'bet', hold: 'hold', done: 'done', pass: 'pass', off: 'off', value: 'value', watch: 'watch', cold: 'cold', wait: 'wait' };
  function tile(it, on) {
    var d = it.d, h = d.h;
    return '<button type="button" class="tl ' + TILE[d.k] + (on ? ' on' : '') + '" data-sel="' + esc(it.k) + '"><span class="tl-r">' + esc(it.r.trk) + ' <b>R' + esc(it.r.race) + '</b></span>' + cd(it.st, 'sm')
      + '<span class="tl-s">' + esc(d.tile) + '</span>' + swingBadge(it) + (h ? '<span class="tl-h">' + sc(h.pgm, 'sm') + '<span>' + esc(h.name) + '</span><b>' + (h.odds != null ? fmtO(h.odds) : 'ML ' + fmtO(h.ml)) + '</b></span>' : '') + '</button>';
  }
  function telemetry(b) {
    var age = b.newest ? Math.max(0, (now() - b.newest) / 1000) : null, fc = age == null ? 'down' : age <= 20 ? 'ok' : age <= 90 ? 'lag' : 'down';
    var btn = function (f, label) { return '<button type="button" class="ft' + (S.filter === f ? ' on' : '') + ' f-' + f + '" data-lrsf="' + f + '">' + label + ' <span class="ct">' + b.cnt[f] + '</span></button>'; };
    return '<header class="tb"><span class="brand">⚡ LIVE RACESIM <i>' + VERSION + '</i></span>'
      + '<span class="hb ' + fc + '" title="Newest TwinSpires tote price"><i></i>TOTE ' + (age == null ? 'WAITING' : '<b data-age="' + Math.round(b.newest) + '">' + Math.round(age) + 's</b>') + '</span>'
      + '<span class="st"><b>' + b.tracks + '</b> tracks · <b>' + b.open + '</b> open</span>'
      + (b.nextUp ? '<button type="button" class="nx" data-sel="' + esc(b.nextUp.k) + '">NEXT <b>' + esc(b.nextUp.r.trk) + ' R' + esc(b.nextUp.r.race) + '</b>' + cd(b.nextUp.st, 'sm') + '</button>' : '')
      + '<span class="ctr"><b class="g">' + b.cnt.playsAll + '</b> BET · <b>' + b.cnt.passes + '</b> PASS</span>'
      + '<span class="fts">' + btn('plays', '🔥 BETS') + btn('next', '⏱️ LIVE / NEXT') + btn('all', 'ALL') + btn('decided', 'DECIDED') + '</span>'
      + '<button type="button" class="snd' + (S.sound ? ' on' : '') + '" data-snd="1" title="Ping when Gamblar posts a new BET">' + (S.sound ? '🔔 ON' : '🔕 OFF') + '</button></header>';
  }

  /* ---------- build + render ---------- */
  function rankOf(it) { var k = it.d.k; return (k === 'bet' || k === 'hold') ? 0 : (!it.c && !it.st.off && it.sec != null && it.sec <= 180) ? 1 : it.st.off || k === 'pass' || k === 'done' ? 4 : (it.sec != null && it.sec <= 900) ? 2 : 3; }
  function build(sim) {
    SWING = (sim && sim.swing) || {};
    var items = [], cnt = { plays: 0, next: 0, all: 0, decided: 0, playsAll: 0, passes: 0 }, b = { newest: 0, tracks: 0, open: 0 }, trk = {};
    Object.keys(sim.races).forEach(function (k) {
      var r = sim.races[k], st = stateOf(r), m = metrics(r), c = CALLS[k] || null, rad = radar(r, m);
      var it = { k: k, r: r, st: st, m: m, c: c, rad: rad, sec: st.dl != null ? (st.dl - now()) / 1000 : null };
      it.d = decide(it); it.act = (it.d.k === 'bet' || it.d.k === 'hold'); it.rank = rankOf(it);
      it.next = it.act || (!st.off && it.sec != null && it.sec <= 900);
      if (m.newest > b.newest) b.newest = m.newest; if (!st.off) { b.open++; trk[r.trk] = 1; }
      cnt.all++; if (it.act) cnt.plays++; if (it.next) cnt.next++; if (c) cnt.decided++; if (c && c.verdict === 'PLAY') cnt.playsAll++; if (c && c.verdict === 'PASS') cnt.passes++;
      items.push(it);
    });
    b.tracks = Object.keys(trk).length;
    items.sort(function (a, b2) { return a.rank - b2.rank || (a.rank === 4 ? String(b2.c ? b2.c.at : '').localeCompare(String(a.c ? a.c.at : '')) : 0) || (a.sec == null ? 1e9 : a.sec) - (b2.sec == null ? 1e9 : b2.sec) || a.k.localeCompare(b2.k); });
    if (S.filter == null) S.filter = 'next';
    var rail = items.filter(function (i) { return S.filter === 'plays' ? i.act : S.filter === 'next' ? i.next : S.filter === 'decided' ? !!i.c : true; });
    var hint = '';
    if (!rail.length) { rail = items.filter(function (i) { return !i.st.off; }).slice(0, 5); hint = S.filter === 'plays' ? 'No live BET right now · next up:' : S.filter === 'decided' ? 'No calls yet · next up:' : 'Nothing within 15 min · next up:'; }
    if (S.filter === 'next') { var dec = items.filter(function (i) { return i.c && i.st.off; }).slice(0, 3); dec.forEach(function (i) { if (rail.indexOf(i) < 0) rail.push(i); }); }
    var byK = {}; items.forEach(function (i) { byK[i.k] = i; });
    var auto = items.filter(function (i) { return i.act; })[0] || items.filter(function (i) { return !i.st.off && i.sec != null; })[0] || items[0] || null;
    var stage = (S.pick && byK[S.pick]) || auto;
    b.cnt = cnt; b.nextUp = items.filter(function (i) { return !i.st.off && i.sec != null; }).sort(function (x, y) { return x.sec - y.sec; })[0] || null;
    return { b: b, rail: rail, hint: hint, stage: stage, items: items };
  }
  function render(sim) {
    if (!sim || !sim.races) return '<div class="x3"><div class="empty">Live RaceSim data is not in this card.</div></div>';
    var B = build(sim), st = B.stage;
    return '<div class="x3">' + telemetry(B.b) + '<div class="desk"><nav class="rail" aria-label="Races">' + (B.hint ? '<div class="hint">' + esc(B.hint) + '</div>' : '')
      + B.rail.map(function (i) { return tile(i, st && i.k === st.k); }).join('') + '</nav>'
      + '<main class="stage">' + (st ? hero(st) + deep(st) : '<div class="empty">No races on this card.</div>') + '</main></div>'
      + (S.deep ? '<footer class="ft-n">' : '') + (S.deep ? '<b>GAMBLAR\'S CALL</b> is Gamblar\'s own BET / PASS at about 3 minutes to post — the only bet signal. <b>MARKET READ</b> is automatic: live odds against CoPilot\'s fair price, plus which way the money is moving. Fair price = CoPilot win chance turned into odds.</footer>' : '') + '</div>';
  }

  /* ---------- DOM (Shadow root + in-place morph) ---------- */
  function morph(a, b) {
    if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) { a.parentNode.replaceChild(b, a); return; }
    if (a.nodeType === 3) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
    if (a.nodeType !== 1) return;
    var i, at;
    for (i = a.attributes.length - 1; i >= 0; i--) { at = a.attributes[i].name; if (!b.hasAttribute(at)) a.removeAttribute(at); }
    for (i = 0; i < b.attributes.length; i++) { at = b.attributes[i]; if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value); }
    var ka = a.getAttribute('data-sel') || a.getAttribute('data-hp'), kb = b.getAttribute('data-sel') || b.getAttribute('data-hp'); if (ka !== kb) { a.parentNode.replaceChild(b, a); return; }
    var ac = a.childNodes, bc = Array.prototype.slice.call(b.childNodes);
    for (i = 0; i < bc.length; i++) { if (i < ac.length) morph(ac[i], bc[i]); else a.appendChild(bc[i]); }
    while (a.childNodes.length > bc.length) a.removeChild(a.lastChild);
  }
  var ROOT = null, MOUNT = null;
  function mount(host) {
    if (MOUNT && ROOT && ROOT.host === host) return;
    if (!host.attachShadow) { ROOT = host; MOUNT = host; return; }
    ROOT = host.shadowRoot || host.attachShadow({ mode: 'open' }); ROOT.innerHTML = '';
    var css = document.querySelector('link[href*="live-racesim.css"]'), sty = document.getElementById('lrs2-css');
    if (css) { var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = css.href; ROOT.appendChild(l); }
    if (sty) { var s = document.createElement('style'); s.textContent = sty.textContent; ROOT.appendChild(s); }
    MOUNT = document.createElement('div'); MOUNT.className = 'lrs3-mount'; ROOT.appendChild(MOUNT);
  }
  function repaint() {
    if (!HOST || !CTX || HOST.hidden || !MOUNT) return;
    var html = render(SIM); lastPaint = now();
    if (!MOUNT.firstChild || !MOUNT.firstChild.classList || !MOUNT.firstChild.classList.contains('x3')) { MOUNT.innerHTML = html; return; }
    var t = document.createElement('div'); t.innerHTML = html; morph(MOUNT.firstChild, t.firstChild);
  }
  function tick() {
    if (!HOST || HOST.hidden || !MOUNT) return;
    if (now() - lastPaint > 5000) { repaint(); return; }
    var t = now();
    MOUNT.querySelectorAll('[data-dl]').forEach(function (el) { var s = (+el.getAttribute('data-dl') - t) / 1000, b = el.querySelector('b') || el; b.textContent = mmss(s); });
    MOUNT.querySelectorAll('[data-age]').forEach(function (el) { el.textContent = Math.max(0, Math.round((t - +el.getAttribute('data-age')) / 1000)) + 's'; });
  }
  function stageKey() { var s = MOUNT && MOUNT.querySelector('.tl.on'); return s ? s.getAttribute('data-sel') : null; }
  function paint(host, sim, ctx) {
    HOST = host; SIM = sim; CTX = ctx; mount(host);
    if (!ROOT.__lrsBound) {
      ROOT.__lrsBound = true;
      ROOT.addEventListener('click', function (ev) {
        var t = ev.target && ev.target.closest ? ev.target : (ev.target && ev.target.parentNode); if (!t || !t.closest) return;
        var f = t.closest('[data-lrsf]'); if (f) { S.filter = f.getAttribute('data-lrsf'); repaint(); return; }
        var s = t.closest('[data-snd]'); if (s) { S.sound = !S.sound; try { localStorage.setItem('lrs2_sound', S.sound ? '1' : '0'); } catch (e) { } if (S.sound) ping(); repaint(); return; }
        var sl = t.closest('[data-sel]'); if (sl) { S.pick = sl.getAttribute('data-sel'); repaint(); var stg = MOUNT.querySelector('.stage'); if (stg && stg.getBoundingClientRect().top < 0) stg.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
        var tb = t.closest('[data-tab]'); if (tb) { S.tab = tb.getAttribute('data-tab'); repaint(); return; }
        var dp = t.closest('[data-deep]'); if (dp) { S.deep = !S.deep; repaint(); return; }
        var fl = t.closest('[data-field]'); if (fl) { S.field = !S.field; repaint(); return; }
        var hp = t.closest('[data-hp]'); if (hp) { var k = stageKey(); if (k) { S.hl[k] = hp.getAttribute('data-hp'); repaint(); } return; }
      });
      ROOT.addEventListener('mouseover', function (ev) {
        var t = ev.target && ev.target.closest ? ev.target.closest('.dot[data-hp],.cs-r[data-hp]') : null; if (!t) return;
        var k = stageKey(), p = t.getAttribute('data-hp'); if (k && S.hl[k] !== p) { S.hl[k] = p; repaint(); }
      });
    }
    if (!polling) { polling = true; schedulePoll(); }
    if (!ticking && typeof setInterval !== 'undefined') { ticking = true; setInterval(tick, 1000); }
    repaint();
  }
  var api = { version: VERSION, paint: paint, render: render, _setCalls: setCalls, _normCall: normCall, _state: S,
    _metrics: function (r, ctx) { CTX = ctx; return metrics(r); }, _radar: function (r, ctx) { CTX = ctx; return radar(r, metrics(r)); },
    _ctx: function (ctx) { CTX = ctx; }, _mount: function () { return MOUNT; }, _swingOf: function (it, set) { if (set) SWING = set; return swingOf(it); }, _swingCard: function (it, set) { if (set) SWING = set; return swingCard(it); }, _select: function (k) { S.pick = k; repaint(); } };
  root.LRS = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
