# 2026-12-12: A mini player

Owner conversation with Claude Code. Decisions: [DECISIONS-2026-11-09.md](../DECISIONS-2026-11-09.md) §3d; technical notes: [IMPLEMENTATION-NOTES.md](../IMPLEMENTATION-NOTES.md) #22; rules: [BUSINESS-RULES.md](../BUSINESS-RULES.md) 18a–18b, [INTERFACE-RULES.md](../INTERFACE-RULES.md) 5a–5b; pop-out: implementation note #23.

## The request
**Owner:** "Can we have a mini version showing what's playing with stop and play and volume controls, so we can see what's playing and skip to other stations or songs if allowed?"

## How it was read
- **Mini version** became a bar inside the app, not a separate window. A pop-out window that stays on top of other apps (Document Picture-in-Picture) only works in desktop Chrome and Edge, not on the owner's Galaxy Fold, so it went to the design ideas at first, and was built later the same day on request (below). Phones already show the station, the song and controls on the lock screen and in the notification shade (Media Session).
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

## Follow-up: the pop-out window
**Owner:** "Explain this: add the pop-out mini window for desktop." Claude explained the idea:
- a small window that stays on top of every other app, holding the mini player;
- it uses Document Picture-in-Picture, so it works only in Chrome and Edge on computers (not Firefox, Safari or phones);
- it opens only with a click, and it closes with the tab;
- the audio stays in the tab, and the window is just a remote control.

**Owner:** "Add the pop-out mini window for desktop."

**What was built:**
- A ⧉ **Pop out** button in the big player, next to the volume, and one in the mini bar. Each appears only where the feature works.
- The button opens a 400 × 128 window with the mini player: station, song, previous / play-pause / next / stop / mute and volume. Space, M, N and P work inside it.
- To get the controls back in the page, close the window, tap the station name, or tap **Popped out**.

**Testing:**
- **Setup:** headless Chromium, which supports the feature, with the same local stream server.
- **Every control in the window drove the tab.** The window opened and closed correctly, the layout fit at 400 × 128 and 560 × 90, and touch phones show no pop-out button.
- **One bug was found and fixed:** the bar stayed hidden in the window because a check compared the window object with `true`.

## Follow-up: other desktops, and Safari
**Owner:** "I'm on multiple desktops on my Mac and I've got radio.sala.company in one browser on a separate desktop, and don't get a mini window when I change desktops, fix it." Then: "It's running on Safari."

**What Claude found:**
- Safari doesn't support the pop-out window built earlier (Document Picture-in-Picture), so the **Pop out** button never appeared there.
- No browser lets a page open a window by itself without a click. The one exception is Chrome/Edge 134+, which can ask the page to pop out when you leave the tab while audio plays.

**What was built:**
- **Safari:** **Pop out** shows a live picture of the mini player (station, song or state) in macOS's own picture-in-picture. macOS keeps that window on top and on every desktop, so you pop it out once and it follows you. Its ⏯ plays and pauses the radio. Next and previous still work from the keyboard's media keys and Control Center.
- **Chrome and Edge:** they can now pop out by themselves when you leave the tab while a station plays, and close that window when you come back.

**Testing:**
- **Setup:** headless Chromium, with the Safari route forced.
- **Results:** the window opened, ⏯ paused and resumed the radio, the picture followed a station change, and the button closed the window.
- **Bug found and fixed:** the buttons passed their click event into the pop-out function, which read it as "opened automatically". Clicks then did nothing on the Safari route, and **Popped out** didn't close the Chrome window.
- **Not checked here:** real Safari and macOS behaviour, including the window on every desktop.

## Follow-up: "Your browser didn't open the pop-out window" in Safari
**Owner** (screenshot from Safari on macOS): "I tried Pop out in Safari and got this. How do I fix it from the browser, or from your side?"

**Answer:** nothing to change in Safari, which has no setting for this. The fault was in the page.
- **Cause:** the picture was drawn once, *before* recording of the canvas started. Chrome keeps sending frames anyway, so the tests in Chromium passed. Safari only sends a frame when the canvas is redrawn, so it got a video with no picture and refused to pop it out.
- **Fix:** start recording first, then keep redrawing twice a second.
- **Also:** Safari's own picture-in-picture call is now tried first. If it still fails, the message now says why in plain words (not ready yet, only right after a click, not supported), so the next report pinpoints the cause.
- **Status:** retested in Chromium, including an imitation of Safari's call. A real Safari retest by the owner is the final check.

## Follow-up: "it says Popped out, but nothing is shown"
**Owner** (Safari, after the fix above): "I tried it, it says Popped out, but nothing is shown."

**What this means:** Safari accepted the request but showed no picture.
- **Best guess:** Safari doesn't draw a canvas that isn't part of the page, so the video stayed empty.
- **Fix:** the canvas is now in the page (invisible), and a new frame is requested after each draw.
- **Test page:** since real Safari can't be run here, a test page went up at radio.sala.company/pip-test.html. It tries picture-in-picture three ways, each with Safari's own call and the standard one, and shows what Safari reports. The owner's results from it will show which way works.

## Outcome: Safari dropped
**Owner:** "I gave up on Safari, it works in Opera."

The Safari version and its test page were removed, so Safari doesn't show a Pop out button that does nothing. The pop-out is for Chromium browsers: Opera, Chrome and Edge. Why Safari showed nothing was never pinned down. It's in the design ideas, for when a Mac with Safari is available to debug on.
