'use strict';
/* =========================================================================
   Buffered playback for MP3 and AAC streams (Media Source Extensions).
   The page downloads the stream itself and feeds it to the <audio> element,
   so it decides how much is buffered: playback starts once a cushion of a few
   seconds is ready, and a connection that drops is reopened quietly while the
   cushion keeps playing. It can also hand over to a backup link without a gap.
   Needs a server that allows web pages to read the stream (CORS), or the relay;
   otherwise player.js falls back to the browser's own player.
   ========================================================================= */
const MSE = window.MediaSource;
const BUFFER_KEEP_BEHIND = 30;                       // seconds of already-played audio kept (for small rewinds); older data is freed
const MSE_RETRY_DELAYS = [300, 1000, 2000, 3000, 4000, 5000]; // reopening a dropped connection while the cushion plays
const TAIL_BYTES = 512;                                       // last bytes received, to find where a reopened stream overlaps
const OVERLAP_MAX_BYTES = 524288, OVERLAP_MAX_MS = 4000;      // how far into a reopened stream to look for them

// Seconds of audio ready after the playhead (works for every engine).
function bufferedAhead() {
  const b = audio.buffered, t = audio.currentTime;
  for (let i = 0; i < b.length; i++) if (b.start(i) <= t + 0.5 && b.end(i) > t) return b.end(i) - t;
  return 0;
}

// The MSE type for a stream, from its Content-Type or, failing that, its first bytes. '' if not MP3/AAC.
function mseMime(contentType, bytes) {
  const ct = (contentType || '').toLowerCase();
  if (/ogg|opus|flac|wav|vorbis|mpegurl|x-scpls|html|text/.test(ct)) return '';
  if (/aac|mp4a/.test(ct)) return 'audio/aac';
  if (/mpeg|mp3/.test(ct)) return 'audio/mpeg';
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) return 'audio/mpeg'; // ID3 tag
  for (let i = 0; i + 1 < Math.min(bytes.length, 4096); i++) {
    if (bytes[i] === 0xff && (bytes[i + 1] & 0xe0) === 0xe0) {
      const layer = (bytes[i + 1] >> 1) & 3;
      if (layer === 0 && (bytes[i + 1] & 0xf0) === 0xf0) return 'audio/aac'; // ADTS
      if (layer) return 'audio/mpeg';
    }
  }
  return '';
}

// iPhone and iPad: Safari stops a page's scripts while the screen is locked, so buffered playback would starve;
// the system's own player keeps going. These always use the browser's player.
const IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const MSE_RETRY_AFTER = 2 * 86400e3; // a link where buffered playback failed gets another try after this long
// Whether to try buffered playback for this URL (the browser supports it, and this link hasn't refused recently).
function mseUsable(url, h) {
  if (!MSE || typeof MSE.isTypeSupported !== 'function' || IOS) return false;
  if (h?.mse === false && Date.now() - (h.mseAt || 0) < MSE_RETRY_AFTER) return false;
  if (location.protocol === 'https:' && /^http:/i.test(url)) return false; // the page can't read plain-HTTP streams
  return MSE.isTypeSupported('audio/mpeg') || MSE.isTypeSupported('audio/aac');
}

// Where `needle` first occurs in `hay`, or -1.
function findBytes(hay, needle) {
  const first = needle[0], last = hay.length - needle.length;
  outer: for (let i = hay.indexOf(first); i !== -1 && i <= last; i = hay.indexOf(first, i + 1)) {
    for (let j = 1; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer;
    return i;
  }
  return -1;
}

const concatBytes = parts => {
  if (parts.length === 1) return parts[0];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};

/* One buffered stream on the shared <audio>. events: onFatal(msg), onLost(), onRecovered(info).
   start() resolves true once the SourceBuffer is fed, or else why this stream can't be played this way:
   'blocked' (the server doesn't let pages read it, or it can't be reached), 'http' (an error answer), 'format'. */
function mseStream(url, events = {}) {
  const st = { dead: false, url, ms: null, sb: null, objUrl: '', mime: '', queue: [], cur: null, gen: 0, reconnecting: false, reconnects: 0, bytes: 0, tail: null,
    samples: [], lastByteAt: 0 };
  const once = (target, type) => new Promise(res => target.addEventListener(type, res, { once: true }));

  async function open(u) {
    const ctl = new AbortController();
    let res;
    try { res = await fetch(u, { signal: ctl.signal, cache: 'no-store' }); } catch (e) { e.why = 'blocked'; throw e; }
    if (!res.ok || !res.body) { ctl.abort(); throw Object.assign(new Error(`HTTP ${res.status}`), { why: 'http' }); }
    const at = performance.now();
    const reader = res.body.getReader();
    const parts = [];
    let n = 0;
    while (n < 2048) { // enough to recognise MP3 or AAC
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); n += value.length;
    }
    if (!n) { ctl.abort(); throw Object.assign(new Error('Empty stream'), { why: 'http' }); }
    const first = concatBytes(parts);
    return { ctl, reader, first, at, mime: mseMime(res.headers.get('content-type'), first) };
  }

  function flush() {
    const sb = st.sb;
    if (st.dead || !sb || sb.updating) return;
    // Free audio that played a while ago, so a long listen doesn't fill the memory.
    const b = sb.buffered;
    if (b.length && audio.currentTime - b.start(0) > BUFFER_KEEP_BEHIND + 15) {
      try { sb.remove(b.start(0), audio.currentTime - BUFFER_KEEP_BEHIND); return; } catch { /* try appending instead */ }
    }
    if (!st.queue.length) return;
    const data = concatBytes(st.queue);
    st.queue = [];
    try {
      sb.appendBuffer(data);
    } catch (e) {
      if (e.name === 'QuotaExceededError' && b.length && audio.currentTime - b.start(0) > 5) {
        st.queue.unshift(data);
        try { sb.remove(b.start(0), audio.currentTime - 3); } catch { /* nothing left to free */ }
      } else if (e.name !== 'QuotaExceededError') {
        events.onFatal?.('The stream’s audio couldn’t be decoded');
      } // quota still full: this chunk is dropped
    }
  }
  const push = chunk => {
    if (!chunk.length) return;
    st.bytes += chunk.length;
    // Bytes over time, to know the stream's real rate (for estimating overlap when the exact bytes can't be found).
    const now = performance.now();
    st.lastByteAt = now;
    const last = st.samples[st.samples.length - 1];
    if (!last || now - last[0] >= 1000) { st.samples.push([now, st.bytes]); if (st.samples.length > 120) st.samples.shift(); }
    st.tail = chunk.length >= TAIL_BYTES ? chunk.slice(-TAIL_BYTES) : concatBytes([st.tail || new Uint8Array(0), chunk]).slice(-TAIL_BYTES);
    st.queue.push(chunk);
    flush();
  };

  // Bytes per second over the last couple of minutes of steady listening (0 if not known yet).
  function rate() {
    const a = st.samples;
    if (a.length < 20) return 0;
    const [t0, b0] = a[Math.min(5, a.length - 15)], [t1, b1] = a[a.length - 1]; // skip the start-up burst
    return t1 > t0 ? ((b1 - b0) * 1000) / (t1 - t0) : 0;
  }

  /* A reopened connection starts with a burst of the server's recent audio, which overlaps what we already have.
     Find the last bytes we received in it and keep only what follows, so nothing is heard twice.
     If they aren't there (another server in a cluster, or a burst that arrives slowly), estimate the overlap from
     the burst's size and how long we were cut off, and skip that much. Returns 'found', 'estimated', 'gap' or 'none'. */
  async function skipOverlap(c, estimate = true) {
    if (!st.tail || st.tail.length < TAIL_BYTES) return 'none';
    let buf = c.first;
    const t0 = performance.now();
    // Look for as long as the cushion allows (it keeps playing meanwhile), up to OVERLAP_MAX_MS.
    const maxMs = Math.max(1500, Math.min(OVERLAP_MAX_MS, (bufferedAhead() - 2) * 1000));
    for (;;) {
      const i = findBytes(buf, st.tail);
      if (i !== -1) { c.first = buf.subarray(i + st.tail.length); c.skipped = i + st.tail.length; return 'found'; }
      if (buf.length > OVERLAP_MAX_BYTES || performance.now() - t0 > maxMs) break;
      // A read can wait long on a quiet stream: don't let it run past the time limit.
      let timer;
      c.pending ||= c.reader.read();
      const r = await Promise.race([c.pending, new Promise(res => { timer = setTimeout(() => res(null), Math.max(50, maxMs - (performance.now() - t0))); })]);
      clearTimeout(timer);
      if (!r) break; // timed out: the read stays pending and attach() picks it up
      c.pending = null;
      if (r.done) break;
      buf = concatBytes([buf, r.value]);
    }
    c.first = buf;
    const bps = estimate ? rate() : 0;
    if (!bps) return 'none';
    const now = performance.now();
    const burst = buf.length - (bps * (now - c.at)) / 1000;     // bytes beyond what arrives in real time: the server's history
    const cutOff = (c.at - st.lastByteAt) / 1000;               // seconds between our last byte and the new connection
    const overlap = burst / bps - cutOff;                       // seconds of that history we already have
    if (overlap < 0.3) return 'gap';
    const skip = Math.min(buf.length, Math.round(overlap * bps));
    c.first = buf.subarray(skip);
    c.skipped = skip;
    return 'estimated';
  }

  // Wait until everything queued has gone in, then (for a new connection) switch type if needed and reset the parser,
  // unless the new bytes continue exactly where the old ones stopped.
  async function settle(newMime, continues = false) {
    while (!st.dead) {
      if (!st.sb.updating && st.queue.length) flush();
      if (st.sb.updating) await once(st.sb, 'updateend');
      else break; // nothing in flight (and anything that couldn't go in was dropped)
    }
    if (st.dead) return false;
    if (newMime && newMime !== st.mime) {
      if (!st.sb.changeType || !MSE.isTypeSupported(newMime)) return false;
      try { st.sb.changeType(newMime); st.mime = newMime; } catch { return false; }
    }
    if (!continues) try { st.sb.abort(); } catch { /* not open any more */ } // a new stream; in sequence mode it follows on seamlessly
    return true;
  }

  function attach(c) {
    st.cur = c;
    push(c.first);
    (async () => {
      try {
        for (;;) {
          const p = c.pending || c.reader.read();
          c.pending = null;
          const { done, value } = await p;
          if (st.dead || st.cur !== c) return;
          if (done) break;
          push(value);
        }
      } catch { if (st.dead || st.cur !== c) return; }
      if (!st.dead && st.cur === c) lost();
    })();
  }

  // The connection ended or broke: reopen it while the cushion plays. Gives up after a few tries.
  async function lost() {
    if (st.reconnecting) return;
    st.reconnecting = true;
    st.cur = null;
    const gen = st.gen, lostAt = performance.now();
    events.onLost?.();
    for (const wait of MSE_RETRY_DELAYS) {
      await new Promise(r => setTimeout(r, wait));
      if (st.dead || gen !== st.gen) return;
      try {
        const c = await open(st.url);
        if (st.dead || gen !== st.gen) { c.ctl.abort(); return; }
        const overlap = c.mime === st.mime ? await skipOverlap(c) : 'none';
        if (st.dead || gen !== st.gen) { c.ctl.abort(); return; }
        if (!(await settle(c.mime, overlap === 'found'))) { c.ctl.abort(); break; }
        st.reconnecting = false;
        st.reconnects++;
        attach(c);
        events.onRecovered?.({ overlap, skipped: c.skipped || 0, ms: Math.round(performance.now() - lostAt), rate: Math.round(rate() * 8 / 1000) });
        return;
      } catch { /* still down: wait and try again */ }
    }
    st.reconnecting = false;
    if (!st.dead && gen === st.gen) events.onFatal?.('The stream dropped and didn’t come back');
  }

  return {
    async start() {
      let c;
      try { c = await open(url); } catch (e) { return e.why || 'blocked'; } // CORS refused, offline, HTTP error: use the browser's player
      if (st.dead) { c.ctl.abort(); return 'gone'; }
      if (!c.mime || !MSE.isTypeSupported(c.mime)) { c.ctl.abort(); return 'format'; }
      st.ms = new MSE();
      st.objUrl = URL.createObjectURL(st.ms);
      audio.src = st.objUrl;
      await once(st.ms, 'sourceopen');
      if (st.dead) { c.ctl.abort(); return 'gone'; }
      try {
        st.sb = st.ms.addSourceBuffer(c.mime);
        st.sb.mode = 'sequence'; // streams have no timestamps: frames simply follow each other
      } catch { c.ctl.abort(); return 'format'; }
      st.mime = c.mime;
      st.sb.addEventListener('updateend', flush);
      attach(c);
      return true;
    },
    // Switch to another link without a gap: its audio follows on from what's already buffered.
    async handover(u) {
      if (st.dead || !st.sb) return false;
      let c;
      try { c = await open(u); } catch { return false; }
      if (st.dead) { c.ctl.abort(); return false; }
      const old = st.cur;
      st.gen++; st.cur = null; st.reconnecting = false;
      old?.ctl.abort();
      // A backup link often carries the very same stream: skip what we already have, as on a reconnect.
      // (No estimating here: another link may have another bitrate, so a link that doesn't match just follows on.)
      const found = c.mime === st.mime && (await skipOverlap(c, false)) === 'found';
      if (st.dead) { c.ctl.abort(); return false; }
      if (!(await settle(c.mime, found))) { c.ctl.abort(); return false; }
      st.url = u;
      attach(c);
      return true;
    },
    get reconnecting() { return st.reconnecting; },
    get kbps() { return Math.round(rate() * 8 / 1000); }, // the stream's real bitrate once it has played a while (0 before)
    get reconnects() { return st.reconnects; },
    destroy() {
      st.dead = true;
      st.gen++;
      st.cur?.ctl.abort();
      st.cur = null;
      st.queue = [];
      if (st.objUrl) URL.revokeObjectURL(st.objUrl);
    },
  };
}
