# 2026-12-23 — More station lists

**Owner:** "Look for sources made for radio, checked the same way as for video (overlap with what radio already has, how fresh they are, whether a browser can play them). M3UPT, which you skipped for video, includes Portuguese radio. Look for radio station lists on GitHub for radio.sala.company. Let me know what is found in a numbered list, and I will decide what to apply."

**How it was checked:**
- **Search:** about 100 GitHub repos; 20 with real station lists were cloned.
- **Overlap:** every link was compared with the lists the radio already uses (junguler, AlonDrilich/Radio Browser, IPRD, Pulham, deroverda, mikepierce).
- **Freshness:** last update and commits in the last 90 days.
- **Playability:** judged from the links (https share, HLS, codecs). Station servers can't be reached from the sandbox.

**Found** ("new" = links the radio doesn't have yet):

| # | Source | Stations | New | https | Updated | Verdict |
|---|---|---|---|---|---|---|
| 1 | LITUATUI/M3UPT, Portugal (Rádios group) | 85 | 17 | 72 % (31 HLS) | today | add |
| 2 | guidcruncher/radio-streams, BBC | 58 | 56 | 100 % HLS | Sept | add (some UK-only) |
| 3 | fanmingming/live, China FM | 771 | 723 | 95 % | daily | add, but links go through radio.0472.org |
| 4 | uthumany/islamic-radio-api | 194 | 146 | 97 % | Sept | add |
| 5 | actionanand/radio-bee-data, India | 409 | 145 | 100 % | very active | add |
| 6 | TBR-BRD/radiostations | 314 | 149 | 88 % | Nov | add |
| 7 | sandeshpanta/nepali-radio-list | 233 | 175 | 38 % | Oct | add (relay) |
| 8 | KLiNG0NE/iptv, German radio | 277 | 73 | 62 % | Sept | small add |
| 9 | CarlosGabriel4455, Brazil | 1,363 | 117 | 82 % | Dec | small add |
| 10 | sarpio/InternetRadio, Poland | 1,314 | 103 | 62 % | Dec | small add |
| 11 | rblaszcz/fala-stations, Poland | 514 | 32 | 91 % | daily | small add |
| 12 | amirehwan21, Malaysia | 107 | 21 | 85 % | weekly | small add |
| 13 | xN1ckuz/OpenIPTVItaly, visual radio | 18 | 17 | 100 % HLS | Nov | small add |
| 14 | semandrr/internet-radio-ru | 42 | 9 | 95 % | daily | small add |
| 15 | AirwaveDB/streams | 68,086 | ~5,500 | 73 % | daily | skip (91 % already here) |
| 16 | eyalev/verified-radio-streams | 7,386 | 34 | 100 % | Aug | skip |
| 17 | sangre72/fun-lists, JointRadio | 675 / 3 | 18 / 0 | | | skip |
| 18 | ngrch/iptv "music" | 315 | | | | skip (music TV) |
| 19 | xiandial, radio.garden-to-m3u, Codelio radio-api, OpenStations | | | | | skip (no list file / tool / API / small) |

**Owner:** "do all"

**Done:** numbers 1–14, each its own collection under Add list → Curated collections, about 5,500 stations. 15–19 were left out, as recommended. The lists are converted by `scripts/collections.mjs`, served from the site and refreshed daily, with committed copies as the fallback (implementation notes #32, decisions §3i). Shipped in `1ef1e10`; deploy #139 succeeded.

**Mid-task:** the owner's request about shrinking long channel names on video.sala.company was withdrawn ("ignore it"), so nothing changed there.

**Owner:** "update readme, design doc and convo"

**Done:** the README gained a "Homesick, or just curious?" line in the quick start and a note that the daily deploy refreshes the regional collections. The design ideas list next steps (test the new collections in a real browser, the two sources that need a better reader, use RadioBee's and Fala's richer data, show how many stations a collection adds), and the lessons learned gained a "Station lists" section.
