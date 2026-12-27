# Oh Crap

A VR game for the Meta Quest 2 browser, also playable on a laptop with mouse and keyboard.
It is a plain web page: three.js draws it and WebXR puts it in the headset. There is no build step.

This is the starter demo (v0.1.0): a room with one box that changes colour when you point at it and press the trigger.

## Play

- **Laptop:** open `index.html` by double-clicking it.
- **Quest 2:** open the `https` address of the hosted page in the headset's browser and press **Enter VR**.

| | Laptop | Quest 2 |
|---|---|---|
| Move | WASD or arrow keys | left stick |
| Turn | mouse, or Q and E | right stick |
| Press | left click | trigger |
| Pause | P | push a stick in |

If it stutters in the headset, add `?scale=1` to the address.

## Files

- `index.html`: the page and start menu, with the version number
- `game.js`: the game
- `vendor/three.min.js`: three.js 0.188.0, bundled as a plain script (licence beside it)
