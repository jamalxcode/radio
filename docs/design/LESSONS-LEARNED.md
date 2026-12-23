# Lessons learned

Things that went wrong or were hard to find, and what to do differently. Add to this when a bug teaches something.

**Updated:** 2026-12-10

## Mobile and foldables
- **`overscroll-behavior: contain` blocks both directions.** Set on the picker's vertically scrolling columns, it also stopped sideways swipes from reaching the horizontally scrolling row, so on the Fold the Stations column (names, ✓ marks) couldn't be reached. Use `overscroll-behavior: auto contain` (only vertical). 2026-11-11.
- **A redraw during a smooth scroll stops it.** `drawBrowser()` saved and restored `scrollLeft` mid-animation, freezing the slide part way. Keep the scroll target (`holder._goal`) and re-apply it after a redraw. 2026-11-11.
- **Anything that changes size in a frequently redrawn list makes it jump.** A failed logo was hidden with `display:none`; the picker rebuilds its rows on every check result, so each rebuild recreated the broken image (name pushed right) until it failed again (name back left), several times a second. Remember failures and keep a fixed-size slot. 2026-11-16.
- **Test on the owner's device size.** The Fold's inner screen in portrait is roughly 480–600 CSS px wide: narrow enough to need the phone layout, wide enough to look like it should fit. Both Fold bugs were invisible at 390 px and at desktop width.
- **The same layout bug can sit in sibling sites.** video.sala.company shares this UI and had both picker problems; when fixing one, check the other.

- **A bottom bar should take space, not cover it.** The mini player is a sibling after `.m-shell` in a flex column, so the screen above shrinks to make room: no last row or picker footer hidden underneath, no extra padding to keep in sync, and it stays outside the overlays that make the screen `inert`. Anything else pinned to the bottom (the toast) moves up by `--mini`.

- **An element moved into another window leaves `document.getElementById` behind.** The pop-out moves the mini bar into a Picture-in-Picture window; lookups by id in the page then return null. Hold the element and query inside it.
- **Never hand a click handler a function that takes an option.** `addEventListener('click', popOut)` passed the event as `popOut(auto)`, so every click looked automatic. Wrap it: `() => popOut()`. A test step that printed "closed by button: pip true" showed it and was missed; read every line of a test's output.
- **Chrome forgives canvas captures; Safari doesn't.** Chrome keeps sending frames from `canvas.captureStream()` whatever happens; Safari sends one only when the canvas is drawn after the capture starts. A canvas drawn once before capturing gave Safari an empty video, and picture-in-picture was refused, while every Chromium test passed. Capture first, then keep drawing.
- **Don't ship a fallback you can't test.** Three rounds of Safari fixes were built blind (no Safari here) and none worked for the owner; a button that says "Popped out" and shows nothing is worse than no button. When the only check is the owner's machine, ask first whether they can switch browsers.
- **Safari isn't Chrome on a Mac.** The owner's browser lacked the API the pop-out was built on, so the button never appeared. Ask or check which browser before building on a Chromium-only API, and test the fallback by deleting the API in an init script.
- **Compare booleans, not objects.** `show = popped || …` was the window object, so `bar.hidden === show` never matched and the bar stayed hidden in the pop-out. `!!popped` fixed it.

## Streaming and buffering
- **Reconnecting replays audio unless you look for the overlap.** Icecast-style servers greet every new connection with a burst of their most recent audio (often 64 KB, ~4 s at 128 kbps). A naive quiet reconnect appended that burst again: ~3.5 s heard twice per reconnect, and the delay behind live kept growing (6 → 9 → 13 → 16 s). Finding the last bytes received inside the new burst and continuing after them fixed both. 2026-12-10.
- **Racing a stream read against a timeout must keep the read.** `Promise.race([reader.read(), timeout])` leaves the read pending; calling `read()` again queues a second one, and whatever the first resolves with is lost (a chunk of audio missing). Keep the pending promise and consume it next. 2026-12-22.
- **ntfy.sh won't take messages from web pages.** Publishing with any `Origin` or `Referer` header gets 403 "blocked"; servers (no such headers) are fine. Browser → own Worker → ntfy.sh works. Check a third-party service with the headers a browser really sends before building on it. 2026-12-22.
- **Without a log, gaps are guesswork.** Three rounds of buffer fixes were based on suggestions; the playback log (2026-12-22) records what actually happened (engine, buffered seconds, drops, overlap handling) so the next fix can be chosen from evidence.
- **The browser's own player won't buffer ahead much for live streams.** Chromium kept ~2.3 s ahead and didn't download more while paused, so a head start only works with our own buffer (MSE). Don't make people wait for a cushion the native player will never fill.
- **Measure start time to the first audio, not to playback,** once you deliberately wait before playing; otherwise every station looks "slow" in the stats.
- **A delayed `play()` can be refused** by browsers that only allow sound right after a tap (iOS Safari). Treat `NotAllowedError` as "tap ▶ to start", never as a failed station, or auto-skip will skip good stations.

## Testing
- **Headless Chromium can't scroll with synthesized touch.** `Input.synthesizeScrollGesture` and `Input.dispatchTouchEvent` scrolled nothing, even on a plain test page. `page.mouse.wheel(dx, 0)` follows the same scroll-chaining rules; use it for sideways scrolling.
- **Measure the bug before fixing it.** Recording each name's position relative to its row during checks turned "jerky" into numbers (9 ↔ 43 px across 13 redraws) and proved the fix (43 px, no movement). Measure relative to the row, not the page, or the picker's own slide-in pollutes the numbers.
- **A screenshot can catch a slide mid-way.** An early screenshot looked wrong because it was taken during the smooth scroll; wait or measure before judging.
- **A fake Icecast server makes buffering testable.** A small Node server with a shared live position, a burst per connection, CORS on/off, `drop=SEC` and slow `rate=X` reproduced reconnects, repeats, fallbacks and slow links in seconds (`ffmpeg -f lavfi -i sine=…` makes the MP3).
- **"Out of view" depends on the screen's height.** On a 390×844 phone with few presets the page barely scrolls (824 vs 780 px), so a scrolled-away test never hides the big player; test the mini player on a short screen (390×560) too, and remember 1440×560 counts as a short wide screen (side rail), not desktop.
- **The sandbox can't reach Radio Browser or the live site.** Test with a local M3U served next to the app (`?m3u=http://localhost:PORT/list.m3u`, accept the `confirm()` in Playwright). Unplayable stream URLs (e.g. `http://127.0.0.1:9/…`) are a quick way to test failure paths.
- **A minimal page isolates CSS behaviour fast.** A three-element test page proved the `overscroll-behavior` cause before touching the app.

## Station lists
- **Check a new list for overlap before adding it.** Most GitHub radio lists are Radio Browser copied again: AirwaveDB had 68,000 stations, 91 % already here. Comparing normalised links against every source in use takes minutes and shows the few lists that actually add stations (China FM, BBC HLS, Nepal, Quran).
- **Don't assume a list is M3U.** Half of the 14 chosen sources were JSON or plain text with several links per station. Converting them in one script on the server, into one format, kept the app unchanged and kept the backup links.
- **A collection served from this site has a relative address**; save it as an absolute one, or share links and lists reopened elsewhere break.

## Process
- **The owner wants changes pushed straight to `main`.** Branches and pull requests were "branch nonsense"; every push deploys, so test first. A stop hook complained about "unpushed" commits only because the local branch had no upstream set (`git push -u` fixed it).
- **Bump asset versions and the service-worker cache on every release**, or installed apps and phones keep the old files.
- **Keep the design docs current in the same change.** Stale lines (Favorites, Classic menu, `car.js`, "latest release PR #9") lingered for days after #16 and had to be cleaned up later.
- **A critique should be checked against the real screen**, at several sizes, before suggesting changes. It found a desktop cut-off nobody had reported.
