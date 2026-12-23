# CLAUDE.md

This file guides Claude Code when working in this repository.

## Overview

radio.sala.company (live at https://radio.sala.company) is a browser internet-radio player, the radio counterpart of video.sala.company. Stations come from Radio Browser (default, live API), SomaFM, junguler's genre M3U lists on GitHub, curated public collections, mirrored lists, or the user's own M3U/PLS. It tests streams in the browser (On air / Weak / Off air / Blocked / New), reconnects dropped streams, shows now-playing song metadata, and has 18 presets, a sleep timer and a Finder-style station picker. Plain HTML/CSS/vanilla JS with no build step and no package.json; hls.js loads from jsDelivr only when an HLS station plays. It is an installable PWA (`manifest.webmanifest`, `sw.js`).

## Commands

No build, test or lint scripts exist. Serve statically to run locally:

```
python3 -m http.server 8000
```

Data scripts (Node 22, run by the deploy workflow; no dependencies):

```
node scripts/mirror-lists.mjs   # copies no-CORS lists from lists/sources.json into lists/<id>.m3u + lists/index.json
node scripts/collections.mjs    # converts 14 regional/themed GitHub lists into lists/collections/*.m3u + groups.json
node scripts/curated.mjs        # rebuilds lists/curated.json (curated collections catalogue)
```

`?m3u=<url>` adds a list from a link. Past testing (per `docs/design/IMPLEMENTATION-NOTES.md`) was ad hoc headless Chromium/Playwright; no test tooling is checked in.

## Architecture

The scripts in `js/` are classic scripts sharing one global scope, loaded in order by `index.html`:

- `core.js`: storage (IndexedDB `indexedDB.open('m3u-radio', 1)`), helpers, app state `S`.
- `lists.js`: list sources, M3U/PLS parsing, the Add-list dialog.
- `health.js`: status badges and the stream tester (brief sampling, per-server limits, bitrate from frame headers, muted `<audio>` fallback for CORS-blocked servers; results re-checked after 6 h).
- `playlog.js`: the playback log (`PlayLog.ev()`, `PlayLog.session()`), kept in kv `playlog` (5,000 events / 30 days) for reviewing gaps afterwards; Settings → Download playback log. Log new playback events through it. At the end of each session it also sends an anonymous summary (`report()`, no stations/links/times) via the relay's `POST /stats` to ntfy.sh, unless Settings → Share anonymous playback stats is off; `.github/workflows/diagnostics.yml` (every 4 h) runs `scripts/diagnostics.mjs` to collect them into `diagnostics/` (monthly `sessions-*.jsonl`, `summary.json`, `README.md`). Never add identifying fields; the collector whitelists fields.
- `buffer.js`: buffered playback for MP3/AAC via Media Source Extensions (`mseStream()`): fetches the stream itself (needs CORS or the relay; `start()` returns `true` or why not), reopens dropped connections while the cushion plays and skips the overlapping burst (`skipOverlap()`: exact bytes, else an estimate from the burst size), hands over to another link without a gap (`handover()`); `bufferedAhead()` for any engine. Off on iPhone/iPad (`IOS`); a failed link is retried after 2 days (`h.mseAt`).
- `player.js`: playback (engines `mse`, `native`, `hls`; `startMse()` retries a no-CORS link through the relay before the browser's player), the start-up cushion (`cushion()`, `S.settings.bufferSec`, default 10 s), the growing buffer (`growBuffer()`: +5 s per trouble spell up to 45 s, filled by playing at 0.95× far below the goal, 0.97× close), dropouts (`dropped()`: counts `h.drops`, three in 10 min → `preferLighter()` + switch), the buffer watch that switches links early (`switchEarly()`), reconnect (up to 3 times, then backup links), pause/mute, Media Session.
- `nowplaying.js`: song titles (SomaFM API, HLS ID3, ICY metadata, Icecast `status-json.xsl`, Shoutcast `/currentsong`) and the songs-heard log.
- `share.js`: share links (data after `#`) for presets and lists.
- `base.js`: playback state, volume, sleep timer, `Presets` store, Radio Browser browsing, settings, backup, keyboard, start-up.
- `modern.js`: the screen UI (now playing, presets, recently played, picker, the mini player); calls into the globals above. Next/previous everywhere (mini player, keyboard, headset, lock screen) goes through `skipStation()` (base.js) → `Modern.skip()`: through the presets when the station was started from a preset (`S.playFrom`), otherwise `step()` through the picker's list.
- `modern.css`: all screen and dialog styles.
- `sw.js`: offline shell. Page network-first (4 s timeout), same-origin app files stale-while-revalidate, hls.js/flag polyfill cache-first; streams, Radio Browser and the relay are never cached.
- `relay/relay.js`: Cloudflare Worker `radio-relay` (also `POST /stats`, forwarding the anonymous summaries to ntfy.sh, which refuses posts straight from web pages) that passes through audio for plain-HTTP/no-CORS streams (origin-restricted to radio.sala.company and localhost, private hosts blocked, no caching). Deployed separately to Cloudflare, not by Pages. The player always tries direct first; HLS is not relayed.
- `lists/sources.json`: lists to mirror; `lists/curated.json`: committed curated catalogue (fallback when sources are down), built by `scripts/curated.mjs` from five collections (IPRD, AlonDrilich/radio-playlists, deroverda, mikepierce, Pulham HQ) plus the 14 regional/themed ones in `lists/collections/` (converted to M3U by `scripts/collections.mjs`, committed as a fallback, rebuilt daily; add a source there); it's only replaced when all five answer, so update the committed copy by hand when a source changes (the sandbox can't reach api.github.com for other repos or github.io). `lists/*.m3u` and `lists/index.json` are generated and gitignored.
- `docs/design/`: decision log, implementation notes (read before larger changes), `BUSINESS-RULES.md` and `INTERFACE-RULES.md` (keep in sync with the code; check UI changes against the interface rules), `LESSONS-LEARNED.md` (add to it when a bug teaches something), `DESIGN-IDEAS.md` (not-yet-built backlog; move items to the decision log when built), architecture diagram, `conversations/` (dated summaries of owner conversations behind changes).

All user data (lists, presets, test results, history, songs heard, settings) stays in the browser's IndexedDB.

## Deployment

- `.github/workflows/pages.yml` ("Deploy site") runs on push to `main`, daily at 04:17 UTC, and on dispatch. It runs the data scripts (`continue-on-error`), then uploads the repo root and deploys with GitHub Pages Actions (Pages source must be GitHub Actions). Mirrored lists only exist in the published site, never in git; `lists/collections/` and `lists/curated.json` are committed fallbacks that the deploy refreshes. Pushing to `main` deploys live.
- Custom domain `radio.sala.company` via `CNAME`; `.nojekyll` present.
- **Owner preference: always commit and push straight to `main`** (no feature branches or pull requests). Pushing deploys live, so test first. The diagnostics workflow also commits to `main` (`diagnostics/`), so fetch and merge before pushing.

## Conventions and gotchas

- On each release bump the `?v=` query on changed assets in `index.html` (currently `modern.css?v=36`, `js/core.js?v=35`, `js/base.js?v=37`, `js/player.js?v=35`, `js/lists.js?v=32`, `js/health.js?v=31`, `js/playlog.js?v=2`, `js/buffer.js?v=2`, other `js/*.js?v=30`, `js/modern.js?v=43`) and `CACHE` in `sw.js` (currently `radio-shell-v28`). New app files must also be added to `SHELL` in `sw.js` and to the script list in load order.
- Keep the GoatCounter snippet at the end of `index.html` intact (endpoint `https://salacompany.goatcounter.com/count`, skipped on localhost, path prefixed with `location.host`).
- Don't erase stations, presets, test results, imported lists, history or other user data during UI work; migrations should be one-time and additive (favorites -> presets is the precedent).
- No framework, no build step; keep the global-script architecture.
- Mobile/foldables matter: the picker and nav drawer overlay on phones via `#modernApp.m-browser-open` / `#modernApp.m-nav-open`; landscape phones / short wide screens get a vertical side rail (`m-rail`); folding screens with two viewport segments get one pane per screen (`m-dual-h` / `m-dual-v`, set by `layout()` in `js/modern.js`); everything sits inside `env(safe-area-inset-*)` on all four sides; touch controls are ≥ 44 px. Check phone (~390px), landscape, fold and desktop; the implementation notes describe emulating safe areas and hinges.
- Picker columns (`.m-column`) use `overscroll-behavior: auto contain`, never plain `contain`: `contain` also stops sideways swipes from reaching the `.m-columns` row, and on phones/folds the stations column becomes unreachable (fixed 2026-11-11, confirmed on a Galaxy Fold). The slide after a tap (`scrollColumns`) sets `holder._goal` so a redraw mid-slide doesn't stop it. Headless Chromium can't scroll with synthesized touch gestures; test sideways scrolling with `page.mouse.wheel(dx, 0)`.
- Stations that won't play: with `autoSkip` (default on since 2026-11-16; a one-time `S.ui.autoSkipDefault` migration switched it on for saved settings) `onPlayFail` sets `S.skipPending` and moves on after `AUTO_SKIP_DELAY` (3 s), at most `AUTO_SKIP_MAX` (5) in a row; the Retry button reads **Stay** meanwhile (`stayOnStation()`). Failure text shown to people comes from `plainFail()`; technical reasons stay in the test history.
- Station logos: `image()` in `js/modern.js` remembers logos that failed (`badLogos`, via the global `logoFailed()` onerror handler) and draws the fallback icon for them; the logo slot in station rows has a fixed size. Never hide a failed logo with `display:none`: the picker redraws on every check result and the names would jump (fixed 2026-11-16).
- Mini player (`#mMini`, `paintMini()` in `js/modern.js`): a bar **below** the screen (`#modernApp` is a flex column; the bar is outside `.m-shell`, so it never covers content and stays usable while the picker or menu is open). It shows when a station is chosen and the big play button is less than 60 % visible (an `IntersectionObserver` on `#mPlay` inside `.m-center-scroll`) or covered by the picker/menu overlay. Its height goes into `--mini` so the toast pops up above it. Phones in portrait (< 480 px) get two rows; the volume slider only shows on mouse screens ≥ 620 px wide (mute always). **Pop-out** (`popOut()`, Chromium browsers on computers (Chrome, Edge, Opera) via Document Picture-in-Picture; buttons `#mPopOut` in the big player and `#mMiniPop` in the bar, hidden where unsupported or on touch screens): the bar element itself moves into the pop-out window (wrapped in `#modernApp.m-pip`, stylesheets cloned) and back on its `pagehide`. So `paintMini()` must reach its parts through the held `miniBar` element (`bar.querySelector`), never `$m()` / `document.getElementById`, which can't see into the pop-out window. Chrome/Edge 134+ also pop out by themselves when you leave the tab while a station plays (Media Session `enterpictureinpicture` handler → `popOut(true)`); such a window closes when you come back. **Safari and Firefox** have no Document PiP, so no Pop out button there: a Safari fallback (a canvas-drawn video in macOS picture-in-picture) was tried on 2026-12-12 and removed, because in the owner's Safari it reported "Popped out" but showed nothing (see implementation notes #24–#27). Opera, Chrome and Edge work. Buttons must call `popOut()` with no arguments (`()=>popOut()`): passing the click event would read as `auto`.
- Growing buffer: `growBuffer()` is called from `waiting`, MSE `onLost`, `onPlayFail` reconnects and a shrinking cushion; `S.bufferGoal` lasts the visit. The 1 s buffer watch sets `audio.playbackRate` to `GROW_FAST` (0.95) while more than 4 s below the goal and `GROW_RATE` (0.97, `preservesPitch`) closer and back to 1 at the goal, or after 30 s without growth (`s.fillStuck`); `teardown()` resets the rate. `S.filling` drives "n of m s buffered". The start-up cushion still uses `S.settings.bufferSec`, not the grown goal. A one-time `S.ui.bufferDefault10` migration moved saved settings on the old 6 s default to 10.
- Playback log: when you change playback, log the new events with `PlayLog.ev()`; the owner downloads the log (Settings → Download playback log) for post-mortem review of gaps. `PlayLog.summary()` gives per-session listening time, silence, stalls, drops, reconnects (with overlap found/estimated/gap) and switches.
- Buffering: start-up timing is measured to `s.readyAt` (first audio), not to `playing`, so the cushion doesn't make stations look slow; `onTimeout` ignores sessions whose cushion is filling. A link where buffered playback failed is remembered (`h.mse = false`) and plays natively next time. Test buffering against a local Icecast-like server (live position + 64 KB burst, CORS on/off, `drop`, slow `rate`); headless Chromium supports MSE `audio/mpeg` and `audio/aac`.
- Rollback branch `backup/pre-redesign-2026-11-09` is immutable by convention (per the implementation notes); update `docs/design/` notes after significant changes.
