# Oh Crap

A VR game for the Meta Quest 2 browser, also playable on a laptop with mouse and keyboard.
You look down on a small town, and send ambulances to people who have had an accident, before their time runs out.
It is a plain web page: three.js draws it and WebXR puts it in the headset. There is no build step.

This version (v0.5.0) has levels, a health bar, a score, and hints for new players.

- Save enough people to finish a level before the health bar is empty. Everyone you lose takes a fifth of it, and everyone you save gives a little back.
- Each level is a new town. The first ones are small and slow; later ones are bigger, faster and come with bursts of accidents.
- A rescue is worth 100 points, plus 2 for every second that was left. Saving people in a row multiplies that by up to 3, and losing someone starts over.
- After a lost level you try it again, with the score you had when it began. You can start from any level you have reached.
- A bouncing hand shows what to do next. Each hint stops for good once you have done it, and the menu can bring them back.

- A marker above each accident shows how long is left. At the edge of the table it points to one that is out of view.
- Choose the ambulance building, an ambulance or its place on the board, then an accident.
- Each ambulance has its own colour, on its roof, its route and the marker of the accident that it is going to.
- Its badge and its place on the board show what it is doing: "!" on its way, an hourglass while loading, a face with a patient on board, a house when it is free and heading home, and Zz at the base.
- Moving arrows lead to an accident, and a solid line leads to the hospital. Routes that share a road run side by side.
- Two cars that are close crash into each other, and some drivers don't stop for people on a crossing.
- Choose an ambulance with a patient, then the boot, to throw the patient out. Choosing another accident does both at once.

## Play

- **Laptop:** open `index.html` by double-clicking it.
- **Quest 2:** open the `https` address of the hosted page in the headset's browser and press **Enter VR**.

| | Laptop | Quest 2 |
|---|---|---|
| Spin | drag, or Q and E | right stick, left and right |
| Zoom | scroll, or R and F | right stick, up and down |
| Slide (when zoomed in) | WASD or arrow keys | left stick |
| Send an ambulance | click the building or an ambulance, then an accident | the same, with the trigger |
| Pause | P | push a stick in |
| Another town, same level | hold N for a second | hold A for a second |
| Bring the table to you | | B |

Address options: `?seed=7` always gives the same town, and `?level=7` opens a level you haven't reached. If it stutters in the headset, add `?scale=1`.

## Files

- `index.html`: the page and start menu, with the version number
- `town.js`: makes a town's plan: roads, lots and services. No drawing, so node can test it
- `traffic.js`: how cars and pedestrians move. No drawing here either
- `levels.js`: what each level is like, the points, and what the browser keeps between visits
- `hints.js`: which hint to show, and its pictures
- `rescue.js`: accidents, ambulances and their routes. No drawing here either
- `draw.js`: turns the plan and the traffic into shapes
- `draw-rescue.js`: draws accidents, ambulances, markers and signs
- `game.js`: the table, controls and main loop
- `tests/`: run with `node --test`
- `tools/one-file.js`: packs the game into one HTML file for a laptop
- `vendor/three.min.js`: three.js 0.188.0, bundled as a plain script (licence beside it)
