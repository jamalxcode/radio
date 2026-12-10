# 2026-12-10 — A buffer against dropouts

Owner conversation with Claude Code. Decisions: [DECISIONS-2026-11-09.md](../DECISIONS-2026-11-09.md) §3c; technical notes: [IMPLEMENTATION-NOTES.md](../IMPLEMENTATION-NOTES.md) #21; rules: [BUSINESS-RULES.md](../BUSINESS-RULES.md) 16a–16d.

## The question
**Owner:** "I'm getting some pauses when streaming radio, is it possible to have a buffer to reduce these gaps? Give me 10 suggestions on how to fix it."

Claude read `js/player.js`: most stations played through a plain `<audio src=…>`, so the browser chose how much to buffer and stayed close to the live edge; a stall of 8 s triggered a reconnect, which made its own gap. HLS used hls.js defaults. The ten suggestions:
1. Head start before playing (wait for a cushion of 5–10 s).
2. Our own buffer with Media Source Extensions (download the stream, keep 20–30 s, feed the player).
3. Bigger buffer and more retries for HLS.
4. Slow down slightly (0.97×) to rebuild the cushion.
5. Watch buffer health and switch links early.
6. Prefer a lower bitrate on slow connections.
7. Reconnect without a gap (second player, crossfade).
8. Tune the stall rules.
9. Rank links by steadiness.
10. A stream info panel to find the cause.
Recommended 1 and 3 first, then 9 and 10, and 2 if gaps persisted.

## What the owner chose
**Owner:** "do 1 2 3 5"

- **1. Head start:** a cushion before playing, 6 s by default, in Settings (off / 3 / 6 / 10 / 20 s); "Filling the buffer… n of 6 s" while it fills, "Playing · n s buffered against dropouts" while playing.
- **2. Our own buffer** (`js/buffer.js`): MP3/AAC streams whose servers allow it are downloaded by the page and fed to the player; dropped connections are reopened quietly while the cushion plays; servers that refuse fall back to the browser's player (remembered).
- **3. HLS:** 5 segments behind live, up to 60 s buffered, more retries.
- **5. Early switch:** when the cushion keeps shrinking or a buffered connection stays down, the next link takes over, without a gap where possible.

## What testing found along the way
- A local Node server imitating Icecast (shared live position, 64 KB burst of recent audio per connection, CORS on/off, cut connections, slow links) was used, since the sandbox can't reach real stations.
- **Repeated audio on reconnect:** the server's burst replayed ~3.5 s each time and the delay behind live grew (cushion 6 → 9 → 13 → 16 s over three cuts). Fixed by finding the last bytes received inside the new burst and continuing after them; afterwards the cushion stayed ~6 s and nothing repeated. Applied to link handovers too.
- **The browser's own player** (for servers that don't allow the page to read the stream) kept only ~2.3 s ahead and didn't download more while waiting, so its wait was shortened to 1 s of no growth.
- Results: steady stream 6 s cushion within ~2 s, 0 stalls; cut every 10 s → 0 stalls; slow link → seamless handover to the backup; HLS plays with 6–12 s buffered; dead stations still fail into the plain-words reason and Stay.

Pushed straight to `main`, as the owner prefers.
