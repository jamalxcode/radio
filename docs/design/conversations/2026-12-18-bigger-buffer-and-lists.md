# 2026-12-18: A bigger buffer that grows, and checking the station lists

Owner conversation with Claude Code. Decisions: [DECISIONS-2026-11-09.md](../DECISIONS-2026-11-09.md) §3e; technical notes: [IMPLEMENTATION-NOTES.md](../IMPLEMENTATION-NOTES.md) #28; rules: [BUSINESS-RULES.md](../BUSINESS-RULES.md) 16a, 16e.

## How big is the buffer?
**Owner:** "How large is the streaming buffer in seconds?"

**Claude's answer:**
- About 6 seconds by default; the owner's screen showed 7.
- Settings offers off, 3, 6, 10 or 20 seconds.
- After a drop the buffer refills only 3 seconds, to keep the gap short.
- HLS stations can hold up to 60 seconds.
- The browser's own player holds about 2–3 seconds.
- A live station arrives at listening speed, so the buffer doesn't grow while playing.

## The change
**Owner:** "Make it default to 10 seconds, I have been experiencing some drops, and in case of any slight delay or jumps experienced have it grow larger all the way to 20 seconds as it streams."

**What was built:**
- **10 seconds by default.** Settings still on the old 6-second default moved to 10 once.
- **Grows on trouble:** each stall, dropped connection, reconnect or shrinking cushion adds 5 seconds to the target, up to 20.
- **How it grows:** because live radio can't be fetched ahead of the broadcast, the radio plays 3 % slower (pitch kept) until the target is reached, then normal speed. While it grows, the status line shows "12 of 20 s buffered".

**Tested** against a local stream server, one of whose stations cuts its connection every 12 seconds:
- the 6-second setting moved to 10;
- a steady station started in about 6 seconds and held 10 seconds of buffer;
- on the cutting station the target went 10 → 15 → 20, playback slowed to 0.97×, then returned to normal at 20.

## Are the radio lists refreshed?
**Answer:**
- **Schedule:** a daily deploy rebuilds the mirrored lists and the curated collections. Radio Browser is live; the owner's own lists refresh from Settings; station checks re-run after 6 hours.
- **Correction 1, the schedule:** GitHub often runs the "04:17 UTC" schedule hours late. The deploy on 16 December failed, and the next one worked.
- **Correction 2, a source that's down:** the curated list file is kept in git, so it survives a bad day. A mirrored list doesn't: if its source is down when the deploy runs, that list is missing until the next run. The script tries to keep yesterday's copy, but a fresh checkout has no copy to keep.
- **Correction 3, a stale source:** "Radio Playlists · by genre" (dderry2/radio-playlists) last rebuilt on 26 October; the same project continues as AlonDrilich/radio-playlists (68,000 stations, rebuilt weekly, last 14 December).

## New lists worth adding?
GitHub was searched for radio list collections updated recently and compared with the current sources (Radio Browser, SomaFM, junguler, IPRD, Radio Playlists by genre, Recommended Radio Streams, Internet Radio Streams, TDTChannels).

| Candidate | What it is | Verdict |
|---|---|---|
| AlonDrilich/radio-playlists | The continuation of the stale "Radio Playlists by genre": 60 genres, top 500, 185 countries, weekly | **Swap in** for dderry2 |
| Pulham/Internet-Radio-HQ-URL-playlists | 167 hand-picked high-quality streams (65 FLAC, many 320 kbps), updated 5 December | **Add**, hand-picked group. 135 of 167 links are plain `http://`, so many go through the relay. |
| LITUATUI/M3UPT | Portuguese TV and radio (85 official radio stations), very active | Maybe: IPRD already has a Portugal list |
| niftyopen/OpenStations | 52 curated stations, new, mostly SomaFM/KEXP-style favourites | Skip for now: small, overlaps |
| AirwaveDB/streams | JSON with codec, bitrate and availability, new, no stars | Watch: not M3U, unknown source |

**Owner:** "Swap AlonDrilich/radio-playlists, add Pulham/Internet-Radio-HQ-URL-playlists."

**Done:**
- **Radio Playlists by genre** now comes from AlonDrilich. Lists the owner had added from the old copy were moved over once.
- **New collection: "High-quality streams · FLAC and 320 kbps"**, under Curated collections in the Add-list dialog.
- **Station names** that begin with " - " are now cleaned up.
- **Tested:** the high-quality list loads all 167 stations.
