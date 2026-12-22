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
