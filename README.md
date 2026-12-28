# Bonus Tracker

Bonus hunt tracker for OBS. No login and no server: the hunt is saved in the browser it runs in.

- `index.html`: front page and guide
- `tracker.html`: control panel, used as an OBS Custom Browser Dock
- `overlay.html`: overlay, used as an OBS Browser source (any size, 480 × 640 to start with)

Open it: https://suorapuhe.github.io/BonusTracker/

## Use in OBS

1. Docks > Custom Browser Docks: add `https://suorapuhe.github.io/BonusTracker/tracker.html`
2. Sources > Browser: add `https://suorapuhe.github.io/BonusTracker/overlay.html`

Both must run inside the same OBS. A panel in Chrome has separate storage and cannot update the OBS overlay.

## Saved hunts and Discord

Starting a new hunt saves the previous one under Saved hunts. Clearing browser data deletes them, so export the ones you want to keep.

Send to Discord posts the results and an image through the streamer's own channel webhook. The webhook address is kept in that browser only.
