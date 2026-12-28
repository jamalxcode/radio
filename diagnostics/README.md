# Playback diagnostics

Anonymous summaries of listening sessions on radio.sala.company, collected to find and fix gaps.
Each line in `sessions-YYYY-MM.jsonl` is one session: the day, browser and OS family, network type, how it played
(buffered, browser player or HLS; through the relay or not), minutes played, seconds of silence, stalls, dropped connections,
reconnects and how their overlap was handled, link switches and failures. **No stations, links, times of day, addresses or
anything about the listener.** Listeners can switch it off in Settings. Built by `scripts/diagnostics.mjs`; the numbers below
are also in `summary.json`.

Updated 2026-12-28 19:24 UTC · data since 2026-12-23

**All time:** 9 sessions, 4.9 hours played, 0 didn't start, 0 s of silence and 0 dropped connections per hour of listening.

## Last 30 days

### By engine

| | Sessions | Hours | Didn't start | Start (s) | Silence s/h | Stalls/h | Drops/h | Reconnects (found / estimated / gap) | Switches |
|---|---|---|---|---|---|---|---|---|---|
| browser | 9 | 4.9 | 0 | 3.8 | 0 | 0 | 0 | 0 (0 / 0 / 0) | 0 |

### By browser

| | Sessions | Hours | Didn't start | Start (s) | Silence s/h | Stalls/h | Drops/h | Reconnects (found / estimated / gap) | Switches |
|---|---|---|---|---|---|---|---|---|---|
| Safari | 9 | 4.9 | 0 | 3.8 | 0 | 0 | 0 | 0 (0 / 0 / 0) | 0 |

### By system

| | Sessions | Hours | Didn't start | Start (s) | Silence s/h | Stalls/h | Drops/h | Reconnects (found / estimated / gap) | Switches |
|---|---|---|---|---|---|---|---|---|---|
| iOS (phone) | 9 | 4.9 | 0 | 3.8 | 0 | 0 | 0 | 0 (0 / 0 / 0) | 0 |

### By network

| | Sessions | Hours | Didn't start | Start (s) | Silence s/h | Stalls/h | Drops/h | Reconnects (found / estimated / gap) | Switches |
|---|---|---|---|---|---|---|---|---|---|
| (unknown) | 9 | 4.9 | 0 | 3.8 | 0 | 0 | 0 | 0 (0 / 0 / 0) | 0 |

### By buffer setting

| | Sessions | Hours | Didn't start | Start (s) | Silence s/h | Stalls/h | Drops/h | Reconnects (found / estimated / gap) | Switches |
|---|---|---|---|---|---|---|---|---|---|
| 20 s | 9 | 4.9 | 0 | 3.8 | 0 | 0 | 0 | 0 (0 / 0 / 0) | 0 |

### By bitrate

| | Sessions | Hours | Didn't start | Start (s) | Silence s/h | Stalls/h | Drops/h | Reconnects (found / estimated / gap) | Switches |
|---|---|---|---|---|---|---|---|---|---|
| (unknown) | 3 | 2.1 | 0 | 3.5 | 0 | 0 | 0 | 0 (0 / 0 / 0) | 0 |
| 128 kbps | 4 | 1.6 | 0 | 4.1 | 0 | 0 | 0 | 0 (0 / 0 / 0) | 0 |
| 192 kbps | 1 | 0.8 | 0 | 2.6 | 0 | 0 | 0 | 0 (0 / 0 / 0) | 0 |
| 96 kbps | 1 | 0.5 | 0 | 4.9 | 0 | 0 | 0 | 0 (0 / 0 / 0) | 0 |

### Why the browser player was used

| | Sessions | Hours | Didn't start | Start (s) | Silence s/h | Stalls/h | Drops/h | Reconnects (found / estimated / gap) | Switches |
|---|---|---|---|---|---|---|---|---|---|
| iphone/ipad | 9 | 4.9 | 0 | 3.8 | 0 | 0 | 0 | 0 (0 / 0 / 0) | 0 |

### By version

| | Sessions | Hours | Didn't start | Start (s) | Silence s/h | Stalls/h | Drops/h | Reconnects (found / estimated / gap) | Switches |
|---|---|---|---|---|---|---|---|---|---|
| player v35 | 9 | 4.9 | 0 | 3.8 | 0 | 0 | 0 | 0 (0 / 0 / 0) | 0 |


Silence s/h: seconds of silence (stalls and reconnects) per hour of listening. Reconnects: *found* = the exact overlap was found,
*estimated* = it was estimated from the burst, *gap* = some audio was lost while the connection was down.
