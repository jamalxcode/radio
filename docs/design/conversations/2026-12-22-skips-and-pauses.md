# 2026-12-22 — Skips and pauses, ten fixes

**Owner:** "Im still getting audio skips and pauses, give me 10 ways on how to fix it."

**Suggested** (ranked by expected effect):
1. A playback log, to see why each gap happened.
2. Buffer stations through the relay when their server doesn't let the page read the stream (those fell back to the browser's player, which holds ~2 s).
3. Retry buffered playback on links where it once failed (it was remembered forever).
4. Grow the buffer faster (0.97× took ~5 minutes from 10 to 20 s).
5. Raise the ceiling (30–60 s) and add a "steady" setting.
6. Fix skips/repeats during reconnects when the overlap isn't found.
7. Switch to a lighter (lower-bitrate) link after repeated drops.
8. Prefer HLS links.
9. Keep playing on locked phones (iPhone/iPad: system player).
10. Mark shaky stations and prefer steadier links.

**Owner:** "do 1 (have it saved internally for post mortem review later) 2 3 4 5 6 7 8 9 10"

**Done** (see implementation notes #30, decisions §3g):
- **Log:** kept in the browser (last 5,000 events, 30 days); Settings → *Download playback log* saves it with a per-session summary. Send that file over to review what caused a gap.
- **Relay:** no-CORS stations now get the buffer through the relay.
- **Retry:** buffering is retried after 2 days.
- **Growth:** 0.95× while far below the goal, 0.97× close to it.
- **Ceiling:** up to 45 s; new 30 s setting.
- **Overlap:** longer search, plus an estimate when the bytes don't match.
- **Lighter link:** after 3 dropouts in 10 minutes.
- **HLS first** among equally good links.
- **iPhone/iPad:** system player.
- **Shaky** badge, and steadier links first.

**Tested** with a local stream server and a mock relay; all paths behaved, with no silence recorded. Not testable here: the real relay, a locked iPad, Android background behaviour.

**Owner:** "Have this diagnostic data saved on GitHub with no personal info, just overall, to help fix it in the future."

**Done** (implementation notes #31, decisions §3h):
- **What's sent:** when a session ends, the page sends an anonymous summary. It includes browser and system family, network type, buffered or not, minutes, silence, dropouts, reconnects and failures. It never includes stations, links, the time of day or anything personal.
- **The route:** ntfy.sh turned out to refuse messages straight from web pages, so the page sends the summary through the relay (`POST /stats`) to an ntfy.sh channel.
- **Collection:** a GitHub workflow collects the summaries every 4 hours into `diagnostics/`, with overall tables in `diagnostics/README.md`.
- **Opt-out:** on by default; Settings → "Share anonymous playback stats" turns it off.
- **Tested end to end:** page → relay (run locally) → ntfy.sh → collector.
- **To start it:** the relay has to be redeployed on Cloudflare with the new `relay/relay.js`.

**Owner** redeployed the relay in the Cloudflare dashboard (Edit code → paste → Deploy). The check (`curl` POST of `{"v":0}` to `/stats`) answered "Not a summary", so the new code is live and stats now flow.

**Owner:** "update repo, readme, design doc, convo"

**Done:**
- **README:** the Settings row now lists the buffer choice, the stats switch and the log download. The relay section covers `/stats` and how to redeploy the relay. "Your data is yours" names the one thing that leaves (the anonymous summary).
- **Business rules:** rule 2 (data stays in the browser, except the anonymous summary) and rule 17 (the relay also takes `/stats` and is deployed by hand).
- **Decisions §3h:** records the redeploy.
- **Design ideas:** the built items are marked done. The open ones are now "start on a lower bitrate on slow connections", "an on-screen stream info panel" and "use the diagnostics to pick the next fix".
