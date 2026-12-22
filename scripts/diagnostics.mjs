// Collects the anonymous playback summaries that listeners' browsers post to the ntfy.sh channel
// (js/playlog.js) into diagnostics/ in the repository, and rebuilds the overall summary.
//   diagnostics/sessions-YYYY-MM.jsonl  one anonymous session per line (no station, link or time of day)
//   diagnostics/summary.json            totals overall and for the last 30 days, by engine, browser, OS, network…
//   diagnostics/README.md               the same as readable tables
// Run by .github/workflows/diagnostics.yml every few hours (ntfy.sh keeps messages for about 12 hours).
// Usage: node scripts/diagnostics.mjs [--file messages.ndjson]   (a file instead of ntfy.sh, for testing)
import fs from 'node:fs';
import path from 'node:path';

const TOPIC = 'https://ntfy.sh/sala-radio-playback-stats-k4w8p3';
const DIR = 'diagnostics';
const fileArg = process.argv.indexOf('--file');

// Only these fields are kept, with these types; anything else in a message is dropped.
const ENUMS = {
  engine: ['buffered', 'browser', 'hls', 'hls.js', ''],
  browser: ['Chrome', 'Edge', 'Opera', 'Samsung', 'Firefox', 'Safari', 'Other'],
  os: ['iOS', 'iPadOS', 'Android', 'Windows', 'macOS', 'ChromeOS', 'Linux', 'Other'],
  net: ['slow-2g', '2g', '3g', '4g', 'wifi', 'cellular', 'ethernet', 'bluetooth', 'wimax', 'other', 'none', 'unknown', ''],
  fail: ['stalled', 'timeout', 'format', 'ended', 'network', 'other', ''],
  why: ['blocked', 'http', 'format', 'decode error', 'iphone/ipad', 'buffer failed here before', 'not mp3/aac or no MSE', ''],
};
const NUMS = { ver: 1000, buffer: 60, links: 50, tries: 100, kbps: 2000, startMs: 120000, listenSec: 86400, silenceSec: 86400, stalls: 1e4, drops: 1e4,
  cuts: 1e4, reconnects: 1e4, found: 1e4, estimated: 1e4, gap: 1e4, none: 1e4, switches: 1e4, lighter: 1e4, fails: 1e3, maxGoal: 120, hidden: 1e4, offline: 1e4 };
const BOOLS = ['relay', 'started', 'slowed', 'phone'];

function clean(raw) {
  if (!raw || raw.v !== 1 || !/^\d{4}-\d{2}-\d{2}$/.test(raw.day || '')) return null;
  const r = { day: raw.day };
  for (const [k, ok] of Object.entries(ENUMS)) r[k] = ok.includes(raw[k]) ? raw[k] : ok.includes('other') ? 'other' : '';
  for (const [k, max] of Object.entries(NUMS)) { const n = Number(raw[k]); r[k] = Number.isFinite(n) ? Math.min(max, Math.max(0, Math.round(n))) : 0; }
  for (const k of BOOLS) r[k] = raw[k] === true;
  return r;
}

async function fetchMessages() {
  if (fileArg > 0) return fs.readFileSync(process.argv[fileArg + 1], 'utf8');
  const res = await fetch(`${TOPIC}/json?poll=1&since=all`, { headers: { 'User-Agent': 'radio.sala.company diagnostics' } });
  if (!res.ok) throw new Error(`ntfy.sh answered ${res.status}`);
  return res.text();
}

const monthFile = day => path.join(DIR, `sessions-${day.slice(0, 7)}.jsonl`);
function readAll() {
  if (!fs.existsSync(DIR)) return [];
  return fs.readdirSync(DIR).filter(f => /^sessions-\d{4}-\d{2}\.jsonl$/.test(f)).sort()
    .flatMap(f => fs.readFileSync(path.join(DIR, f), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)));
}

// Totals for a set of sessions: rates per hour of listening, so busy and quiet groups compare fairly.
function totals(list) {
  const t = { sessions: list.length, played: 0, failed: 0, listenHours: 0, silenceSec: 0, stalls: 0, drops: 0, reconnects: 0, found: 0, estimated: 0, gap: 0, none: 0, switches: 0, lighter: 0, startMs: 0 };
  for (const r of list) {
    if (r.started) { t.played++; t.startMs += r.startMs; } else t.failed++;
    t.listenHours += r.listenSec / 3600;
    for (const k of ['silenceSec', 'stalls', 'drops', 'reconnects', 'found', 'estimated', 'gap', 'none', 'switches', 'lighter']) t[k] += r[k];
  }
  const h = t.listenHours || 1;
  return {
    sessions: t.sessions, played: t.played, failedToStart: t.failed, listenHours: +t.listenHours.toFixed(1),
    avgStartSec: t.played ? +(t.startMs / t.played / 1000).toFixed(1) : 0,
    silenceSecPerHour: +(t.silenceSec / h).toFixed(1), stallsPerHour: +(t.stalls / h).toFixed(2), dropsPerHour: +(t.drops / h).toFixed(2),
    reconnects: t.reconnects, overlap: { found: t.found, estimated: t.estimated, gap: t.gap, none: t.none },
    switches: t.switches, lighterLinks: t.lighter,
  };
}
const groupBy = (list, key) => Object.fromEntries([...new Set(list.map(key))].sort().map(k => [k || '(unknown)', totals(list.filter(r => key(r) === k))]));
function summarise(all) {
  const cut = new Date(Date.now() - 30 * 86400e3).toISOString().slice(0, 10);
  const recent = all.filter(r => r.day >= cut);
  const by = list => ({
    engine: groupBy(list, r => r.engine + (r.relay ? ' via relay' : '')),
    browser: groupBy(list, r => r.browser),
    os: groupBy(list, r => r.os + (r.phone ? ' (phone)' : '')),
    network: groupBy(list, r => r.net),
    bufferSetting: groupBy(list, r => `${r.buffer} s`),
    bitrate: groupBy(list, r => (r.kbps ? `${r.kbps} kbps` : '')),
    whyNotBuffered: groupBy(list.filter(r => r.engine === 'browser'), r => r.why),
    failure: groupBy(list.filter(r => r.fails), r => r.fail),
    version: groupBy(list, r => (r.ver ? `player v${r.ver}` : '')),
  });
  return { updated: new Date().toISOString(), first: all[0]?.day || null, overall: totals(all), last30Days: { ...totals(recent), by: by(recent) }, allTime: by(all) };
}

function table(title, groups) {
  const rows = Object.entries(groups);
  if (!rows.length) return '';
  const head = `### ${title}\n\n| | Sessions | Hours | Didn't start | Start (s) | Silence s/h | Stalls/h | Drops/h | Reconnects (found / estimated / gap) | Switches |\n|---|---|---|---|---|---|---|---|---|---|\n`;
  return head + rows.map(([k, t]) => `| ${k} | ${t.sessions} | ${t.listenHours} | ${t.failedToStart} | ${t.avgStartSec} | ${t.silenceSecPerHour} | ${t.stallsPerHour} | ${t.dropsPerHour} | ${t.reconnects} (${t.overlap.found} / ${t.overlap.estimated} / ${t.overlap.gap}) | ${t.switches} |`).join('\n') + '\n\n';
}
function readme(s) {
  const o = s.overall, b = s.last30Days.by;
  return `# Playback diagnostics

Anonymous summaries of listening sessions on radio.sala.company, collected to find and fix gaps.
Each line in \`sessions-YYYY-MM.jsonl\` is one session: the day, browser and OS family, network type, how it played
(buffered, browser player or HLS; through the relay or not), minutes played, seconds of silence, stalls, dropped connections,
reconnects and how their overlap was handled, link switches and failures. **No stations, links, times of day, addresses or
anything about the listener.** Listeners can switch it off in Settings. Built by \`scripts/diagnostics.mjs\`; the numbers below
are also in \`summary.json\`.

Updated ${s.updated.slice(0, 16).replace('T', ' ')} UTC · data since ${s.first || '—'}

**All time:** ${o.sessions} sessions, ${o.listenHours} hours played, ${o.failedToStart} didn't start, ${o.silenceSecPerHour} s of silence and ${o.dropsPerHour} dropped connections per hour of listening.

## Last 30 days

${table('By engine', b.engine)}${table('By browser', b.browser)}${table('By system', b.os)}${table('By network', b.network)}${table('By buffer setting', b.bufferSetting)}${table('By bitrate', b.bitrate)}${table('Why the browser player was used', b.whyNotBuffered)}${table('Failures', b.failure)}${table('By version', b.version)}
Silence s/h: seconds of silence (stalls and reconnects) per hour of listening. Reconnects: *found* = the exact overlap was found,
*estimated* = it was estimated from the burst, *gap* = some audio was lost while the connection was down.
`;
}

const text = await fetchMessages();
const all = readAll();
const seen = new Set(all.map(r => r.id));
const add = new Map();
for (const line of text.split('\n')) {
  if (!line.trim()) continue;
  let m;
  try { m = JSON.parse(line); } catch { continue; }
  if (m.event !== 'message' || !m.id || seen.has(m.id) || String(m.message || '').length > 4000) continue;
  let r;
  try { r = clean(JSON.parse(m.message)); } catch { continue; }
  if (!r) continue;
  seen.add(m.id);
  const row = { id: m.id, ...r };
  (add.get(monthFile(r.day)) || add.set(monthFile(r.day), []).get(monthFile(r.day))).push(row);
  all.push(row);
}
const fresh = [...add.values()].reduce((n, r) => n + r.length, 0);
if (!fresh && fs.existsSync(path.join(DIR, 'summary.json'))) { console.log(`No new sessions (${all.length} in all)`); process.exit(0); }
fs.mkdirSync(DIR, { recursive: true });
for (const [file, rows] of add) fs.appendFileSync(file, rows.map(r => JSON.stringify(r)).join('\n') + '\n');
all.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
const summary = summarise(all);
fs.writeFileSync(path.join(DIR, 'summary.json'), JSON.stringify(summary, null, 1) + '\n');
fs.writeFileSync(path.join(DIR, 'README.md'), readme(summary));
console.log(`${fresh} new sessions, ${all.length} in all`);
