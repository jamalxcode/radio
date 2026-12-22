// radio-relay — a pass-through for radio streams that browsers refuse to play directly
// (plain-http streams on an https page, and servers without CORS headers).
// Use: https://radio-relay.<account>.workers.dev/?u=http://station.example/stream
// It only passes audio (and playlist files), only from public hosts, and never caches.
// POST /stats: the site's anonymous playback summaries (js/playlog.js), passed on to the ntfy.sh channel that
// .github/workflows/diagnostics.yml collects. ntfy.sh refuses messages sent straight from web pages, so they come here.

const AUDIO = /^(audio\/|application\/(ogg|octet-stream|x-mpegurl|vnd\.apple\.mpegurl|pls\+xml|x-scpls)|video\/mp2t|text\/plain)/i;
const PRIVATE = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[?::1\]?$|169\.254\.)/i;
// Who may use it: the radio site (and a dev copy on localhost). Browsers send Origin or Referer on fetches;
// the <audio> element sends neither, so a key in the address covers that case.
const SITES = /^https?:\/\/(radio\.sala\.company|localhost(:\d+)?|127\.0\.0\.1(:\d+)?)(\/|$)/i;
const KEY = 'sala-radio';
// Cheap brake on abuse: new streams per address per minute (per Cloudflare location; good enough for a personal site).
const LIMIT = 20;
const hits = new Map();
function tooMany(ip) {
  const now = Date.now();
  const h = hits.get(ip) || [];
  const recent = h.filter(t => now - t < 60000);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > LIMIT;
}
const STATS_TOPIC = 'https://ntfy.sh/sala-radio-playback-stats-k4w8p3';
const STATS_LIMIT = 30; // summaries per address per minute
const statHits = new Map();
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Icy-MetaData, Range',
  'Access-Control-Expose-Headers': 'icy-name, icy-genre, icy-br, icy-metaint, icy-description, icy-url, content-type',
};

export default {
  async fetch(req) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (req.method === 'POST' && new URL(req.url).pathname === '/stats') return stats(req);
    if (req.method !== 'GET' && req.method !== 'HEAD') return reply('Only GET', 405);

    const qs = new URL(req.url).searchParams;
    const u = qs.get('u');
    if (!u) return reply('Give a stream address as ?u=', 400);
    const from = req.headers.get('Origin') || req.headers.get('Referer') || '';
    if (from && !SITES.test(from)) return reply('Not for this site', 403);
    if (qs.get('k') !== KEY) return reply('Missing key', 403);
    const ip = req.headers.get('CF-Connecting-IP') || '';
    if (ip && tooMany(ip)) return reply('Too many streams from your address, try again in a minute', 429);
    let target;
    try { target = new URL(u); } catch { return reply('Bad address', 400); }
    if (!/^https?:$/.test(target.protocol)) return reply('Only http and https', 400);
    if (PRIVATE.test(target.hostname) || /workers\.dev$/i.test(target.hostname) || /^\d+\.\d+\.\d+\.\d+$/.test(target.hostname) && PRIVATE.test(target.hostname)) return reply('Not allowed', 403);

    // Ask the station the way a player would. Icy-MetaData lets song titles through.
    const headers = new Headers({ 'User-Agent': 'radio.sala.company relay', Accept: '*/*' });
    if (req.headers.get('Icy-MetaData')) headers.set('Icy-MetaData', '1');

    let res;
    try {
      res = await fetch(target.toString(), { method: req.method, headers, redirect: 'follow', signal: AbortSignal.timeout(15000), cf: { cacheTtl: 0 } });
    } catch (e) {
      return reply('Station not reachable: ' + (e.name === 'TimeoutError' ? 'timed out' : e.message), 502);
    }
    if (!res.ok) return reply('Station answered ' + res.status, 502);

    const type = res.headers.get('content-type') || 'audio/mpeg';
    if (!AUDIO.test(type)) return reply('Not an audio stream (' + type + ')', 415);

    const out = new Headers(CORS);
    out.set('Content-Type', type);
    out.set('Cache-Control', 'no-store');
    for (const [k, v] of res.headers) if (/^icy-/i.test(k)) out.set(k, v);
    return new Response(req.method === 'HEAD' ? null : res.body, { status: 200, headers: out });
  },
};

// One anonymous session summary from the site: checked for shape and size, then passed on.
async function stats(req) {
  if (!SITES.test(req.headers.get('Origin') || '')) return reply('Not for this site', 403);
  const ip = req.headers.get('CF-Connecting-IP') || '';
  const now = Date.now(), recent = (statHits.get(ip) || []).filter(t => now - t < 60000);
  recent.push(now);
  statHits.set(ip, recent);
  if (statHits.size > 5000) statHits.clear();
  if (recent.length > STATS_LIMIT) return reply('Too many', 429);
  const text = await req.text();
  if (text.length > 3000) return reply('Too big', 413);
  let data;
  try { data = JSON.parse(text); } catch { return reply('Not JSON', 400); }
  if (!data || data.v !== 1 || typeof data.day !== 'string') return reply('Not a summary', 400);
  try {
    const res = await fetch(STATS_TOPIC, { method: 'POST', body: text, headers: { 'User-Agent': 'radio.sala.company relay' } });
    return reply(res.ok ? 'ok' : 'ntfy.sh answered ' + res.status, res.ok ? 200 : 502);
  } catch {
    return reply('ntfy.sh not reachable', 502);
  }
}

function reply(text, status) {
  return new Response(text, { status, headers: { ...CORS, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}
