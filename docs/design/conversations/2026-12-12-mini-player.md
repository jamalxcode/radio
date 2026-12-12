# 2026-12-12: A mini player

Owner conversation with Claude Code. Decisions: [DECISIONS-2026-11-09.md](../DECISIONS-2026-11-09.md) §3d; technical notes: [IMPLEMENTATION-NOTES.md](../IMPLEMENTATION-NOTES.md) #22; rules: [BUSINESS-RULES.md](../BUSINESS-RULES.md) 18a, [INTERFACE-RULES.md](../INTERFACE-RULES.md) 5a.

## The request
**Owner:** "Can we have a mini version showing what's playing with stop and play and volume controls, so we can see what's playing and skip to other stations or songs if allowed?"

## How it was read
- **Mini version** became a bar inside the app, not a separate window. A pop-out window that stays on top of other apps (Document Picture-in-Picture) only works in desktop Chrome and Edge, not on the owner's Galaxy Fold, so it went to the design ideas instead. Phones already show the station, the song and controls on the lock screen and in the notification shade (Media Session).
- **When it shows:** only when it helps. That means a station is chosen and the big player can't be seen, because the page is scrolled to the presets or Recently played, or because the station picker or menu covers it. On desktop, with the picker beside the player, it stays hidden until you scroll.
- **Skip songs "if allowed":** live radio can't skip a song, since everyone hears the same broadcast, so next and previous change the station. Started from a preset, they go through the presets like a car radio. Otherwise they go through the list in the picker, skipping stations already known to be off air. The keyboard (N / P), headset buttons and lock-screen controls now follow the same rule.

## What was built
- A bar along the bottom with:
  - the logo and station name;
  - the song when the station sends one (otherwise On air · n s buffered / Connecting… / Paused / Stopped / Can't play this station);
  - previous, play/pause, next, stop and mute;
  - a volume slider on computers (touch screens use the phone's volume buttons, as the big player already did).
- Tapping the name brings back the big player: it closes the picker, then scrolls to and focuses the big play button.
- The bar takes its own strip of the screen rather than covering anything, and it stays usable while the picker is open. Pop-up messages appear above it.
- Phones held upright get two rows (station, then controls) so names stay readable; every button is 44 px.

## Testing
- **Setup:** headless Chromium with a local Icecast-like stream server and a 5-station list.
- **Sizes:** phone 390 px, landscape rail, an 884 px Fold-like screen, and desktop.
- **The bar showed and hid when it should:** it showed with the picker open and when scrolled away, and it was hidden while the big player was in view.
- **Every control worked:**
  - previous and next;
  - pause and play;
  - mute and unmute;
  - the slider on desktop;
  - stepping through presets (1 → 3 → 1, labelled "Next preset");
  - stop;
  - tapping the name.
- **No problems:** no sideways page scroll and no page errors.
