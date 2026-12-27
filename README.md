# Not On My Watch

A silly neighborhood watch game for the Meta Quest 2 browser. It also plays on a laptop.
A random town stands on a round table. Cars and pedestrians go about their day while somebody commits a petty crime.
A neighbor calls you to the scene. Follow the trail, look at the marks on people, and find the one who fits and has no innocent explanation.
Everything you need is there from the start; up to three more calls help you read it. Drop a pin on the culprit, and press the check mark over it to confirm.
A close pin scores up to 1,000 points, and a catch counts up to three times as much the sooner you make it. The culprit gets away after two and a half minutes.

Play: https://fractaldimension.github.io/not-on-my-watch/ (or open `index.html`)

| | Laptop | Headset |
|---|---|---|
| Drop a pin, or confirm it | click | trigger |
| Next call, next case | C, or click the phone | point at the phone, trigger |
| Spin the town | drag, or Q and E | right stick, left and right |
| Zoom | scroll, or R and F | right stick, up and down |
| Slide, when zoomed in | WASD or arrows | left stick |
| Whole town again | B | B, which also brings the table to you |
| New town | hold N | hold A |
| Pause | P | push a stick in |

Address options: `?seed=7` for a certain town, `?size=medium` (6 by 6 blocks) or `?size=large` (7 by 7) instead of 5 by 5, `?scale=1` for a coarser and faster picture in the headset.

- `town.js` plans a town and `life.js` moves everyone in it; neither draws. `models.js` draws the town and `cast.js` everyone in it. `cases.js` makes a case and scores it, and `watch.js` shows it. `pictures.js` paints the signs. `game.js` is the rest.
- Tests: `node --test`
- `vendor/three.min.js` is three.js 0.188.0, bundled as a plain script.
