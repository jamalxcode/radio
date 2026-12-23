# radio.sala.company — Current design decisions and discussion record
**Updated:** 2026-11-16  
**Status:** IMPLEMENTED AND MERGED TO `main` (the GitHub Pages production source). Actual rollout completion and real-device verification are separate checks; the only real-device confirmation so far is the station picker on a Samsung Galaxy Fold (2026-11-11).  
**Latest functional release:** 2026-12-10, a buffer against dropouts (see §3c and the log).  
**Live URL:** https://radio.sala.company  
**Repository:** https://github.com/jamalxcode/radio  
**Source of truth:** `main` at the latest merged commit, plus this decision record.  
**Pre-redesign rollback:** `backup/pre-redesign-2026-11-09` at `54979958ec71aa0701abc8c5092c241ce1097abe`.  
**Original proposal branch:** `docs/radio-redesign-decisions-2026-11-09`.  
**First implementation:** `feature/adaptive-radio-redesign`, merged by PR #1.

## 1. Goals established in the design discussions
A premium, recognizable, realistically inspired *radio* interface, while retaining the underlying browser radio station catalogue, favorite lists, import functions, tests and playback technology. The agreed visual direction was the first sliding multi-pane concept, refined into navy, brushed-metal, high-contrast skeuomorphism. The central radio is primary. A narrow cover screen shows one main pane and sliding overlays; desktop/unfolded widths have room for multiple panes. No extra build system: plain HTML, CSS and JavaScript.

The agreed constraints are:
- A large top Play/Pause control. Remove the prior Next/Previous buttons, decorative tuning dial and oscilloscope from the *modern* central UI. Connection-health text must represent actual player status, not a fabricated animation.
- Open the station picker with an **antenna/radio-tower Stations button**, not a hamburger icon. The separate top-left **hamburger** opens the general navigation drawer (Home, Favorites, Recent, Settings, Classic Radio). The antenna picker and hamburger drawer are distinct.
- Finder-style browser columns: **Collections → Countries → Genres → Stations**, preserving all existing sources, lists and search operations. Category browsing does not interrupt audio.
- Verified-working streams receive metallic **silver** treatment rooted in a successful real probe or playback evidence. Untested, checking, weak, unavailable and blocked states must be distinguishable without relying exclusively on color.
- A separate Favorites heart, **18 presets in three rows of six**, actual station logos when possible, 650 ms long press to save/replace a preset and a compact two-row Recently Played area. Preserve storage and original audio engine.
- Cover-screen and unfolded/desktop responsive layout, readable labels, touch targets, focus indication and reduced-motion preferences.

*§1 records the original goals as agreed on 2026-11-09. Later owner requests changed some of them: the Favorites heart and the Classic Radio menu entry are gone (#16, favorites folded into presets), and the picker's discovery tabs and chips were removed (#16). §3 describes what ships now.*

## 2. Later decisions, now incorporated into current behavior
These follow-up decisions supersede older descriptions or visual mockups:
1. **More visible rows on mobile.** Compact the picker heading, search, shortcuts, tabs and station entries to fit approximately **7–8 station choices** on common phone cover-screen heights rather than five. The actual number varies with viewport dimensions.
2. **Inline silver verification.** A verified stream's metallic-silver check appears on the **same line as the station name**, not as a second line. Full explanation remains in the label/tooltip; silver border/tint and icon remain.
3. **Alphabetical Genres.** A–Z rather than ranking by number of stations; no former 160-item limit.
4. **Alphabetical Countries.** A–Z by **displayed country name**, not count. The All countries entry remains an explicit option.
5. **Alphabetical Stations.** A–Z after collection/country/genre/search filtering, using locale-aware natural sorting and ignoring leading punctuation/whitespace. Numeric names sort naturally. The station list currently displays its first 350 matches; narrow the filters to find entries beyond those.
6. **Easy return to listening.** Selecting a station starts it and **closes the station picker**, returning to the main radio. A large **← Back to Radio** button in the picker header closes without selecting. On desktop, the browser pane also collapses when dismissed.
7. **Mobile drawer repair.** The open-state CSS classes are applied to `#modernApp` itself; the mobile station picker and hamburger drawer selectors must target that root element, not descendants. Their backdrop likewise tracks those root states.
8. **Sleep timer simplified.** Keep real timer and fade logic, but **remove the crescent, shrinking ring, separate countdown output and duplicate “Off”**. Use a single prominent sleep-duration selector. While active, its selected option shows the live remaining countdown (or fading state); it includes an explicit **Sleep Off** option which calls `Sleep.set(0)`. Other options: 15, 30, 45, 60, 90, 120, 150 and 180 minutes.
9. **No stray newline text.** There were three literal `\n` character sequences in `index.html`, one visible above the hamburger on the Duo; all three were replaced with actual HTML line breaks.
10. **Single preset highlight.** Even if the same station occupies multiple preset slots, **only the exact last selected preset** should be highlighted. If the current station was chosen outside the preset grid, fall back to the first matching slot. All other buttons retain normal colors.
11. **Song title and artist.** Existing stream metadata detection and browser Media Session support are sufficient for now. No deeper/native Android Auto or Apple CarPlay work requested. Metadata depends on what stations expose, and lock-screen/browser support does **not** guarantee dashboard integration.

## 3. Current UI behavior (modern mode)
- **Central radio:** station logo/name, song and artist when the station sends them, live connection status and an explicit play/pause control; single sleep selector; 18 saved preset slots (favorites were folded into presets in #16); two-row recent stations.
- **Browser:** Collections (including Recently played and ＋ Add list), Countries, Genres and Stations; search within the view, or **Worldwide** across Radio Browser. Countries and genres with 1–2 stations are merged into groups of six or more (#15). The first 350 matching stations render to limit excessive DOM work. On phones and folds the columns scroll sideways from anywhere on them, a tap slides to the next columns, and the Stations column fills the space beside Genres (2026-11-11).
- **Menu (hamburger):** Home, Recently Played, Station Browser, Settings & backup.
- **Browser entry:** tap antenna **Stations**. **Exit:** select a station, tap Back to Radio, or close the overlay. General navigation uses a separate hamburger.
- **Verified indicator:** compact inline check on station title line with silver treatment; accessibility label/tooltip expands the meaning.
- **Presets:** one selected highlight maximum. Long press (650 ms) overwrites a slot with the current station; keyboard Shift+Enter is supported as a save alternative.
- **Sleep:** one dropdown showing duration, or running countdown, with **Sleep Off** to cancel.
- **Existing player + data:** underlying engine, lists, stream tests and playback state, recent history and saved presets remain reused. (Classic fallback `?classic=1` existed until #16, when the owner had the classic interface removed and favorites folded into presets.)

## 3a. iPhone Duo and every other device (2026-11-11)
The owner set ten requirements for video.sala.company and asked for the same here: iPhone Duo folded and unfolded plus phones, tablets, foldables and desktops; adapt to all sizes, orientations and fold transitions; respect the Duo's vertical Dynamic Island, side-mounted system UI and asymmetric safe areas; side navigation / vertical toolbars on the outer display; controls clear of gestures, edges and the fold; state and playback kept through folding and rotation; dialogs and keyboards fully visible; touch, mouse, keyboard and accessibility; Safari, Chrome, Android and installed apps; the same features everywhere.
- **Safe areas on every side:** the whole screen sits inside `env(safe-area-inset-*)` top, right, bottom and left independently (cutouts, a side island or system bar, the home indicator).
- **Side rail on short, wide screens** (landscape and height ≤ 560 px): the menu becomes a vertical toolbar (Home, Recently Played, Stations, Settings), the top bar goes away, now playing and the presets sit side by side, and the picker slides in beside the rail.
- **Folding screens** (two `window.viewport.segments`): the radio on one screen, the station picker always open on the other (side by side, or top/bottom when half-folded), nothing under the hinge; the menu is a drawer on the first screen. Folding back returns the picker to how you left it.
- **Nothing reloads or interrupts the audio** on a fold, rotation or resize (CSS-only layouts). The picker's collection, country, genre, search and scroll and the page scroll are saved for the session and come back after a reload (Worldwide searches aren't kept).
- **Station picker on phones and folds (owner report, Samsung Galaxy Fold):** the four columns are wider than a phone, so they must always be reachable by a sideways swipe that starts anywhere on them, including on a column's list. Choosing a collection, country or genre slides to the next columns and must finish even if the picker redraws meanwhile. On screens up to 1049 px wide the Stations column fills the space beside Genres (228–380 px), so after choosing a country you see Genres, full station names and the ✓ / × marks together. Confirmed working by the owner on the Fold.
- **Dialogs and toasts** stay inside the safe area and above the on-screen keyboard (`visualViewport`); dialog buttons stay visible.
- **Touch:** ≥ 44 px controls, 16 px inputs (no iOS zoom), no double-tap delay, no volume slider on touch screens. `inert` behind overlays, `aria-live` toasts, reduced motion respected.
- **Installable app:** manifest updated to the navy theme with a maskable icon; iOS home-screen meta; `interactive-widget=resizes-content`.
- The same device layer as video.sala.company (see its `docs/design/DECISIONS.md` §9); the iPhone Duo itself can't be emulated exactly. If Safari on the Duo doesn't report its hinge as screen segments, the unfolded Duo gets the normal wide layout, still inside the safe areas.

## 3b. Easier presets and stations that won't play (2026-11-16)
After a UX critique ([conversation record](conversations/2026-11-16-ux-critique-presets-dead-stations.md)) the owner chose two of its points:
- **Saving a preset is visible, not hidden behind a long-press.** A **☆ Save to presets** button sits under the playing station's name and saves it to the first empty slot; once saved it reads **★ Preset N** (tapping it then points to that preset). Tapping an empty slot while a station is on saves it there; with nothing on, a toast explains. Long-press (or Shift+Enter) still replaces a saved preset. Duplicates stay allowed, as before (#9).
- **A station that won't play is not a dead end.** Skipping to the next working station is now the **default** (Settings can turn it off; settings saved before this were switched on once). The screen says why in plain words (off air or unsupported format; didn't answer within N seconds; server unreachable; server stopped the stream) and "Trying the next station…"; for 3 seconds the button reads **Stay** to remain on it, then **Retry**. After a skip a toast names the station skipped. Skipping stops after **5 stations in a row** fail, with a hint to check the connection. The status title is "Can't play this station" instead of "Connection lost", which was wrong for stations that never started. The failed station keeps its × in the picker.

## 3c. A buffer against dropouts (2026-12-10)
The owner heard pauses while streaming and asked whether a buffer could reduce them; of ten suggestions ([conversation record](conversations/2026-12-10-buffer-against-dropouts.md)) they chose four:
1. **A head start:** playback waits for a cushion (default 6 s, Settings → *Buffer before playing*: off / 3 / 6 / 10 / 20 s). The screen counts it up and, while playing, shows how many seconds are buffered.
2. **Our own buffer:** for MP3/AAC streams whose servers allow it, the page downloads the stream and feeds the player (Media Source Extensions), so a network drop shorter than the cushion is never heard. A dropped connection is reopened quietly, and the reopened stream's burst of recent audio is matched against what was already received so nothing plays twice. Servers that don't allow it use the browser's player, remembered per link.
3. **HLS:** deeper buffer (5 segments behind live, up to 60 s ahead) and more retries for slow or failed segments.
4. **Watch the buffer and act early:** when the cushion keeps shrinking or a buffered connection stays down, the next link takes over before the sound stops, without a gap where possible.
Trade-off accepted: stations start a little later (often 1–2 s thanks to the server's burst, up to the cushion length), and the radio plays a few seconds behind live.

## 3d. A mini player (2026-12-12)
The owner asked for "a mini version showing what's playing with stop and play and volume controls, so we can see what's playing and skip to other stations or songs if allowed" ([conversation record](conversations/2026-12-12-mini-player.md)).
- **Where:** a bar along the bottom of the app, shown only when a station is chosen and the big player is out of sight: scrolled down to the presets or Recently played, or covered by the station picker or the menu. It sits **under** the screen, never on top, so nothing is hidden, and stays usable while the picker is open, so you can browse and still pause, skip or turn it down.
- **What:** logo, station name, and the song when the station sends titles (otherwise On air / Connecting… / Paused / Stopped / Can't play this station); previous, play/pause, next, stop, mute, and a volume slider where a mouse is used (touch screens use the device's volume buttons, as in the big player). Tapping the station name brings back the big player.
- **Skipping:** live radio can't skip songs, so next/previous change the station. Started from a preset, they go through the presets like a car radio; otherwise through the picker's list, skipping stations known to be off air. The keyboard (N / P), headset buttons and lock-screen controls follow the same rule.
- **Pop-out window (added the same day at the owner's request):** a ⧉ **Pop out** button opens the mini player in a small window (400 × 128) that stays on top of other apps, using Document Picture-in-Picture. Only Chrome and Edge on computers support it, so the button appears only there; it needs a click to open, and closes with the tab. The audio stays in the tab; the window is a remote control.
- **Other desktops and Safari (same day, owner: "I'm on multiple desktops on my Mac … in Safari, and don't get a mini window when I change desktops"):** browsers only open such windows on a click, so nothing can appear by itself in Safari. Safari got the pop-out too, as a picture of the mini player in macOS picture-in-picture (station, song or state; ⏯ plays and pauses), which macOS keeps on top on every desktop: pop it out once and it follows you. Chrome and Edge 134+ can now pop out by themselves when you leave the tab while a station plays (if the browser allows it), and close that window when you come back.
- **Safari dropped (same day):** in the owner's Safari the picture-in-picture video reported "Popped out" but showed nothing, even after two fixes. The owner: "I gave up on Safari, it works in Opera." The Safari route and its test page were removed so Safari shows no broken button; the pop-out is for Chromium browsers (Chrome, Edge, Opera). Phones already show the station, song and controls on the lock screen and in the notification shade (Media Session).

## 3e. A bigger buffer that grows (2026-12-18)
The owner was still hearing drops: "make it default to 10 seconds … and in case of any slight delay or jumps have it grow larger all the way to 20 seconds as it streams" ([conversation record](conversations/2026-12-18-bigger-buffer-and-lists.md)).
- **10 seconds by default** (was 6). Settings still on the old default were moved once; other choices were kept. Stations start a few seconds later (about 6 s in testing, often less thanks to the server's burst).
- **Grows by itself up to 20 seconds**: every stall, dropped connection, reconnect or shrinking cushion adds 5 seconds to the goal (one step per 10 seconds), for the rest of the visit.
- **How it grows:** live radio can't be downloaded faster than it's broadcast, so the radio plays 3 % slower (pitch kept, hard to hear) until the extra seconds are in hand, then normal speed. The status line shows "12 of 20 s buffered" while it grows. This was the "slow down slightly" idea from the 2026-12-10 suggestions.
- Trade-off: the radio drifts further behind live (up to about 20 s plus what was there).

## 3f. Station list sources (2026-12-18)
- **Radio Playlists by genre** now comes from AlonDrilich/radio-playlists. The dderry2 copy stopped updating on 26 October; this is the same project, rebuilt weekly from Radio Browser, with 68,000 stations against 51,000. Lists people had added from the old copy were pointed at the new one once, and they refresh from there.
- **New collection: High-quality streams** (Pulham/Internet-Radio-HQ-URL-playlists), about 170 hand-picked FLAC and 320 kbps stations, updated 5 December. Most of its links are plain `http://`, so on the site they play through the relay.
- **Not added:** M3UPT (Portuguese radio, which IPRD already covers by country), OpenStations (small, overlapping), AirwaveDB (not M3U, new).
- Station names that start with a separator (" - RP MELLOW") are now cleaned. Station keys already ignored punctuation, so presets are unaffected.

## 3g. Ten fixes for skips and pauses (2026-12-22)
The owner still heard skips and pauses and chose all ten suggestions, asking for the log to be "saved internally for post mortem review later" ([conversation record](conversations/2026-12-22-skips-and-pauses.md)).
1. **Playback log** kept in the browser, downloadable from Settings, for reviewing gaps afterwards.
2. **Relay for buffering**: servers that don't let pages read the stream go through the relay so they get our buffer, instead of the browser's player with ~2 s.
3. **Retry buffering after 2 days** on links where it failed (it used to be remembered forever).
4. **Faster growth**: 5 % slower while far below the goal, 3 % when close.
5. **Higher ceiling**: up to 45 s; new 30 s "steady" setting.
6. **Overlap estimate** when the exact bytes aren't in the new connection, and a longer search (4 s).
7. **Lighter link** after three dropouts in ten minutes.
8. **HLS first** among equally good links.
9. **iPhone/iPad use the system player** (keeps playing locked).
10. **Shaky** links marked from dropouts per listening time; steadier links go first.
Trade-offs: more traffic through the relay (a free Cloudflare Worker; its 20-new-streams-per-minute limit is per listener); the radio can be up to 45 s behind live on bad connections; 5 % slower is more noticeable than 3 % on music, so it only applies far below the goal.

## 3h. Anonymous playback stats on GitHub (2026-12-22)
The owner: "have this diagnostic data saved on github with no personal info, just overall to help fix it in the future" ([conversation record](conversations/2026-12-22-skips-and-pauses.md)).
- **What goes out:** one small summary per listening session, with counts and kinds only (browser and system family, network type, engine, minutes, silence, dropouts, reconnects, failures). No stations, links, time of day, addresses or identifiers; the collector keeps only known fields with known values.
- **How:** page → relay `POST /stats` → ntfy.sh channel → GitHub workflow every 4 h → `diagnostics/` (monthly anonymous session files plus `summary.json` and a README with tables). No accounts or secrets. ntfy.sh refuses messages posted straight from web pages (any `Origin` or `Referer` gets 403 "blocked"), hence the relay. The owner redeployed the relay in the Cloudflare dashboard the same evening; a check POST to `/stats` answered "Not a summary", so stats are flowing.
- **Consent:** on by default, with an opt-out in Settings.
- **Not chosen:** GoatCounter events (counts only, and reading them back needs an API token as a secret); storing in Cloudflare KV (more setup).

## 3i. Fourteen more station lists (2026-12-23)
The owner asked for radio sources checked the way video's were (overlap with what the radio has, how fresh, whether a browser can play them), named M3UPT for its Portuguese radio, and chose "do all" of the 14 recommended ([conversation record](conversations/2026-12-23-more-station-lists.md)).
- **Method:** about 100 GitHub repos searched; 20 with real station lists cloned; links compared with every list the radio already uses (junguler, AlonDrilich/Radio Browser, IPRD, Pulham, deroverda, mikepierce); freshness from commits in the last 90 days; playability judged from https share, HLS and codecs (station servers can't be reached from the build sandbox; the in-app tester checks each station).
- **Added (one collection each):** Portugal (M3UPT), BBC HLS, China FM, Quran and Islamic, RadioBee (India), TBR-BRD (German/European), Nepal, Germany (KLiNG0NE), Brazil, Poland (sarpio), Poland (Fala), Malaysia, Italian visual radio, Russia.
- **How:** most aren't M3U (JSON, text), so `scripts/collections.mjs` converts them and the site serves the result; committed copies are the fallback, like `curated.json`.
- **Not added:** AirwaveDB (91 % already here, essentially Radio Browser), eyalev/verified-radio-streams (99 % here, stale), sangre72, JointRadio, music TV from ngrch, xiandial/radio.garden-to-m3u/Codelio/OpenStations (no list file, a tool, an API copy, or small and overlapping).
- **Caveats:** China's links mostly go through radio.0472.org (may not work everywhere); Nepal is mostly plain http (relay); Italy's are video streams (sound only here); some BBC stations are UK-only; four sources have no licence file (Brazil, sarpio, Fala, Malaysia): the lists are stream addresses with credit, and would come out on a maintainer's request.

## 4. Implementation and deployment log
| PR | Decision implemented |
| --- | --- |
| [#1](https://github.com/jamalxcode/radio/pull/1) | Initial adaptive modern radio, responsive shell and new assets; merged into production |
| [#2](https://github.com/jamalxcode/radio/pull/2) | Compact mobile picker to show more station choices |
| [#3](https://github.com/jamalxcode/radio/pull/3) | Inline metallic verified check and alphabetical genres |
| [#4](https://github.com/jamalxcode/radio/pull/4) | Alphabetical stations, selection closes picker, prominent back arrow |
| [#5](https://github.com/jamalxcode/radio/pull/5) | Repair mobile station picker and hamburger drawer opening |
| [#6](https://github.com/jamalxcode/radio/pull/6) | Simplified single-control sleep timer; remove literal \n leakage |
| [#7](https://github.com/jamalxcode/radio/pull/7) | Explicit Sleep Off selection |
| [#8](https://github.com/jamalxcode/radio/pull/8) | Alphabetical countries and stronger station-name sorting |
| [#9](https://github.com/jamalxcode/radio/pull/9) | Only one highlighted preset slot |
| [#11](https://github.com/jamalxcode/radio/pull/11) | Debug pass: owner asked to fix bugs while keeping the interface as it is (details in the implementation notes) |
| [#13](https://github.com/jamalxcode/radio/pull/13) | Automatic quiet station checks in the modern picker (owner noticed stations stayed "?") |
| [#14](https://github.com/jamalxcode/radio/pull/14) | No classic radio flash on load (owner request: remove the old interface showing on refresh) |
| [#15](https://github.com/jamalxcode/radio/pull/15) | Merge 1–2-station countries/genres into groups of 6+ with abbreviated names (owner request: shorter lists) |
| [#16](https://github.com/jamalxcode/radio/pull/16) | Classic interface removed entirely (no `?classic=1`); favorites folded into presets; picker tabs and chips removed; song + artist shown; Knight Rider scanner on the Stations button (owner requests) |
| [#17](https://github.com/jamalxcode/radio/pull/17) | Picker shows a newly opened list's stations, dropping old filters (owner question about new lists) |
| 2026-12-23 | Fourteen regional and themed collections added to Curated collections ([conversation record](conversations/2026-12-23-more-station-lists.md)) |
| 2026-12-22 | Anonymous playback stats collected into `diagnostics/` on GitHub via the relay and ntfy.sh, with an opt-out ([conversation record](conversations/2026-12-22-skips-and-pauses.md)) |
| 2026-12-22 | Ten fixes for skips and pauses: playback log, buffering through the relay, retry after 2 days, faster growth, 45 s ceiling and a 30 s setting, overlap estimate, lighter links, HLS first, system player on iPhone/iPad, Shaky links ([conversation record](conversations/2026-12-22-skips-and-pauses.md)) |
| 2026-12-18 | Curated lists: Radio Playlists by genre moved to the maintained copy (AlonDrilich); High-quality streams collection added (owner choice; [conversation record](conversations/2026-12-18-bigger-buffer-and-lists.md)) |
| 2026-12-18 | Buffer 10 s by default, growing to 20 s on trouble by playing 3 % slower (owner request; [conversation record](conversations/2026-12-18-bigger-buffer-and-lists.md)) |
| 2026-12-12 | Safari pop-out removed after it showed nothing in the owner's Safari; Opera (Chromium) works (owner decision) |
| 2026-12-12 | Pop-out for Safari (macOS picture-in-picture, follows you across desktops) and automatic pop-out in Chrome/Edge when leaving the tab (owner report from Safari on a Mac with several desktops; [conversation record](conversations/2026-12-12-mini-player.md)) |
| 2026-12-12 | Pop-out mini player window for Chrome/Edge on computers (owner request; [conversation record](conversations/2026-12-12-mini-player.md)) |
| 2026-12-12 | A mini player below the screen while the big player is out of sight; next/previous follow the presets when playing from one (owner request; [conversation record](conversations/2026-12-12-mini-player.md)) |
| 2026-12-10 | A buffer against dropouts: start-up cushion, buffered MP3/AAC playback with quiet reconnects and overlap skipping, deeper HLS buffer, early switch to a backup link (owner chose 4 of 10 suggestions; [conversation record](conversations/2026-12-10-buffer-against-dropouts.md)) |
| 2026-11-16 | Station names no longer jump sideways in the picker: a logo that fails to load becomes the antenna icon in a same-sized slot and stays that way across redraws (owner report from the Fold; [conversation record](conversations/2026-11-16-ux-critique-presets-dead-stations.md)) |
| 2026-11-16 | Easier presets (☆ Save to presets button, tap an empty slot to save) and stations that won't play (skip by default with Stay, plain-words reasons, stop after 5 in a row) (owner chose points 3 and 4 of a UX critique; [conversation record](conversations/2026-11-16-ux-critique-presets-dead-stations.md)) |
| direct to `main`, 2026-11-11, `304c860` | Station picker reachable on phones and folds: sideways swipes on the columns scroll the row, the slide after a tap isn't cut short by redraws, wider Stations column on narrow screens (owner report from a Galaxy Fold; owner confirmed the fix on the device; [conversation record](conversations/2026-11-11-fold-station-picker.md)) |
| direct to `main`, 2026-11-11 | Every device: safe areas on all sides, side rail, folding screens, keyboard-aware dialogs, touch sizes, session state, installable-app polish (owner request, applied the same as video.sala.company; [conversation record](conversations/2026-11-09-to-11-12-video-session.md)) |

**Latest functional release:** 2026-12-18 (§3e). Before it: 2026-12-12 (§3d); 2026-12-10 (§3c); 2026-11-16 (§3b); `304c860` (2026-11-11, station picker on phones and folds); `130e7db`, `759c013`, `d9afc3d`, `06925b2` were documentation only. The earlier baseline used when these discussions began was merge commit `b5626722608b3933fd982c221181413b7235a078` (PR #9).

## 5. Known limitations and checks still needed
- Static JavaScript syntax, expected source structure and selected test logic were checked in the course of implementation. **There is no claim that the full UI has been browser/device-tested** on the actual iPhone Duo, Samsung Fold, desktop Safari or all stream types. One exception: the owner confirmed on a Samsung Galaxy Fold (2026-11-11) that the station picker scrolls sideways to the Stations column with full names and ✓ marks.
- GitHub Pages is configured to deploy on pushes to `main`, but merge success alone is not proof a particular deployment run completed. Check GitHub Actions and the live URL after changes.
- Browser cache / service-worker cache may delay visible changes; `modern.js` and `modern.css` query-version increments were applied as fixes shipped.
- Metadata may be unavailable from some stations because of missing ICY/HLS data or server CORS; no guarantee of Android Auto / CarPlay dashboard text without native integration, which the owner declined.
- There is no classic interface any more (#16); do not alter data storage without an explicit migration plan (the favorites → presets move in #16 is the model: one-time, additive, flagged in `S.ui`).
- Possible future tests: on-device touch and long-press, one-highlight behavior for duplicate presets, search and international sorting, stream status and reconnect, background playback, sleep expiry, accessibility, actual narrow-screen row count, offline cache and persistence.
- The raster design concepts were generated in the design conversation. **They are not committed in this repo**. `docs/design/architecture.svg` is the checked-in diagram; early filenames in the older decision record referred to conversation assets, not versioned repository files.

## 6. Preservation and rollback
The preserved pre-redesign branch `backup/pre-redesign-2026-11-09` points to `54979958ec71aa0701abc8c5092c241ce1097abe` and must not be overwritten. Reverting a particular fix should usually revert its PR merge instead of resetting the entire application. Full rollback can restore the saved pre-redesign tree with an explicit reviewed GitHub commit; **never delete personal radio data or force-reset unrelated work**.

## 7. Updating this document
Treat this file as the **current design-decision record**, and `docs/design/IMPLEMENTATION-NOTES.md` as the technical release/verification record. Owner conversations that led to changes are summarised in `docs/design/conversations/` (one dated file each). Alongside: [BUSINESS-RULES.md](BUSINESS-RULES.md) (what the product does, as rules), [INTERFACE-RULES.md](INTERFACE-RULES.md) (how the screen must behave), [LESSONS-LEARNED.md](LESSONS-LEARNED.md) and [DESIGN-IDEAS.md](DESIGN-IDEAS.md) (ideas not built yet). Update the relevant ones in the same change. For each subsequent owner request: record the changed decision, implementation PR/commit and relevant testing notes here or in a dated addendum. The site and code are authoritative for shipped behavior; illustrations describe intent, not proof of production appearance.
