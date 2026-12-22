'use strict';
/* =========================================================================
   Playback log: a record of what happened while you listened (stalls, dropped
   connections, reconnects, link switches, the buffer's size at each moment),
   kept in this browser for reviewing gaps afterwards. Settings → Your data →
   Download playback log saves it as a JSON file. Nothing is sent anywhere.
   Keeps the last LOG_MAX events, none older than LOG_DAYS.
   When a session ends, an anonymous summary of it (no station, link, time of day or
   anything about you: browser family, network type, minutes played, dropouts, silence)
   is posted through the relay (POST /stats; ntfy.sh refuses messages straight from web pages)
   to a public ntfy.sh channel, which a GitHub workflow collects into diagnostics/ in the
   repository (scripts/diagnostics.mjs). Settings can switch it off.
   ========================================================================= */
const STATS_URL = RELAY ? RELAY.replace(/\?u=$/, '') + 'stats' : '';
const PlayLog = (() => {
  const LOG_MAX = 5000, LOG_DAYS = 30, SAVE_AFTER = 5000;
  let events = [], loaded = false, dirty = false, timer = 0, sid = 0;
  const pending = []; // events logged before the saved log finished loading

  async function load() {
    const saved = (await DB.get('kv', 'playlog')) || [];
    events = [...saved, ...pending];
    pending.length = 0;
    loaded = true;
    trim();
  }
  function trim() {
    const cut = Date.now() - LOG_DAYS * 86400e3;
    if (events.length && events[0].t < cut) events = events.filter(e => e.t >= cut);
    if (events.length > LOG_MAX) events = events.slice(-LOG_MAX);
  }
  function save() {
    clearTimeout(timer);
    timer = 0;
    if (!loaded || !dirty) return;
    dirty = false;
    trim();
    DB.put('kv', events, 'playlog');
  }
  // One event: its type, the time, the listening session, seconds buffered ahead, and any details.
  function ev(type, data = {}) {
    const e = { t: Date.now(), type, s: sid };
    if (typeof audio !== 'undefined' && audio.src) e.ahead = Math.round(bufferedAhead() * 10) / 10;
    Object.assign(e, data);
    (loaded ? events : pending).push(e);
    dirty = true;
    if (!timer) timer = setTimeout(save, SAVE_AFTER);
    if (type === 'end') share(e.s);
  }
  // A new listening session (one station, from play to stop), with what the browser knows about the network.
  function session(data) {
    sid = Date.now() % 1e9;
    const c = navigator.connection;
    ev('session', { ...data, net: c ? { type: c.type, eff: c.effectiveType, down: c.downlink, rtt: c.rtt, save: c.saveData } : undefined });
    return sid;
  }
  // Per session: how long it played, how much silence, and how many stalls, drops and switches.
  function summary(list) {
    const out = new Map();
    let silentFrom = 0;
    for (const e of list) {
      if (e.type === 'session') { out.set(e.s, { s: e.s, at: new Date(e.t).toISOString(), station: e.station, links: e.links, engine: '', listenSec: 0, silenceSec: 0, stalls: 0, drops: 0, reconnects: 0, switches: 0, fails: 0, overlap: {} }); continue; }
      const r = out.get(e.s);
      if (!r) continue;
      if (e.type === 'engine') r.engine = e.engine + (e.relay ? ' via relay' : '');
      if (e.type === 'stall') { r.stalls++; silentFrom = e.t; }
      if (e.type === 'drop') r.drops++;
      if (e.type === 'reconnect' || e.type === 'reconnected') { r.reconnects++; if (e.overlap) r.overlap[e.overlap] = (r.overlap[e.overlap] || 0) + 1; }
      if (e.type === 'switch') r.switches++;
      if (e.type === 'fail') r.fails++;
      if (e.type === 'cut') silentFrom = e.t;
      if (e.type === 'playing' && silentFrom) { r.silenceSec += Math.round((e.t - silentFrom) / 100) / 10; silentFrom = 0; }
      if (e.type === 'listened') r.listenSec += e.sec;
    }
    return [...out.values()].reverse();
  }
  // The anonymous summary of one session: counts and kinds only.
  function report(id) {
    const list = events.concat(pending).filter(e => e.s === id);
    const first = list[0];
    if (!first || first.type !== 'session') return null;
    const r = { v: 1, ver: version(), day: new Date(first.t).toISOString().slice(0, 10), ...device(), net: first.net?.eff || first.net?.type || '',
      buffer: Number(S.settings.bufferSec) || 0, links: first.links || 0, tries: 0, engine: '', relay: false, why: '', kbps: 0, started: false, startMs: 0,
      listenSec: 0, silenceSec: 0, stalls: 0, drops: 0, cuts: 0, reconnects: 0, found: 0, estimated: 0, gap: 0, none: 0,
      switches: 0, lighter: 0, fails: 0, fail: '', maxGoal: 0, slowed: false, hidden: 0, offline: 0 };
    let silentFrom = 0;
    for (const e of list) {
      switch (e.type) {
        case 'link': r.tries++; if (e.kbps) r.kbps = e.kbps; break;
        case 'engine': r.engine = e.engine; r.relay = !!e.relay; r.why = String(e.why || '').replace(/^buffer: /, ''); break;
        case 'playing': if (e.startMs != null && !r.started) { r.started = true; r.startMs = Math.round(e.startMs / 100) * 100; } if (silentFrom) { r.silenceSec += (e.t - silentFrom) / 1000; silentFrom = 0; } break;
        case 'stall': r.stalls++; silentFrom = silentFrom || e.t; break;
        case 'cut': r.cuts++; silentFrom = silentFrom || e.t; break;
        case 'drop': r.drops++; break;
        case 'reconnected': r.reconnects++; if (e.overlap in r) r[e.overlap]++; if (e.rate) r.kbps = e.rate; break;
        case 'switch': r.switches++; break;
        case 'lighter': r.lighter++; break;
        case 'fail': r.fails++; r.fail = failKind(e.msg); break;
        case 'goal': r.maxGoal = Math.max(r.maxGoal, e.goal || 0); break;
        case 'rate': if (e.rate < 1) r.slowed = true; break;
        case 'listened': r.listenSec += e.sec || 0; break;
        case 'hidden': r.hidden++; break;
        case 'offline': r.offline++; break;
      }
    }
    r.silenceSec = Math.round(r.silenceSec);
    r.listenSec = Math.round(r.listenSec / 10) * 10;
    r.kbps = r.kbps ? [32, 48, 64, 96, 128, 160, 192, 256, 320].reduce((a, b) => (Math.abs(b - r.kbps) < Math.abs(a - r.kbps) ? b : a)) : 0;
    return r;
  }
  const failKind = m => { m = String(m || '').toLowerCase(); return /stall/.test(m) ? 'stalled' : /didn.t (start|reconnect)/.test(m) ? 'timeout' : /decod|format|support/.test(m) ? 'format' : /dropped|ended|hung/.test(m) ? 'ended' : /network|fetch|http|cors|block/.test(m) ? 'network' : 'other'; };
  const version = () => (document.querySelector('script[src*="player.js"]')?.src.match(/v=(\d+)/) || [])[1] || '';
  function device() {
    const ua = navigator.userAgent;
    const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung' : /Firefox\//.test(ua) ? 'Firefox'
      : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Other';
    const os = /iPhone|iPod/.test(ua) ? 'iOS' : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPadOS' : /Android/.test(ua) ? 'Android'
      : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : 'Other';
    return { browser, os, phone: matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600 };
  }
  // Post the summary of a finished session (if it played or failed), unless switched off. Not from a dev copy.
  function share(id) {
    if (S.settings.shareStats === false || !STATS_URL) return;
    if (/^(localhost|127\.)/.test(location.hostname) && !window.STATS_TEST) return;
    const r = report(id);
    if (!r || (!r.started && !r.fails) || (r.started && r.listenSec < 30 && !r.fails && !r.stalls && !r.drops)) return;
    try { fetch(STATS_URL, { method: 'POST', body: JSON.stringify(r), keepalive: true }).catch(() => {}); } catch { /* offline */ }
  }

  async function download() {
    save();
    if (!loaded) await load();
    const data = {
      app: 'radio.sala.company playback log', exportedAt: new Date().toISOString(),
      browser: navigator.userAgent, settings: S.settings,
      sessions: summary(events), events,
    };
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `radio-playback-log-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  async function clear() { events = []; pending.length = 0; dirty = false; await DB.del('kv', 'playlog'); }
  const count = () => events.length + pending.length;
  const since = () => (events[0] || pending[0])?.t || 0;

  load();
  addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => { ev(document.hidden ? 'hidden' : 'visible'); if (document.hidden) save(); });
  addEventListener('online', () => ev('online'));
  addEventListener('offline', () => ev('offline'));
  return { ev, session, download, clear, count, since, summary: () => summary(events), save, report };
})();
