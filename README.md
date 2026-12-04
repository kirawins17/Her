# Living ASCII Portrait

A portrait drawn in glyphs that assembles itself, follows your cursor and ripples like water where you move.

![preview](preview.gif)

![cursor, hair and blink](preview-motion.gif)

## Run it (one line)

Needs [Node.js 18+](https://nodejs.org). Works on Windows, macOS and Linux:

```
npx github:kirawins17/Her
```

It starts a tiny local server and opens your browser. If the browser doesn't open, copy the printed `http://127.0.0.1:…` link. Stop it with `Ctrl+C`.


### Without Node

```
git clone https://github.com/kirawins17/Her
cd Her
python3 -m http.server 8000     # Windows: py -m http.server 8000
```

Then open http://localhost:8000.

## Controls

| Action | Effect |
| --- | --- |
| Move the mouse | She looks toward it; the characters under the cursor get shoved aside and spring back; ripples trail behind |
| Click / tap | Splash. During the intro it skips the load-in |
| `F` | Show fps |
| `R` | Replay the load-in |

Calmer motion when the system's "reduce motion" setting is on. Pauses when the tab is hidden. No network calls and no tracking.

## The secret

There's a field in the top-right corner that asks for a secret key. If you know the date, something appears for her. Move over it to find her again.

The key is stored only as a SHA-256 hash, so it isn't sitting in the code as plain text. That only keeps it from casual readers; it isn't real security.

## How it works

- `tools/build_assets.py` runs once on the source photo (which is not in this repo). It removes the wall, equalises the tones, and writes `assets/portrait.png` (luminance and mask) and `assets/depth.png` (red: a soft head-shaped depth map; green/blue: a hair mask and how far each strand is from the crown).
- `app.js` is a single WebGL fragment shader. It maps each glyph cell to the portrait and layers:
  - the load-in;
  - 2.5D head parallax and iris shift toward the cursor;
  - water-ripple rings;
  - a cursor spring field: a 96×60 grid of damped springs in JS, shoved by the cursor and uploaded as a texture each frame, so glyphs get pushed away, tumble through nearby characters, and settle back (hair is lighter and flies further);
  - hair sway: layered wind waves, still at the scalp and growing toward the tips;
  - blinks with real timing (after Trutoiu et al., 2011): a fast close, a short hold and a slower open, at irregular gaps, sometimes doubled, and sometimes set off by a big glance. An upper lid of skin sweeps down with a lash line at its edge;
  - a breathing shimmer.
- `secret.js` checks the key and draws a heart of "I love you" in many languages on a 2D canvas over her face: the outline traces in first, then it fills. A soft mask (radial stamps along the cursor path, like the scratch reveal on my portfolio) cuts a window so her face shows through, and heals shut when the cursor rests.
- `bin/cli.js` is a zero-dependency static server plus a browser opener.
