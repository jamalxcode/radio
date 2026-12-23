# Business rules

What radio.sala.company does, as rules. Keep this in sync with the code: when a rule changes, change it here in the same commit. Interface rules (how things look and behave on screen) are in [INTERFACE-RULES.md](INTERFACE-RULES.md); why each rule exists is in [DECISIONS-2026-11-09.md](DECISIONS-2026-11-09.md).

**Updated:** 2026-12-10

## Product and data
1. A free web radio that runs entirely in the browser. No accounts, no server-side user data.
2. **All user data stays in the browser** (IndexedDB `m3u-radio`): lists, presets, stream-test results, recently played, songs heard, settings, the playback log. Backups are a file the person exports and imports. The one exception is the anonymous per-session playback summary (rule 16h), which carries no stations, links, times or identifiers and can be switched off.
3. **Never erase user data during UI or feature work.** Migrations are one-time, additive, and flagged in `S.ui` (precedents: favorites → presets `favsToPresets`; auto-skip on `autoSkipDefault`).
4. Plain HTML/CSS/JS, no build step, no framework. hls.js loads from jsDelivr (with an integrity hash) only when an HLS station plays.

## Station sources
5. **Radio Browser** is the default source (live API, only stations that passed its own check). On a first visit its top stations load **once**; if the person removes that list it stays removed (`S.ui.seeded`).
6. Other sources: SomaFM (official API), junguler's genre M3U lists on GitHub, curated public collections (`lists/curated.json`, refreshed daily, committed copy as fallback), mirrored lists for servers that block browsers (copied daily into the published site, never into git), and the person's own M3U/PLS (URL, file or pasted text).
6a. Curated collections (`scripts/curated.mjs`): IPRD by country; Radio Playlists by genre (AlonDrilich/radio-playlists since 2026-12-18; the dderry2 copy stopped updating on 2026-10-26, and saved lists pointing at it were moved once); Recommended Radio Streams; Internet Radio Streams; High-quality streams (Pulham, FLAC and 320 kbps, added 2026-12-18). The committed `curated.json` is only replaced when all five answer.
6b. Regional and themed collections (since 2026-12-23, `scripts/collections.mjs`): 14 GitHub sources (M3UPT Portugal radio group, guidcruncher BBC/misc, fanmingming China FM, uthumany Quran, actionanand RadioBee, TBR-BRD, sandeshpanta Nepal, KLiNG0NE German radio groups, CarlosGabriel4455 Brazil, sarpio Poland, rblaszcz Fala, amirehwan21 Malaysia, xN1ckuz Italian visual radio, semandrr Russia) are converted to M3U (name, logo, country, group, language; every link of a station, best quality first, as backup links; links already used by an earlier station dropped) in `lists/collections/<id>.m3u`, committed as a fallback and rebuilt by the daily deploy; a source that fails keeps its committed copy, one with under 3 stations counts as failed. `groups.json` there is appended to the catalogue after the five main collections, one group per source with credit (Source link). A one-list collection is saved under the collection's own name.
7. A `?m3u=<url>` link adds a list **only after the person confirms** it (a link must not add a list silently).
8. Saved lists refresh after 24 hours.

## Stream testing
9. One set of status words everywhere: **On air · Weak · Off air · Blocked · New**, plus **Shaky** (a kind of Weak: a link that plays but drops out more than once per 10 minutes of listening, at least 3 times; drops and listening time halve after 3 hours of listening so recent listening counts most). In the picker: ✓ verified, ! weak, × unavailable/blocked, ? not checked, ◌ checking.
10. **Verified (silver ✓) needs real evidence**: a successful probe or a real play, never an assumption.
11. Tests read a stream only briefly (about 320 KB or 3 s), at most 2 at once per server and 6 in total. A stream arriving slower than real time is **Weak**.
12. Servers that block web pages (CORS) aren't written off: a muted `<audio>` check decides. Plain-HTTP streams are tried over HTTPS, then through the relay, else **Blocked**.
13. Results are kept per stream URL and re-checked after 6 hours. Real plays (start time, failures, dropouts) are recorded; the person's own rating overrides tests.
14. Stations on screen in the picker are checked quietly (Settings → quiet checks, on by default); "Check visible" queues up to 25 more.

## Playback
15. A station's links are tried best first; a link that fails moves to the next (backup) link.
16. A stream that drops mid-listen is reconnected quietly **3 times** (after 1, 3, 6 s) before backup links are tried.
16a. **Playback starts once a cushion is buffered**: 10 seconds by default (6 before 2026-12-18; settings still on 6 were moved to 10 once) (Settings: off, 3, 6, 10, 20, 30 s); 3 seconds at most after a drop or a link change, to keep that gap short. The cushion stops waiting when audio stops arriving, or after the cushion plus 4 seconds.
16e. **The buffer grows when the stream stutters.** Each stall, dropped connection, reconnect or shrinking cushion raises the goal by 5 seconds (at most one step every 10 seconds), up to **45 seconds** (20 before 2026-12-22), for the rest of the visit. Live radio arrives at listening speed, so the buffer grows by playing **5 % slower** while more than 4 s short of the goal and **3 % slower** when closer (pitch kept) until the goal is reached, then normal speed again; if it doesn't grow for 30 seconds, normal speed until the next trouble. A station still starts after the chosen cushion, not the grown goal. With the buffer Off in Settings, nothing grows.
16b. **MP3/AAC streams are buffered by the page itself** when the server allows it (CORS); when it doesn't, through the relay (since 2026-12-22); only if that fails too does the browser's own player play them. That failure is remembered per link for 2 days, then buffering is tried again. iPhone and iPad always use the browser's player (Safari stops page scripts while locked). A dropped connection is reopened quietly (after 0.3, 1, 2, 3, 4, 5 s) while the cushion plays; the reopened stream's overlap with what was already received is skipped, so nothing plays twice. The search reads up to 4 s / 512 KB of the new connection (less when the cushion is low); if the bytes aren't found, the overlap is estimated from the burst size (bytes beyond real time at the stream's measured rate) minus the time cut off, and that many bytes are skipped.
16f. **Three dropouts within 10 minutes** (stalls, dropped connections or failed streams; one per 5 s) move a lighter link of the station (at most 80 % of the current bitrate, not off air; the best such) next in line and switch to it, at most once a minute. Among equally good links, HLS goes first.
16g. **Playback log**: every session, link, engine, cushion, stall, drop, reconnect (with how the overlap was handled), switch, failure, buffer goal, speed change, pause, page hidden/visible and network on/off is kept in this browser with the seconds buffered at that moment (last 5,000 events, at most 30 days; kv key `playlog`). Settings → Download playback log; Erase everything clears it. The full log is never sent anywhere.
16h. **Anonymous playback stats** (since 2026-12-22, on by default, Settings → *Share anonymous playback stats* turns it off): when a session ends and it played at least 30 s, had trouble or failed, one summary is POSTed to the relay's `/stats`, which checks the origin (the site or localhost), shape (`v: 1`) and size (≤ 3,000 bytes; 30 a minute per address) and passes it to the ntfy.sh channel `sala-radio-playback-stats-k4w8p3`. Contents: day, player version, browser family, OS family, phone or not, network type, buffer setting, link count and tries, engine, relay, why not buffered, bitrate rounded to a standard step, started, start time (100 ms), seconds listened (10 s), seconds of silence, stalls, drops, cuts, reconnects by overlap result, switches, lighter switches, failures and the failure kind, highest buffer goal, slowed, times hidden, times offline. **Never** a station, link, host, time of day or identifier. Not sent from localhost (except tests). `.github/workflows/diagnostics.yml` (every 4 h; ntfy.sh keeps messages ~12 h) runs `scripts/diagnostics.mjs`, which keeps only those fields with known values, appends new sessions to `diagnostics/sessions-YYYY-MM.jsonl` and rebuilds `diagnostics/summary.json` and `diagnostics/README.md` (all time and last 30 days, by engine, browser, system, network, buffer setting, bitrate, reason, failure and version).
16c. **When the cushion falls below 2.5 s and keeps shrinking** (over 2 s lost in 10 s), or a buffered connection has been down for over 2 s, the next link takes over early, at most once a minute; buffered playback hands over without a gap.
16d. HLS: 5 segments behind live, up to 60 s buffered, patient segment retries (8).
17. The relay (`radio-relay` Cloudflare Worker) is tried once for streams the browser can't play directly (plain HTTP, no CORS). **Direct always goes first.** HLS isn't relayed. The relay accepts only radio.sala.company and localhost, blocks private hosts, caches nothing. It also takes `POST /stats` (rule 16h). It is deployed by hand in the Cloudflare dashboard, not by the site's workflow.
18. **A station that won't play is skipped by default** (Settings can turn it off): the reason is shown in plain words, a 3-second **Stay** option keeps the station, a toast names the skipped station, and skipping stops after **5 stations in a row** fail. Skipping follows the picker's current station list and skips stations already known to be bad.
18a. **Next / previous station** (mini player, N / P, headset and lock-screen buttons) go through the **presets** when the station was started from a preset (in slot order, skipping empty slots, wrapping round), otherwise through the picker's current list, skipping stations already known to be off air. Live radio has no songs to skip: "next" always means the next station.
18b. **Pop-out mini player** (computers): a small window that stays on top of other apps and follows you to other desktops; audio always plays in the radio tab, and closing the tab closes the window.
   - **Chrome, Edge, Opera (Chromium browsers):** the full mini player (controls, volume, keyboard Space / M / N / P). Opened by a click, or by the browser itself (Chrome/Edge 134+, when it allows) when you leave the tab while a station plays; a window opened that way closes when you return to the tab.
   - **Safari and Firefox:** no pop-out (no Pop out button); use Chrome, Edge or Opera for it. Phones use the lock-screen controls instead.
19. Pause keeps your place a little behind live; after a pause longer than a minute, resuming reconnects at the live point.
20. Song titles come from the SomaFM API, HLS ID3, ICY metadata, Icecast `status-json.xsl` and Shoutcast `/currentsong`; every song heard is kept in **All songs heard**.

## Presets, recent, sleep
21. **18 presets** (3 rows of 6). Saving: the **☆ Save to presets** button (first empty slot) or a tap on an empty slot; replacing: long-press 650 ms or Shift+Enter. A station may sit in more than one slot; only the slot last chosen is highlighted.
22. Favorites no longer exist; old favorites moved once into empty preset slots, and old backups and share links do the same.
23. Recently played keeps the last 40 stations.
24. Sleep timer: Off, 15, 30, 45, 60, 90 minutes, 2, 2½, 3 hours; at zero the sound fades out and the radio stops.

## Picker content
25. Collections → Countries → Genres → Stations, each **A–Z** (countries by displayed name; stations with natural sort, ignoring leading punctuation).
26. Countries and genres with only 1–2 stations are merged, A–Z, into groups of 6 or more; names are shortened to fit one line (countries fall back to 2-letter codes).
27. At most **350** stations render at once; narrow by country, genre or search for more.
28. Search filters the current view (name, country, genre); **Worldwide** searches all of Radio Browser by name.
29. Opening a different list resets the picker's filters and search to that list.

## Sharing, offline, deploy
30. Share links carry their data after `#`, so nothing is sent to a server; opening one offers to add the stations as a list. Big lists share their source instead of their contents.
31. Works offline: the service worker keeps the app shell; streams, Radio Browser and the relay are never cached.
32. Every push to `main` deploys live (GitHub Pages Actions), and a daily run refreshes mirrored and curated lists. **The owner wants changes pushed straight to `main`**, so test before pushing.
33. Keep the GoatCounter snippet intact (skipped on localhost, path prefixed with the host).
