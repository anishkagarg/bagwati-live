# Cosmo bags in 3D

Live page: https://anishkagarg.github.io/bagwati-live/cosmo/ (a static site, no server, no GPU).

## Run, test, deploy
```
npm install                      # once: three.js, esbuild, Playwright
npm run build                    # src/ -> app.js + index.html
python3 -m http.server 8124      # then open http://localhost:8124/
npm test                         # browser checks (npx playwright install chromium, once)
python3 tests/textures.py        # texture checks (pip install numpy pillow)
```
To deploy, commit the built files and push to `main`. GitHub Pages publishes them in about a minute. File addresses carry a version, so phones pick up new files.

## Files
| Path | What it does |
|---|---|
| `src/main.js` | page, lights, camera, drawing on demand, loading, lost-graphics handling |
| `src/bag.js`, `src/shape.json` | the bag's shape, one merged mesh per material, adjustable detail |
| `src/materials.js` | loads, shares and frees textures, makes the leather materials |
| `src/quality.js` | Low, Medium, High and the automatic controller |
| `src/perf.js` | measurement panel, open the page with `?perf` |
| `materials/<id>/` | textures and `metadata.json` |
| `fallback/`, `swatches/` | pictures for devices without 3D, and for the material card |
| `tools/` | `build.mjs`, `textures.py` (makes materials), `swatches.py`, `fallback.cjs` |
| `app.js`, `index.html` | built, do not edit |

## Quality
| | Low | Medium | High |
|---|---|---|---|
| Textures | 512 | 1024 | 2048 for croc, 1024 for the rest |
| Pixel ratio turning / still | 1 / 2 | 1.25 / 2 | 2 / 2 |
| Bag and scene triangles | about 30,000 | about 75,000 | about 170,000, drawn again for each shadow |
| Shadows | painted contact shadow | painted contact shadow | real, averaged when still |
| Clear coat, suede sheen | no | no | yes |

Every device starts on Low so the bag shows at once. On Auto the page then times how long the graphics chip needs for one frame of the real bag, and moves up while there is clear room (under 9 ms on Low, 7 ms on Medium) or back down when a level is too heavy (over 22 ms). The menu shows the choice, such as `Auto: High`. While the bag turns it keeps watching: under 27 FPS for 2.5 seconds it lowers the pixel ratio, then the level, and it never returns to a level that was too slow. Devices reporting under 3 GB of memory stop at Medium. Pick a level under Options, or force one with `?q=low`, `?q=medium` or `?q=high`.

## How the parts attach (seen in the shop's photos)

The closing strap is sewn to the outside of the back, crosses the opening and ends in the gold hook on the front. How far down the back it is sewn is a guess, as no photo shows the back. The charm hangs from a gold stud and link pressed onto the front right corner.

## Add a leather
1. Put `basecolor`, `normal` and `roughness` pictures in `materials/<id>/low` (512 px), `medium` (1024) and, if wanted, `high` (2048). They must tile and line up with each other. Base colour is neutral grey with an average near `neutralBaseColor`, because each bag tints it. Normals use the OpenGL direction.
2. Copy a `metadata.json` and set the real size of one tile in metres.
3. Point a bag at it with `tex: '<id>'` in `BAGS` in `src/main.js`, and add its name to `NAMES`. `pull` adds the hollow around the hook and the studio shine; leave it out for a matt material such as suede. Each bag shows only its real shop material.
4. Run `python3 tests/textures.py`, `python3 tools/swatches.py`, `npm run build`, `node tools/fallback.cjs <bag id>`, `npm run build`.

## The trained Python model
It predicts where the bag sits on a person's body, not leather, so nothing here calls it. A model that makes textures would run on a computer or server and write the same `materials/<id>/` folder. The phone only ever downloads finished pictures.

## Measured
Emulated 360 x 740 phone in headless Chrome without a graphics chip. This compares the two versions and says nothing about FPS on a real Samsung.

| | Before | Now, Low |
|---|---|---|
| Separate pieces of the bag | 58 | 12 |
| Bag triangles | 215,594 | about 30,000 with the scene |
| First download, compressed | 3.2 MB | 0.45 MB |
| Time per frame while turning | 217 ms | 33 ms |
| Frames drawn while the bag is still | 0, after a touch stopped the opening turn | 0 |

## Known limits
- Not yet tried on a real phone. Still to check there: FPS and heat over a few minutes, touch feel, memory with other apps open, Samsung Internet as well as Chrome, colours on the screen.
- Low has no clear coat, so Plum's shine is simpler.
- The back of the bag and the height of the side snaps are guesses. Leathers are drawn by code from sizes, colours and contrast measured on the shop's photos, not scanned. `tools/textures.py` keeps the approved Prairie suede identical; do not change its random draws.
