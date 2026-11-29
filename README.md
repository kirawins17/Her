# Living ASCII Portrait

A portrait drawn in glyphs that assembles itself, follows your cursor and ripples like water where you move.

![preview](preview.gif)

## Run it (one line)

Needs [Node.js 18+](https://nodejs.org). Works on Windows, macOS and Linux:

```
npx github:kirawins17/living-ascii-portrait
```

It starts a tiny local server and opens your browser. If the browser doesn't open, copy the printed `http://127.0.0.1:…` link. Stop it with `Ctrl+C`.

> While the repo is private, only GitHub accounts with access can run it (git must be signed in to GitHub).

### Without Node

```
git clone https://github.com/kirawins17/living-ascii-portrait
cd living-ascii-portrait
python3 -m http.server 8000     # Windows: py -m http.server 8000
```

Then open http://localhost:8000.

## Controls

| Action | Effect |
| --- | --- |
| Move the mouse | She looks toward it; ripples trail behind |
| Click / tap | Splash. During the intro it skips the load-in |
| `F` | Show fps |
| `R` | Replay the load-in |

Calmer motion when the system's "reduce motion" setting is on. Pauses when the tab is hidden. No network calls and no tracking.

## How it works

- `tools/build_assets.py` runs once on the source photo (which is not in this repo). It removes the wall, equalises the tones, and writes `assets/portrait.png` (luminance and mask) and `assets/depth.png` (a soft head-shaped depth map).
- `app.js` is a single WebGL fragment shader. It maps each glyph cell to the portrait and layers:
  - the load-in;
  - 2.5D head parallax and iris shift toward the cursor;
  - water-ripple rings;
  - a breathing shimmer and blinks.
- `bin/cli.js` is a zero-dependency static server plus a browser opener.
