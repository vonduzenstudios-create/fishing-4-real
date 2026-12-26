# Fishing 4 Real

A first-person fishing game in Three.js (WebGL 2, WebXR, TypeScript, Vite). Real places, photoreal look, deep mechanics.

- Read `docs/ARCHITECTURE.md` before you change the engine, and `docs/ADDING_CONTENT.md` before you add a location, fish, tackle or weather.
- `npm run dev`, `npm test`, `npm run build`. Every push to `main` deploys to https://vonduzenstudios-create.github.io/fishing-4-real/
- `node tools/shot.mjs shots/a.jpg --js "look(338, -3)"` takes a picture without a graphics card. Look at your work before you open a pull request.
- `node tools/xrshot.mjs shots/b.jpg --at bow-river` shows both eyes in an emulated headset and can press its buttons.
- `node tools/hold.mjs shots/c.jpg rainbow-trout:0.8 --view eye,front` shows a fish in the hands, without a location.
- `node tools/boat.mjs shots/d.jpg kayak-wren` shows a boat, without a location.
- `node tools/shop.mjs new` takes the shop and journal pictures that are missing, and `node tools/places.mjs <id>` the photo of a place. The tests fail while one is missing.
- Content is found by file name. Never add a central list that every location has to edit.
- Every opaque material goes through `surface()`. Otherwise it has no haze, wet shore, caustics or wind, and it stands out.
- `src/sim` has no rendering and no DOM, so the rules can be tested. Keep it that way.
- Everything must look right in both eyes: no screen-space tricks that only work on a flat screen.
- Only use assets that are free to publish (CC0, MIT, open data). `CREDITS.md` lists them. Take no names, art or data from other games.
