# Not On My Watch

A silly neighborhood watch game for the Meta Quest 2 browser. It also plays on a laptop.
A random town stands on a round table. Later versions add callers who describe a petty crime, and you find the culprit.

Play: https://fractaldimension.github.io/not-on-my-watch/ (or open `index.html`)

| | Laptop | Headset |
|---|---|---|
| Spin the town | drag, or Q and E | right stick, left and right |
| Zoom | scroll, or R and F | right stick, up and down |
| Slide, when zoomed in | WASD or arrows | left stick |
| Whole town again | B | B, which also brings the table to you |
| New town | hold N | hold A |
| Pause | P | push a stick in |

Address options: `?seed=7` for a certain town, `?size=medium` (6 by 6 blocks) or `?size=large` (7 by 7) instead of 5 by 5, `?scale=1` for a coarser and faster picture in the headset.

- `town.js` plans a town and doesn't draw. `models.js` turns it into shapes. `pictures.js` paints the signs. `game.js` is the rest.
- Tests: `node --test`
- One file to try without a server: `node tools/one-file.js <output.html>`
- `vendor/three.min.js` is three.js 0.188.0, bundled as a plain script.
