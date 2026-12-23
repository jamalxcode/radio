// Builds lists/collections/<id>.m3u from regional and themed station lists on GitHub (added 2026-12-23),
// and lists/collections/groups.json, which scripts/curated.mjs adds to the "Curated collections" catalogue.
// Several sources are JSON or plain text, so every list is converted to one M3U format here: the station's
// name, logo, country, group and all of its links (extra links become backup links in the player).
// The converted files are committed as a fallback and rebuilt by the daily deploy; a source that fails keeps
// its committed copy. Run from the repository root:  node scripts/collections.mjs
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const UA = { 'user-agent': 'radio.sala.company collections' };
const RAW = (repo, branch, file) => `https://raw.githubusercontent.com/${repo}/${branch}/${file.split('/').map(encodeURIComponent).join('/')}`;
const get = async (url) => { const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(60_000) }); if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`); return r.text(); };
const DIR = 'lists/collections';
const clean = (s) => String(s ?? '').replace(/[\r\n"]+/g, ' ').replace(/\s+/g, ' ').trim();
const isUrl = (u) => /^https?:\/\/\S+$/i.test(String(u || '').trim());

// Read an M3U into { name, attrs, urls } (consecutive entries with the same name stay separate; the app merges them).
function readM3U(text, keep = () => true) {
  const out = [];
  let inf = null;
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.trim();
    if (/^#EXTINF/i.test(l)) {
      const c = l.lastIndexOf(',');
      const attrs = Object.fromEntries([...l.slice(0, c).matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1].toLowerCase(), m[2]]));
      inf = { name: clean(l.slice(c + 1)) || clean(attrs['tvg-name']), attrs };
    } else if (isUrl(l)) {
      const e = inf || { name: '', attrs: {} };
      if (keep(e)) out.push({ name: e.name || l.split('/').pop(), logo: e.attrs['tvg-logo'], country: e.attrs['tvg-country'], group: e.attrs['group-title'], lang: e.attrs['tvg-language'], urls: [l] });
      inf = null;
    }
  }
  return out;
}
// Write stations as M3U: one entry per link, all under the station's name.
function writeM3U(stations, defaults = {}) {
  const lines = ['#EXTM3U'];
  const seen = new Set();
  let count = 0;
  for (const s of stations) {
    const urls = [...new Set(s.urls.filter(isUrl).map((u) => u.trim()))].filter((u) => !seen.has(u));
    if (!urls.length || !clean(s.name)) continue;
    count++;
    const a = [];
    const logo = clean(s.logo), country = clean(s.country || defaults.country).toUpperCase().slice(0, 2), group = clean(s.group || defaults.group), lang = clean(s.lang || defaults.lang);
    if (logo && isUrl(logo)) a.push(`tvg-logo="${logo}"`);
    if (country) a.push(`tvg-country="${country}"`);
    if (lang) a.push(`tvg-language="${lang}"`);
    if (group) a.push(`group-title="${group}"`);
    for (const u of urls) { seen.add(u); lines.push(`#EXTINF:-1 ${a.join(' ')},${clean(s.name)}`, u); }
  }
  return { text: lines.join('\n') + '\n', count };
}
const title = (s) => clean(s).replace(/(^|[\s-])\w/g, (c) => c.toUpperCase());

// Each source: where it lives, how to read it, and how it shows in the catalogue.
const SOURCES = [
  { id: 'pt', repo: 'LITUATUI/M3UPT', name: 'Portugal · official radio (M3UPT)', country: 'PT', lang: 'Portuguese',
    blurb: 'The public and official Portuguese stations from M3UPT (RTP Antena 1, 2 and 3, Renascença, Rádio Comercial, TSF and regional ones), many as HLS. Updated almost daily.',
    read: async () => readM3U(await get(RAW('LITUATUI/M3UPT', 'main', 'M3U/M3UPT.m3u')), (e) => e.attrs['group-title'] === 'Rádios').map((s) => ({ ...s, group: 'Rádios' })) },
  { id: 'bbc', repo: 'guidcruncher/radio-streams', name: 'BBC and more · HLS streams', country: 'GB', lang: 'English',
    blurb: 'BBC national, local and World Service radio as HLS streams with logos, plus a few others. Some BBC stations only play in the UK.',
    read: async () => [...readM3U(await get(RAW('guidcruncher/radio-streams', 'main', 'bbc-radio/streams.m3u')), () => true).map((s) => ({ ...s, group: 'BBC' })),
      ...readM3U(await get(RAW('guidcruncher/radio-streams', 'main', 'misc/streams.m3u'))).map((s) => ({ ...s, group: 'More', country: '' }))] },
  { id: 'cn', repo: 'fanmingming/live', name: 'China · FM radio', country: 'CN', lang: 'Chinese',
    blurb: 'About 770 Chinese radio stations (national CNR channels and every province) with logos, updated daily. Most links go through radio.0472.org, which may not work in every country.',
    read: async () => readM3U(await get(RAW('fanmingming/live', 'main', 'radio/m3u/fm.m3u'))) },
  { id: 'quran', repo: 'uthumany/islamic-radio-api', name: 'Quran and Islamic radio', lang: 'Arabic',
    blurb: 'About 190 Quran recitation and Islamic stations from Egypt, Saudi Arabia and around the world, each with several quality levels (the best first).',
    read: async () => JSON.parse(await get(RAW('uthumany/islamic-radio-api', 'main', 'client/public/api/v2/radio.json'))).stations.map((s) => ({
      name: s.name, country: '', group: (s.genre || [])[0] || 'Islamic', lang: s.language,
      urls: [...(s.qualities || [])].sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0)).map((q) => q.streamUrl).concat(s.streamUrl || []) })) },
  { id: 'bee', repo: 'actionanand/radio-bee-data', branch: 'master', name: 'RadioBee · India and South Asia', lang: '',
    blurb: 'About 400 stations, most of them Indian (All India Radio / Akashvani regional stations, private FM) plus Sri Lanka, the Gulf and the diaspora. Very actively maintained.',
    read: async () => JSON.parse(await get(RAW('actionanand/radio-bee-data', 'master', 'data/v2/stations.json'))).map((s) => ({
      name: s.name, country: s.countryCode, group: title((s.genres || [])[0] || s.coverage || ''), urls: (s.streams || []).map((x) => x.url) })) },
  { id: 'tbr', repo: 'TBR-BRD/radiostations', name: 'German and European stations (TBR-BRD)', country: '', lang: '',
    blurb: 'About 300 stations shared by a German radio app, grouped by broadcaster: public and private German radio and European favourites.',
    read: async () => JSON.parse(await get(RAW('TBR-BRD/radiostations', 'main', 'stations.json'))).map((s) => ({ name: s.name, group: s.group, urls: [s.audioUrl] })) },
  { id: 'np', repo: 'sandeshpanta/nepali-radio-list', name: 'Nepal · FM radio', country: 'NP', lang: 'Nepali',
    blurb: 'About 230 Nepali FM stations by province, checked regularly. Most are plain-HTTP streams, so they play through the relay.',
    read: async () => JSON.parse(await get(RAW('sandeshpanta/nepali-radio-list', 'main', 'data/radios.json'))).stations.filter((s) => s.online !== false).map((s) => ({
      name: s.name, group: s.province, logo: s.logo && !isUrl(s.logo) ? RAW('sandeshpanta/nepali-radio-list', 'main', s.logo) : s.logo, urls: [s.stream_url] })) },
  { id: 'de', repo: 'KLiNG0NE/iptv', name: 'Germany · public, private and community radio', country: 'DE', lang: 'German',
    blurb: 'About 280 German stations: ARD public radio, private stations, free radios and citizen (Bürger) radio, with logos.',
    read: async () => readM3U(await get(RAW('KLiNG0NE/iptv', 'main', 'iptv.m3u8')), (e) => /^(Radio|Freies Radio)/.test(e.attrs['group-title'] || '') || e.attrs.radio === 'true') },
  { id: 'br', repo: 'CarlosGabriel4455/R-dios-Brasileiras-', name: 'Brazil · rádios brasileiras', country: 'BR', lang: 'Portuguese',
    blurb: 'About 1,360 Brazilian stations from all over the country, with logos.',
    read: async () => readM3U(await get(RAW('CarlosGabriel4455/R-dios-Brasileiras-', 'main', 'Rádios_Brasil.m3u'))) },
  { id: 'pl', repo: 'sarpio/InternetRadio', name: 'Poland and more · checked stations', country: '', lang: '',
    blurb: 'About 1,300 stations picked from Radio Browser and checked one by one, Polish first, then grouped by style.',
    read: async () => {
      const out = [];
      let group = '';
      for (const l of (await get(RAW('sarpio/InternetRadio', 'main', 'src/config/stations.txt'))).split(/\r?\n/)) {
        const g = l.match(/^\s*\[(.+)\]\s*$/);
        if (g) { group = g[1]; continue; }
        const m = l.match(/^\s*([^#|][^|]*?)\s*\|\s*(https?:\/\/\S+)/);
        if (m) out.push({ name: m[1], group, country: /^Polsk/i.test(group) ? 'PL' : '', urls: [m[2]] });
      }
      return out;
    } },
  { id: 'fala', repo: 'rblaszcz/fala-stations', name: 'Poland · Fala app stations', country: 'PL', lang: 'Polish',
    blurb: 'About 400 stations from the Fala radio app, mostly Polish, with genres, logos and several links per station. Updated daily.',
    read: async () => JSON.parse(await get(RAW('rblaszcz/fala-stations', 'main', 'stations.json'))).stations.map((s) => ({
      name: s.name, country: s.country, group: title((s.genres || [])[0] || ''), logo: s.artworkURL, urls: (s.streams || []).map((x) => x.url) })) },
  { id: 'my', repo: 'amirehwan21/car-radio-stations', name: 'Malaysia · radio', country: 'MY', lang: 'Malay',
    blurb: 'About 90 Malaysian stations (Era, Hitz, Sinar, Suria, RTM and more), checked every week, with backup links.',
    read: async () => JSON.parse(await get(RAW('amirehwan21/car-radio-stations', 'main', 'v1/stations.json'))).stations.map((s) => ({
      name: s.name, group: title(s.language || ''), logo: s.favicon, urls: s.urls || [] })) },
  { id: 'it', repo: 'xN1ckuz/OpenIPTVItaly', name: 'Italy · visual radio', country: 'IT', lang: 'Italian',
    blurb: 'Italian stations that broadcast with pictures (RTL 102.5, Radio Italia, Deejay, RDS and more) as HLS. The sound plays here; the picture isn\'t shown.',
    read: async () => readM3U(await get(RAW('xN1ckuz/OpenIPTVItaly', 'main', 'OpenIPTVItaly.m3u')), (e) => /radio|rtl 102|\brds\b|deejay|kiss kiss|virgin|\b105\b|m2o|r101|monte ?carlo/i.test(e.name)).map((s) => ({ ...s, group: 'Visual radio' })) },
  { id: 'ru', repo: 'semandrr/internet-radio-ru', name: 'Russia · radio (updated daily)', country: 'RU', lang: 'Russian',
    blurb: 'About 40 major Russian stations, checked and updated automatically every day.',
    read: async () => readM3U(await get(RAW('semandrr/internet-radio-ru', 'main', 'stations_all.m3u'))) },
];

await mkdir(DIR, { recursive: true });
const groups = [];
let failed = 0;
for (const src of SOURCES) {
  const file = `${DIR}/${src.id}.m3u`;
  let count = 0;
  try {
    const { text, count: n } = writeM3U(await src.read(), { country: src.country, lang: src.lang });
    if (n < 3) throw new Error(`only ${n} stations`);
    await writeFile(file, text);
    count = n;
    console.log(`ok   ${src.id}: ${n} stations`);
  } catch (e) {
    failed++;
    // Keep yesterday's (committed) copy if there is one.
    try { count = new Set((await readFile(file, 'utf8')).split('\n').filter((l) => /^#EXTINF/.test(l)).map((l) => l.slice(l.lastIndexOf(',') + 1))).size; console.error(`fail ${src.id}: ${e.message}; keeping the saved copy`); }
    catch { console.error(`fail ${src.id}: ${e.message}; no saved copy, left out`); continue; }
  }
  groups.push({ id: src.id, name: src.name, home: `https://github.com/${src.repo}`, blurb: src.blurb, items: [{ name: 'All stations', url: `lists/collections/${src.id}.m3u` }], stations: count });
}
await writeFile(`${DIR}/groups.json`, JSON.stringify({ updated: new Date().toISOString(), groups }, null, 1) + '\n');
console.log(`${groups.length} collections, ${failed} failed`);
