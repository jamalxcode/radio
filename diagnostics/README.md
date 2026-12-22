# Playback diagnostics

Anonymous summaries of listening sessions on radio.sala.company, collected to find and fix gaps.
Each line in `sessions-YYYY-MM.jsonl` is one session: the day, browser and OS family, network type, how it played
(buffered, browser player or HLS; through the relay or not), minutes played, seconds of silence, stalls, dropped connections,
reconnects and how their overlap was handled, link switches and failures. **No stations, links, times of day, addresses or
anything about the listener.** Listeners can switch it off in Settings. Built by `scripts/diagnostics.mjs`; the numbers below
are also in `summary.json`.

Updated 2026-12-22 19:09 UTC · data since —

**All time:** 0 sessions, 0 hours played, 0 didn't start, 0 s of silence and 0 dropped connections per hour of listening.

## Last 30 days


Silence s/h: seconds of silence (stalls and reconnects) per hour of listening. Reconnects: *found* = the exact overlap was found,
*estimated* = it was estimated from the burst, *gap* = some audio was lost while the connection was down.
