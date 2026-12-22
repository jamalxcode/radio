'use strict';
/* =========================================================================
   Playback log: a record of what happened while you listened (stalls, dropped
   connections, reconnects, link switches, the buffer's size at each moment),
   kept in this browser for reviewing gaps afterwards. Settings → Your data →
   Download playback log saves it as a JSON file. Nothing is sent anywhere.
   Keeps the last LOG_MAX events, none older than LOG_DAYS.
   ========================================================================= */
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
  return { ev, session, download, clear, count, since, summary: () => summary(events), save };
})();
