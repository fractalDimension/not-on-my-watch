# Not On My Watch

A VR game for the Meta Quest 2 browser, also playable on a laptop with mouse and keyboard.
You look down on a small town while callers report a crime, and find the culprit from their clues. The fewer clues you need, the more points you get.
It is a plain web page: three.js draws it and WebXR puts it in the headset. There is no build step.

This version (v0.2.0) has one case at a time. There are no levels yet.

- About every 15 seconds a call comes in and rules out more suspects. After the fifth call only one person fits.
- Drop a pin where you think the culprit is, move it as often as you like, and confirm it once.
- The dial shows how well everyone and everything in the circle around the pin matches the calls. That is not how close you are: three people who each match a bit read as hot too.
- A pin within 4 m is worth 1,000 points, and less farther away. Catching the culprit, within 12 m, multiplies that by 3 after one call down to 1 after five.
- Bright clothes and odd behavior mark the suspects. Everyone else is just passing by.

## Play

- **Laptop:** open `index.html` by double-clicking it.
- **Quest 2:** open the `https` address of the hosted page in the headset's browser and press **Enter VR**.

| | Laptop | Quest 2 |
|---|---|---|
| Spin | drag, or Q and E | right stick, left and right |
| Zoom | scroll, or R and F | right stick, up and down |
| Slide (when zoomed in) | WASD or arrow keys | left stick |
| Drop or move the pin | click the ground | the same, with the trigger |
| Confirm the pin | click the ✓ on it, or Enter | the same, with the trigger |
| Get the next call now | click the phone, or C | the same, with the trigger |
| Pause | P | push a stick in |
| Another town, same case | hold N for a second | hold A for a second |
| Bring the table to you | | B |

Address options: `?seed=7` always gives the same town, and `?case=3` starts in a bigger town. If it stutters in the headset, add `?scale=1`.

## Files

- `index.html`: the page and start menu, with the version number
- `town.js`: makes a town's plan: roads, lots, yards and landmarks. No drawing, so node can test it
- `traffic.js`: how cars and pedestrians move. No drawing here either
- `cases.js`: suspects, calls, the dial and the points. No drawing here either
- `draw.js`: turns the plan and the traffic into shapes
- `draw-case.js`: draws the suspects and their props, and paints the board, the phone, the dial and the signs
- `game.js`: the table, controls and main loop
- `tests/`: run with `node --test`
- `tools/one-file.js`: packs the game into one HTML file for a laptop
- `vendor/three.min.js`: three.js 0.188.0, bundled as a plain script (licence beside it)
