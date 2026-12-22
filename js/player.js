'use strict';
/* =========================================================================
   Playback: MP3/AAC streams are buffered by the page itself when the server
   allows it (js/buffer.js), otherwise the browser plays them; hls.js handles
   HLS. Playback starts once a cushion of a few seconds is ready (Settings →
   buffer). A station's links are tried best-first; if one fails or hangs, the
   next one takes over. A stream that drops mid-listen is reconnected quietly,
   and when the cushion keeps shrinking the next link takes over early.
   Every attempt is measured and remembered.
   ========================================================================= */
const audio = $('#audio');
let hls = null, mse = null, engine = '', nativeFail = null;
let playToken = 0, session = null, startTimer = null, stallTimer = null;
const RETRY_DELAYS = [1000, 3000, 6000]; // reconnect attempts after a drop, before trying backup links
const STALL_LIMIT = 8000;                // buffering this long counts as a drop: reconnect rather than sit in silence
const RECONNECT_CUSHION = 3;             // seconds buffered before playing again after a drop (shorter gap than the full cushion)
const LOW_WATER = 2.5, SWITCH_GAP = 60000; // cushion this low and shrinking: switch links early (at most once a minute)
// A buffer that grows when the stream stutters: each stall, dropped connection or shrinking cushion raises the goal
// by BUFFER_STEP seconds, up to BUFFER_MAX. Live radio arrives at listening speed, so the buffer can only grow by
// playing slightly slower (pitch kept) until the goal is reached; then normal speed again. Far below the goal it
// plays at GROW_FAST (5 % slower), close to it at GROW_RATE (3 % slower).
const BUFFER_MAX = 45, BUFFER_STEP = 5, GROW_RATE = 0.97, GROW_FAST = 0.95, FAST_GAP = 4, GROW_GAP = 10000;
// Dropouts: this many within DROP_WINDOW make the player look for a lighter (lower-bitrate) link of the station.
const LIGHTER_AFTER = 3, DROP_WINDOW = 10 * 60000;
function bufferGoal() { return Math.max(Number(S.settings.bufferSec) || 0, S.bufferGoal || 0); }
function growBuffer() {
  const base = Number(S.settings.bufferSec) || 0;
  if (!base) return; // buffering is switched off in Settings
  const now = Date.now();
  if (now - (S.grewAt || 0) < GROW_GAP) return; // one step per trouble spell, not one per event
  const goal = Math.min(BUFFER_MAX, Math.max(bufferGoal(), base) + BUFFER_STEP);
  if (goal <= bufferGoal() && S.bufferGoal) return;
  S.grewAt = now;
  S.bufferGoal = goal;
  PlayLog.ev('goal', { goal });
  if (session) session.fillStuck = false;
  scheduleRender();
}
function setRate(r) {
  if (audio.playbackRate === r) return;
  audio.preservesPitch = true;
  audio.playbackRate = r;
  if (session) PlayLog.ev('rate', { rate: r });
}
const growing = () => audio.playbackRate < 1;

// A dropout while listening (a stall, a dropped connection, a failed stream): counted for this link's record
// (Shaky in the picker when it happens often) and, when they come thick and fast, a lighter link is tried.
function dropped(s, kind, canSwitch = true) {
  const now = Date.now();
  if (now - (s.lastDrop || 0) < 5000) return; // one dropout often fires several events
  s.lastDrop = now;
  s.drops = (s.drops || []).filter(t => now - t < DROP_WINDOW);
  s.drops.push(now);
  const h = H(s.url);
  h.drops = (h.drops || 0) + 1;
  saveH(h);
  PlayLog.ev(kind, { n: s.drops.length });
  if (canSwitch && s.drops.length >= LIGHTER_AFTER && engine !== 'hls' && Radio.state !== 'paused' && !s.switching && now - (s.switchedAt || 0) > SWITCH_GAP) {
    const l = preferLighter(s);
    if (l) {
      toast(`Dropping out a lot: switching to a lighter ${linkKbps(l)} kbps link`);
      switchEarly(s, 'lighter');
    }
  }
}
// A link's bitrate in kbps: the stream's own measure while it plays, the last test, or what the list says.
function linkKbps(src) {
  const h = S.health.get(src.url);
  return h?.kbps || (h?.probe?.bps ? Math.round(h.probe.bps / 1000) : 0) || Number(src.br) || 0;
}
// Move the best lighter backup link (at most 80 % of the current bitrate, not known to be off air) next in line.
function preferLighter(s) {
  const cur = s.order[s.idx];
  const kb = (engine === 'mse' && mse?.kbps) || linkKbps(cur);
  if (!kb) return null;
  let best = -1;
  for (let j = s.idx + 1; j < s.order.length; j++) {
    const k = linkKbps(s.order[j]);
    if (!k || k > kb * 0.8 || isBadCls(sourceStatus(s.order[j]).cls)) continue;
    if (best < 0 || k > linkKbps(s.order[best])) best = j;
  }
  if (best < 0) return null;
  const [x] = s.order.splice(best, 1);
  s.order.splice(s.idx + 1, 0, x);
  PlayLog.ev('lighter', { from: kb, to: linkKbps(x), url: x.url });
  return x;
}

function teardown() {
  NowPlaying.stop();
  clearTimeout(stallTimer);
  if (hls) { hls.destroy(); hls = null; }
  if (mse) { mse.destroy(); mse = null; }
  nativeFail = null;
  engine = '';
  setRate(1);
  audio.removeAttribute('src');
  audio.load();
}
function kindOf(url) {
  const p = url.split(/[?#]/)[0].toLowerCase();
  if (p.endsWith('.m3u8')) return 'hls';
  if (/\.(pls|m3u|asx|xspf)$/.test(p)) return 'playlist';
  return '';
}
// A playlist file that points at the stream: read it (when the server allows) to get the real URL.
async function resolvePlaylist(url) {
  try {
    const r = await timed(url, 8000);
    const text = await r.res.text();
    r.abort();
    if (text.includes('#EXT-X-')) return { url, kind: 'hls' };
    const next = firstStreamIn(text, r.res.url || url);
    return next ? { url: next, kind: kindOf(next) === 'hls' ? 'hls' : 'native' } : null;
  } catch {
    return null;
  }
}
function hlsMessage(d) {
  const code = d.response?.code;
  if (d.details === 'manifestLoadError') return code ? `Server returned HTTP ${code}` : 'Server is offline or blocks web players';
  if (d.details === 'manifestLoadTimeOut') return 'Server took too long to answer';
  if (d.details === 'manifestParsingError') return 'Not a valid stream';
  if (/^frag|^level/.test(d.details)) return 'Audio data failed to load';
  return d.details || 'Playback error';
}
const hasBackup = () => session && session.idx < session.order.length - 1;

function playStation(st, startUrl) {
  cancelSkip();
  if (!autoSkipping) autoSkips = 0; // you chose this station: start a fresh run of skips
  leaveSession();
  teardown();
  S.current = st;
  S.ui.lastKey = st.key;
  saveUi();
  let order = orderedSources(st);
  if (startUrl) order = [order.find(s => s.url === startUrl), ...order.filter(s => s.url !== startUrl)].filter(Boolean);
  session = { st, order, idx: -1, retries: 0 };
  session.log = PlayLog.session({ station: st.name, key: st.key, links: order.length });
  scheduleRender();
  setMediaSession(st);
  nextSource();
}

function nextSource() {
  const s = session;
  if (!s || s.idx + 1 >= s.order.length) return false;
  s.idx++;
  teardown();
  const token = ++playToken;
  const src = s.order[s.idx];
  if (s.url !== src.url) s.relayTried = false; // a new link gets its own relay attempt
  Object.assign(s, { url: src.url, t0: performance.now(), started: false, failed: false, recorded: false, stalls: 0, token, pausedAt: 0, behindMs: 0 });
  renderNow();
  Radio.setState('tuning');
  showNote('<div class="spinner"></div>' + (s.reconnecting ? `Signal lost — reconnecting (${s.retries}/${RETRY_DELAYS.length})…`
    : s.relayNow ? 'Direct link failed — trying through the relay…' : s.idx ? `Trying backup link ${s.idx + 1} of ${s.order.length}…` : 'Tuning…'));
  clearTimeout(startTimer);
  startTimer = setTimeout(() => onTimeout(token), S.settings.timeoutSec * 1000);
  const h = S.health.get(src.url);
  // Through the relay when the test said the browser can't take this link directly, or the direct try just failed.
  const useRelay = !!RELAY && (s.relayNow || (!s.relayTried && !!h?.relay));
  PlayLog.ev('link', { url: src.url, n: s.idx + 1, of: s.order.length, kbps: linkKbps(src) || undefined, relay: useRelay, reconnect: !!s.reconnecting, retry: s.retries || undefined });
  (async () => {
    let target = effectiveUrl(h?.probe?.resolved || src.url);
    let kind = h?.kind || (src.hls ? 'hls' : kindOf(target));
    if (kind === 'playlist' || (!h?.probe?.resolved && kindOf(target) === 'playlist')) {
      const r = await resolvePlaylist(target);
      if (r) { target = effectiveUrl(r.url); kind = r.kind; } else kind = 'native';
    }
    if (kind === 'hls' && !audio.canPlayType('application/vnd.apple.mpegurl')) await loadLib('hls').catch(() => {});
    if (token !== playToken) return;
    s.kind = kind;
    s.relay = useRelay && kind !== 'hls';
    if (s.relay) target = relayUrl(target);
    s.target = target; // the URL actually playing, for the now-playing look-ups
    startEngine(kind, target, token);
  })();
  return true;
}

function startEngine(kind, url, token) {
  const fail = msg => { if (token === playToken) onPlayFail(msg); };
  // Safari plays HLS itself; everywhere else hls.js does it.
  if (kind === 'hls' && !audio.canPlayType('application/vnd.apple.mpegurl')) {
    if (!(window.Hls && Hls.isSupported())) return fail('This browser can’t play HLS streams');
    engine = 'hls';
    PlayLog.ev('engine', { engine: 'hls.js' });
    // A deeper buffer and more patient retries: a slow or failed segment is fetched again instead of cutting the sound.
    hls = new Hls({
      enableWorker: true, lowLatencyMode: false,
      liveSyncDurationCount: 5, liveMaxLatencyDurationCount: 12, // sit 5 segments behind live; only jump ahead when 12 behind
      maxBufferLength: 60, maxMaxBufferLength: 120, backBufferLength: 30,
      manifestLoadingTimeOut: 10000, manifestLoadingMaxRetry: 3,
      levelLoadingTimeOut: 10000, levelLoadingMaxRetry: 6,
      fragLoadingTimeOut: 20000, fragLoadingMaxRetry: 8, fragLoadingRetryDelay: 500,
      nudgeMaxRetry: 10,
    });
    let recovered = false;
    hls.on(Hls.Events.ERROR, (_, d) => {
      if (!d.fatal) return;
      if (d.type === Hls.ErrorTypes.MEDIA_ERROR && !recovered) { recovered = true; hls.recoverMediaError(); return; }
      fail(hlsMessage(d));
    });
    hls.on(Hls.Events.MANIFEST_PARSED, () => audio.play().catch(() => {}));
    hls.loadSource(url);
    hls.attachMedia(audio);
    return;
  }
  if (kind === 'hls') { // Safari's own HLS player buffers by itself
    engine = 'hls';
    PlayLog.ev('engine', { engine: 'hls' });
    nativeFail = fail;
    audio.src = url;
    audio.play().catch(e => { if (e.name === 'NotAllowedError') fail('The browser blocked autoplay. Press play.'); });
    return;
  }
  nativeFail = fail;
  const s = session, h = S.health.get(s.url);
  // Our own buffer when the page can read the stream; otherwise the browser's player.
  if (mseUsable(url, h)) return startMse(url, url, token, fail);
  nativeStart(url, token, IOS ? 'iphone/ipad' : h?.mse === false ? 'buffer failed here before' : 'not mp3/aac or no MSE');
}
/* Buffered playback. When the server doesn't let the page read the stream, the relay can (it adds the
   permission), so the same buffer works through it; if that fails too, the browser's own player plays the link. */
function startMse(url, direct, token, fail) {
  const s = session, viaRelay = url !== direct;
  engine = 'mse';
  mse = mseStream(url, {
    onFatal: msg => fail(msg),
    onLost: () => { if (token === playToken) { s.netLost = Date.now(); dropped(s, 'drop'); growBuffer(); } },
    onRecovered: info => {
      if (token !== playToken) return;
      s.netLost = 0;
      s.quietReconnects = (s.quietReconnects || 0) + 1;
      PlayLog.ev('reconnected', info);
    },
  });
  mse.start().then(res => {
    if (token !== playToken) return;
    const hh = H(s.url);
    if (res === true) {
      if (hh.mse !== true) { hh.mse = true; saveH(hh); } // remembered: next time go straight to the right player
      if (viaRelay) { s.relay = true; s.target = url; }
      PlayLog.ev('engine', { engine: 'buffered', relay: !!s.relay });
      return cushion(token);
    }
    mse.destroy(); mse = null;
    if (res === 'blocked' && !viaRelay && RELAY && !isRelayed(url) && s.kind !== 'hls') {
      PlayLog.ev('mse-off', { why: res, next: 'relay' });
      return startMse(relayUrl(url), direct, token, fail);
    }
    if (res !== 'gone') { hh.mse = false; hh.mseAt = Date.now(); saveH(hh); }
    PlayLog.ev('mse-off', { why: res, relay: viaRelay || undefined });
    nativeStart(direct, token, 'buffer: ' + res);
  });
}
function nativeStart(url, token, why = '') {
  engine = 'native';
  PlayLog.ev('engine', { engine: 'browser', relay: isRelayed(url) || undefined, why: why || undefined });
  audio.preload = 'auto'; // let the browser download ahead while we wait for the cushion
  audio.src = url;
  cushion(token);
}
// Start playing once a few seconds are buffered (the cushion that rides out small network gaps).
function cushion(token) {
  const s = session;
  if (!s || token !== playToken) return;
  const full = Math.max(0, Number(S.settings.bufferSec) || 0);
  const want = s.reconnecting || s.started ? Math.min(full, RECONNECT_CUSHION) : full;
  const go = () => {
    if (token !== playToken) return;
    PlayLog.ev('cushion', { want });
    audio.play().catch(e => {
      if (token !== playToken || e.name !== 'NotAllowedError') return;
      // Some browsers only start sound right after a tap: keep the buffer filling and ask for one.
      s.pausedAt = Date.now();
      Radio.setState('paused');
      showNote('Tap ▶ to start listening');
      toast('Tap ▶ to start listening');
    });
  };
  if (!want) return go();
  let shown = -1, best = 0, grewAt = performance.now();
  const tick = () => {
    if (token !== playToken || session !== s) return;
    const ahead = bufferedAhead(), now = performance.now();
    if (ahead > 0 && !s.readyAt) s.readyAt = now; // the server answered: the start timeout no longer applies
    if (ahead > best + 0.2) { best = ahead; grewAt = now; }
    // Enough buffered; or it stopped growing (some browsers don't download ahead while waiting); or waited long enough.
    // (The browser's own player often holds only ~2 s while paused, so it gets a shorter wait.)
    const stuck = engine === 'native' ? 1000 : 2500;
    if (ahead >= want || (s.readyAt && (now - grewAt > stuck || now - s.readyAt > (want + 4) * 1000))) return go();
    const sec = Math.floor(ahead);
    if (sec !== shown) { shown = sec; showNote(`<div class="spinner"></div>Filling the buffer… ${sec} of ${want} s`); }
    setTimeout(tick, 200);
  };
  tick();
}

function recordFail(s, msg, countPlay) {
  const h = H(s.url);
  if (countPlay) h.plays++;
  h.fails++;
  h.lastResult = 'fail';
  h.lastNote = msg;
  h.lastPlay = Date.now();
  s.recorded = true;
  saveH(h);
}
function onTimeout(token) {
  const s = session;
  if (token !== playToken || !s || s.started || s.failed) return;
  if (s.readyAt) return; // audio is arriving and the cushion is filling
  if (s.reconnecting) return onPlayFail(`didn’t reconnect within ${S.settings.timeoutSec}s`);
  if (RELAY && !s.relay && !s.relayTried && s.kind !== 'hls') return onPlayFail(`didn’t start within ${S.settings.timeoutSec}s`);
  if (hasBackup()) {
    s.failed = true;
    recordFail(s, `didn’t start within ${S.settings.timeoutSec}s`, true);
    nextSource();
    return;
  }
  if (S.settings.autoSkip) return onPlayFail(`Didn’t start within ${S.settings.timeoutSec}s`);
  showNote(`<b>⏳ Still tuning after ${S.settings.timeoutSec}s</b><div class="muted">This station is slow or off air right now.</div>`);
}
function onPlayFail(msg) {
  const s = session;
  if (!s || s.failed) return;
  s.failed = true;
  clearTimeout(startTimer);
  clearTimeout(stallTimer);
  PlayLog.ev('fail', { msg, started: !!s.started, reconnecting: !!s.reconnecting });
  // It was playing and dropped (or a reconnect attempt failed): reconnect the same link quietly a few times.
  if ((s.started || s.reconnecting) && s.retries < RETRY_DELAYS.length) {
    let lighter = null;
    if (s.started) {
      const h = H(s.url); h.stalls++; h.lastNote = msg; saveH(h);
      growBuffer();
      dropped(s, 'cut', false);
      if ((s.drops?.length || 0) >= LIGHTER_AFTER) lighter = preferLighter(s); // it keeps dropping: reconnect on a lighter link
      if (lighter) { s.drops = []; toast(`Dropping out a lot: switching to a lighter ${linkKbps(lighter)} kbps link`); }
    }
    teardown();
    s.reconnecting = true;
    s.retries++;
    Radio.setState('tuning');
    showNote(`<div class="spinner"></div>Signal lost — reconnecting (${s.retries}/${RETRY_DELAYS.length})…<div class="muted">${esc(msg)}</div>`);
    const tok = s.token;
    setTimeout(() => { if (session === s && s.token === tok) { if (!lighter) s.idx--; nextSource(); } }, RETRY_DELAYS[s.retries - 1]);
    return;
  }
  if (!s.started && !s.reconnecting && RELAY && !s.relay && !s.relayTried && s.kind !== 'hls') {
    s.relayTried = true;
    s.relayNow = true;
    s.idx--;
    nextSource();
    s.relayNow = false;
    return;
  }
  recordFail(s, msg, !s.started);
  if (s.reconnecting && (s.drops?.length || 0) >= 2) preferLighter(s); // it keeps dropping: a lighter link next
  s.reconnecting = false;
  teardown();
  Radio.setState('nosignal');
  if (!s.started && nextSource()) return; // a backup link takes over
  const tried = s.order.length > 1 ? ` Tried all ${s.order.length} of its links.` : '';
  S.failNote = plainFail(msg) + tried;
  if (S.settings.autoSkip && !s.started) {
    if (autoSkips >= AUTO_SKIP_MAX) {
      autoSkips = 0;
      showNote(`${S.failNote} Stopped skipping: ${AUTO_SKIP_MAX} stations in a row didn’t play. Check your connection, or pick another station.`);
      return;
    }
    // Move on by itself after a moment; the screen offers "Stay" until then.
    showNote(`${S.failNote} Trying the next station…`);
    const name = s.st.name;
    S.skipPending = setTimeout(() => {
      S.skipPending = 0;
      if (s.token !== playToken) return;
      autoSkips++;
      toast(`Skipped ${name}: it isn’t playing right now`);
      autoSkipping = true;
      try { step(1, true); } finally { autoSkipping = false; }
    }, AUTO_SKIP_DELAY);
    scheduleRender();
    return;
  }
  showNote(S.failNote);
}
// Skipping a station that won't play: at most AUTO_SKIP_MAX in a row, each after AUTO_SKIP_DELAY ms.
const AUTO_SKIP_MAX = 5, AUTO_SKIP_DELAY = 3000;
let autoSkips = 0, autoSkipping = false;
function cancelSkip() {
  if (!S.skipPending) return false;
  clearTimeout(S.skipPending);
  S.skipPending = 0;
  scheduleRender();
  return true;
}
// "Stay": keep this station on screen (with Retry) instead of skipping it.
function stayOnStation() {
  if (cancelSkip()) showNote(S.failNote || 'This station isn’t playing right now.');
}
// Why a station didn't play, in plain words (the technical reason stays in the test history).
function plainFail(msg) {
  const m = String(msg || '').toLowerCase();
  if (/format|decode|not supported|no supported/.test(m)) return 'This station is off air, or uses a format this browser can’t play.';
  if (/didn.t (start|reconnect)/.test(m)) return `This station didn’t answer within ${S.settings.timeoutSec} seconds. It may be off air.`;
  if (/network|fetch|http|cors|blocked|mixed/.test(m)) return 'Couldn’t reach this station’s server. It may be down, or blocking web players.';
  if (/ended|hung up|closed/.test(m)) return 'The station’s server stopped the stream.';
  return 'This station isn’t playing right now.';
}
function leaveSession() {
  const s = session;
  if (!s) return;
  clearTimeout(startTimer);
  const waited = performance.now() - s.t0;
  addListened(s, true);
  PlayLog.ev('end');
  if (s.url && !s.started && !s.recorded && !s.reconnecting && waited >= S.settings.slowStartSec * 1000) {
    recordFail(s, `didn’t start after ${Math.round(waited / 1000)}s`, true);
  }
  session = null;
}

/* Power / pause / live. Stop disconnects. Pause keeps the connection and resumes where you left off
   (a little behind the broadcast); after a long pause, or with ● LIVE, it reconnects at the live point. */
function stopPlayback() {
  if (session) PlayLog.ev('stop');
  leaveSession();
  playToken++;
  teardown();
  clearNote();
  Radio.setState('stopped');
}
function togglePlay() {
  if (session && Radio.state !== 'stopped' && Radio.state !== 'nosignal') return stopPlayback();
  const st = S.current || S.filtered[0];
  if (st) playStation(st);
}
function pausePlayback() {
  const s = session;
  if (!s) return;
  if (!s.started) return stopPlayback(); // still tuning: nothing to pause
  PlayLog.ev('pause');
  audio.pause();
  s.pausedAt = Date.now();
  clearTimeout(stallTimer);
  NowPlaying.stop();
  clearNote();
  Radio.setState('paused');
}
function resumePlayback() {
  const s = session;
  if (!s) return togglePlay();
  const away = Date.now() - (s.pausedAt || Date.now());
  s.pausedAt = 0;
  PlayLog.ev('resume', { away });
  if (away > 60000) return goLive(); // live servers don't hold that much: start fresh at the live point
  s.behindMs = (s.behindMs || 0) + away;
  audio.play().then(() => NowPlaying.start(s)).catch(() => goLive());
}
function togglePause() {
  if (Radio.state === 'paused') return resumePlayback();
  if (PLAYING_STATES.includes(Radio.state) && session) return pausePlayback();
  togglePlay();
}
function goLive() {
  const s = session;
  if (!s && !S.current) return;
  playStation(s ? s.st : S.current, s?.url);
}

audio.addEventListener('playing', () => {
  const s = session;
  if (!s || s.token !== playToken) return;
  clearTimeout(stallTimer);
  clearNote();
  PlayLog.ev('playing', s.started ? {} : { startMs: Math.round((s.readyAt || performance.now()) - s.t0), reconnect: !!s.reconnecting || undefined });
  Radio.setState('live');
  if (s.started) return; // recovered from buffering, or resumed after a pause
  s.started = true;
  autoSkips = 0;
  s.liveAt = s.reconnecting ? s.liveAt || Date.now() : Date.now();
  if (s.reconnecting) {
    s.reconnecting = false;
    const tok = s.token;
    setTimeout(() => { if (session === s && s.token === tok) s.retries = 0; }, 60000); // stayed up a minute: allow fresh retries later
  }
  addRecent(s.st);
  NowPlaying.start(s);
  clearTimeout(startTimer);
  const ms = (s.readyAt || performance.now()) - s.t0; // time to answer, not counting the cushion we chose to wait for
  const h = H(s.url);
  const n = h.ok + h.slow;
  h.avgStartMs = Math.round((h.avgStartMs * n + ms) / (n + 1));
  h.lastStartMs = Math.round(ms);
  h.plays++;
  h.lastPlay = Date.now();
  if (ms > S.settings.slowStartSec * 1000) { h.slow++; h.lastResult = 'slow'; }
  else { h.ok++; h.lastResult = 'ok'; lightUp(s.st); }
  h.relay = !!s.relay; // next time, go straight through the relay (or straight to the server) like this time
  s.recorded = true;
  saveH(h);
  if (s.relay) h.lastNote = 'Plays through the relay';
  // Radio Browser ranks stations by listens; tell it about this one (its API asks clients to).
  const uuid = s.order[s.idx]?.uuid;
  if (uuid && RB.base) fetch(`${RB.base}/json/url/${uuid}`).catch(() => {});
  const i = S.filtered.findIndex(c => c.key === s.st.key);
  const next = S.filtered[i + 1];
  if (next) preconnect(orderedSources(next)[0].url);
});
audio.addEventListener('waiting', () => {
  const s = session;
  if (!s?.started || s.token !== playToken || s.failed || Radio.state === 'paused') return;
  Radio.setState('buffering');
  s.stalls++;
  dropped(s, 'stall');
  growBuffer();
  clearTimeout(stallTimer);
  const tok = s.token;
  stallTimer = setTimeout(() => { if (session === s && s.token === tok && Radio.state === 'buffering') onPlayFail('Stream stalled'); }, STALL_LIMIT);
  if (s.stalls === 3) {
    const h = H(s.url);
    h.stalls++;
    h.lastResult = 'stall';
    h.lastPlay = Date.now();
    saveH(h);
  }
  if (s.stalls >= 3) {
    showNote('<div class="spinner"></div>Dropping out again… this link keeps stalling.');
  } else {
    showNote('<div class="spinner"></div>Buffering…');
  }
});
// Paused from outside (headset button, phone call, OS media controls): show it as paused.
audio.addEventListener('pause', () => {
  const s = session;
  if (s?.started && !s.failed && audio.currentSrc && Radio.state !== 'paused') { s.pausedAt = Date.now(); NowPlaying.stop(); Radio.setState('paused'); }
});
audio.addEventListener('error', () => {
  if (!audio.error || !nativeFail) return;
  const s = session;
  // Our buffer couldn't decode it: remember, and let the browser's own player try the same link.
  PlayLog.ev('error', { code: audio.error.code, engine });
  if (engine === 'mse' && s && !s.started) {
    const h = H(s.url); h.mse = false; h.mseAt = Date.now(); saveH(h);
    const tok = playToken, url = s.target;
    if (mse) { mse.destroy(); mse = null; }
    return nativeStart(url, tok, 'buffer: decode error');
  }
  if (engine !== 'native' && engine !== 'mse') return;
  const why = ['', 'aborted', 'network error', 'decode error', 'offline, or a format this browser can’t play'][audio.error.code] || 'error';
  nativeFail(`Browser couldn’t play it (${why})`);
});
// A live stream "ending" means the server hung up.
audio.addEventListener('ended', () => { if (session?.started && session.token === playToken) onPlayFail('The server ended the stream'); });
window.addEventListener('pagehide', leaveSession);

function step(dir, skipBad = false) {
  const list = S.filtered;
  if (!list.length) return;
  let i = S.current ? list.findIndex(c => c.key === S.current.key) : -1;
  if (i < 0 && dir < 0) i = 0;
  for (let n = 0; n < list.length; n++) {
    i = (i + dir + list.length) % list.length;
    if (!skipBad || !isBadCls(stationStatus(list[i]).cls)) return playStation(list[i]);
  }
  toast('No working stations left in this list');
}

// Lock-screen / headset controls on phones and laptops: the song when we know it, else the station.
function setMediaSession(st) {
  if (!('mediaSession' in navigator)) return;
  const np = NowPlaying.current(st);
  const art = np?.art || st.logo;
  try {
    navigator.mediaSession.metadata = new MediaMetadata(np
      ? { title: np.title || np.text, artist: np.artist || st.name, album: np.artist ? st.name : 'radio.sala.company', artwork: art ? [{ src: art, sizes: '256x256' }] : [] }
      : { title: st.name, artist: [countryName(st.country || ''), groupLabel(st)].filter(x => x && x.length > 1).join(' · '), album: 'radio.sala.company',
          artwork: st.logo ? [{ src: st.logo, sizes: '256x256' }] : [] });
  } catch { /* old browser */ }
}
if ('mediaSession' in navigator) {
  const ms = navigator.mediaSession;
  const on = (a, fn) => { try { ms.setActionHandler(a, fn); } catch { /* unsupported action */ } };
  on('play', () => (Radio.state === 'paused' ? resumePlayback() : Radio.state !== 'live' && togglePlay()));
  on('pause', pausePlayback);
  on('stop', stopPlayback);
  on('nexttrack', () => skipStation(1));
  on('previoustrack', () => skipStation(-1));
}

// What's happening with the stream in words ("Trying backup link 2 of 3…"): the screen shows it under the status.
function showNote(html) {
  const text = new DOMParser().parseFromString(html.replace(/<[^>]+>/g, ' '), 'text/html').body.textContent;
  S.note = text.replace(/\s+/g, ' ').trim();
  scheduleRender();
}
function clearNote() { S.note = ''; scheduleRender(); }

/* Buffer watch: once a second while playing, show how much is buffered and, when the cushion keeps
   shrinking (the link can't keep up, or its connection is down), move to the next link before the sound stops. */
setInterval(() => {
  const s = session;
  if (!s?.started || s.token !== playToken || Radio.state !== 'live') { if (S.buffered != null) { S.buffered = null; S.filling = 0; scheduleRender(); } return; }
  const ahead = bufferedAhead();
  const shown = Math.floor(ahead);
  if (shown !== S.buffered) { S.buffered = shown; scheduleRender(); }
  s.listened = (s.listened || 0) + 1;
  if (s.listened >= 60) addListened(s);
  (s.trend ||= []).push(ahead);
  if (s.trend.length > 12) s.trend.shift();
  const shrinking = s.trend.length >= 10 && s.trend[0] - ahead > 2; // lost over 2 s of cushion in 10 s
  if (shrinking) growBuffer();
  // Grow toward the goal by playing 5 % slower (3 % when close); give up for now if the buffer doesn't grow
  // for 30 s (some players won't hold more), and try again at the next trouble spell.
  const goal = bufferGoal();
  if (!s.fillStuck && goal > 0 && ahead < goal - 0.5) {
    if (!growing()) { s.fillBest = ahead; s.fillAt = Date.now(); }
    if (ahead > (s.fillBest || 0) + 0.5) { s.fillBest = ahead; s.fillAt = Date.now(); }
    if (Date.now() - (s.fillAt || 0) > 30000) { s.fillStuck = true; setRate(1); }
    else setRate(goal - ahead > FAST_GAP ? GROW_FAST : GROW_RATE);
  } else if (growing() && (ahead >= goal || s.fillStuck)) setRate(1);
  S.filling = growing() ? goal : 0;
  if (engine === 'mse' && mse?.kbps && s.listened === 30) { const h = H(s.url); if (h.kbps !== mse.kbps) { h.kbps = mse.kbps; saveH(h); } }
  const down = engine === 'mse' && mse?.reconnecting && s.netLost && Date.now() - s.netLost > 2000;
  if (ahead < LOW_WATER && (shrinking || down) && hasBackup() && !s.switching && Date.now() - (s.switchedAt || 0) > SWITCH_GAP) switchEarly(s);
}, 1000);

// Count listening time on this link (for how often it drops out), once a minute and when the session ends.
function addListened(s, end = false) {
  const sec = s.listened || 0;
  if (!sec || (!end && sec < 60)) return;
  s.listened = 0;
  PlayLog.ev('listened', { sec });
  const h = H(s.url);
  h.listenMs = (h.listenMs || 0) + sec * 1000;
  if (h.listenMs > 3 * 3600e3) { h.listenMs /= 2; h.drops = Math.floor((h.drops || 0) / 2); } // recent listening counts most
  saveH(h);
}

async function switchEarly(s, why = 'low buffer') {
  s.switching = true;
  s.switchedAt = Date.now();
  addListened(s, true);
  const h = H(s.url);
  h.stalls++;
  h.lastNote = why === 'lighter' ? 'Dropped out often; switched to a lighter link' : 'Couldn’t keep the buffer filled; switched to a backup link';
  saveH(h);
  if (why !== 'lighter' && (s.drops?.length || 0) >= 2) preferLighter(s);
  const next = s.order[s.idx + 1], hn = S.health.get(next.url);
  let target = effectiveUrl(hn?.probe?.resolved || next.url);
  // Buffered playback can hand over without a gap: the backup's audio follows on from what's buffered.
  if (engine === 'mse' && mse && !next.hls && !['hls', 'playlist'].includes(kindOf(target))) {
    if (hn?.relay && RELAY) target = relayUrl(target);
    if (why !== 'lighter') toast('Weak signal: switching to a backup link');
    let ok = await mse.handover(target);
    // A backup server that doesn't let the page read it can still hand over through the relay.
    if (!ok && session === s && RELAY && !isRelayed(target)) { target = relayUrl(target); ok = await mse.handover(target); }
    PlayLog.ev('switch', { why, to: next.url, handover: ok });
    if (ok) {
      if (session !== s) return;
      s.idx++; s.url = next.url; s.target = target; s.relay = !!(RELAY && target.startsWith(RELAY));
      s.trend = []; s.netLost = 0; s.switching = false; s.drops = [];
      NowPlaying.stop(); NowPlaying.start(s);
      scheduleRender();
      return;
    }
    if (session !== s) return;
  }
  // Otherwise reconnect on the backup link now, rather than waiting for the sound to stop.
  if (!(engine === 'mse' && mse)) PlayLog.ev('switch', { why, to: next.url, handover: false });
  s.switching = false;
  if (bufferedAhead() > 1.5 && engine === 'mse') return; // handover failed but audio is still flowing: keep listening
  s.reconnecting = true;
  s.retries = 0;
  s.trend = [];
  nextSource();
}