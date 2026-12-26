# Architecture

## Who owns what

| Folder | Holds | May import |
| --- | --- | --- |
| `src/content/locations/<id>/` | One place: ground, river, plants, fish list, weather odds | `content/types`, `core/math`, and `render/surface` for own meshes |
| `src/content/species/*.ts` | Fish, one file per family or region | `content/types` |
| `src/content/tackle/*.ts` | Rods, reels, lines, lures, float rigs | `content/types` |
| `src/content/weather/*.ts` | Weather states, one file per climate | `content/types` |
| `src/sim/` | Rules: tether physics, fish behaviour, appeal, session | `content`, `core` |
| `src/progression/` | Experience, money, stock and wear of tackle, jobs, goals, advice, saves | `content`, `core`, `sim` |
| `src/render/` | Sky, water, terrain, plants, fish, tackle, post | `core`, `content/types` |
| `src/harbour.ts` | The dock of a place, its boats, and the one that the player is in | everything |
| `src/input/`, `src/audio/`, `src/ui/` | Controls, sound, menus | anything |
| `src/game.ts` | Puts the parts together and runs the frame | everything |

`src/content/types.ts` is the contract between content and engine. Adding an optional field is safe. Changing or removing a
field touches every location, so do that alone in its own pull request.

Parts talk through `core/events.ts`. The simulation emits (`strike`, `hooked`, `landed`, ...). Sound, haptics, UI and
progression listen. A new feature that reacts to fishing should listen too, and not be called from `session.ts`.

## What can be built at the same time

These do not touch the same files:

- Any number of **locations**, each in its own folder with its own `public/assets/locations/<id>/`
- **Species** files, as long as each thread uses its own file name
- **Tackle** and **weather** files
- **Progression and shop** (`src/progression`, `src/ui`)
- **Fish behaviour and fight** (`src/sim/fish.ts`, `fight.ts`, `appeal.ts`, `retrieve.ts`, `temper.ts`)
- **Sound** (`src/audio`)
- **Fish models** (`src/render/fishModel.ts`, `fishShape.ts`, `fishSkin.ts`, `src/content/fishLook.ts`)

These are shared, so give each to one thread at a time: `src/render/water.ts`, `src/render/surface.ts`, `src/render/sky.ts`,
`src/render/terrain.ts`, `src/render/scatter.ts`, `src/game.ts`, `src/sim/session.ts`, `src/input/controls.ts`, `src/content/types.ts`.
Ice fishing needs several of these (a frozen surface, a hole, jigging straight down), so nothing else should change them meanwhile.

## World

Metres. +x is east, -z is north, the water surface is y = 0. The player starts near the origin.

- 0 to about 250 m: the location's own `height(x, z)`, with painted ground layers, plants and stones
- beyond that: real elevation and satellite colour (`tools/build_backdrop.py`), out to 12 km

## A frame

1. `Environment` moves the clock and the weather. `Sky` renders one tile of the next sky cube map.
2. Controls fill in an `AnglerInput`. `Session.update` runs the rules. The physics takes fixed steps of 1/240 s.
3. `Water.prepare` renders what is **under** the surface (layer 3), once per eye and slightly wider than the view, and what is
   **mirrored** in it (layer 4), once from between the eyes. The water shader finds mirrored points by depth, so each eye sees
   reflections at the right distance.
4. Main render. On the desktop it goes through bloom and the film curve. In a headset the same curve runs in each material.

WebXR owns layers 1 and 2. An object that should show under water or in reflections must enable `LAYER_REFRACT` or
`LAYER_REFLECT`.

## Ice

`sim/ice.ts` is the sheet and its holes. The water still stands at y = 0, but it is only drawn as a disc in each hole
(`Water.freeze`), and the mirror moves up to the top of the ice, where the terrain shader uses it (`render/mirror.ts`). The ground
that is drawn and walked on is the top of the snow. The bed is a separate mesh in the refraction layer, which is rendered only
while a hole is near and in view. `render/iceKit.ts` builds the walls and the chips around a hole. In `sim/tether.ts` the line
bends at the hole, so its length is `reach`, not the distance from the tip to the lure. `render/auger.ts` is the drill in both
hands, and `render/flasher.ts` the round sonar beside the hole: its dial shows the bed, the lure and the fish in the session.

## A fish

`temper.ts` works out the character of a species. Each `Fish` watches the lure with its own `LureWatch` (`retrieve.ts`), which
knows only the path of the lure, so anything a player does with the rod counts. `appeal()` turns that into how much the fish
wants it. Interest builds from there: `hold`, `follow`, `peck` (bait only), `strike`, `mouth`. A fish that was fooled or that
turned away is harder to fool with the same kind of lure for some minutes. `Session` only asks: does it take, how does it pull,
how good was the strike. After the strike a `Fight` picks the moves, spends the stamina and decides if the hook holds.

## The depth picture

`sim/gauge.ts` watches the end of the line: how deep the bait, the lure or the hooked fish is, where the bed is below it, how far the
float is pulled under, and the way of the last 12 seconds. `drawGauge()` in `ui/gauge.ts` draws that on a canvas. The flat screen shows it
above the tackle, and the headset on the rod. B or the Comfort page hides it. It never shows a fish that is not hooked.

## Help on the water

- `progression/coach.ts` tells the player what works. `Coach` asks `factors()` in `sim/appeal.ts`, the same numbers with which the fish
  decide, so its advice cannot drift away from the rules. `stage` is how far the nearest fish is with making up its mind, `rows` judges
  spot, bait, depth, speed and time, and `fix` is the one thing to change now. `fightCall()` says what to do with a fish on. `Ways` words
  it for keys or for controllers. The flat screen shows it in `ui/guide.ts`, the headset on the tag on the rod. T hides it.
- `ui/marker.ts` points at the float, the lure or the fish. At a bite it becomes a ring that runs out with `Session.chance`. The headset has
  its own in the world (`XRPanel.point`).
- A float grows with its distance from the eye (`LureModel.grow`), because its real size is below two pixels at 20 m. It grows in the
  world, so both eyes agree. After dark its tip glows.
- Z brings the view closer (`DesktopControls.peek`). `Game.showRise` lets feeding fish leave rings where they really are.
- While a float drifts back, `Session` takes in the loose line. A strike works with up to `REACH_BACK` metres of slack.

## Skill

- `input/cast.ts` is the swing of the desktop cast. The power slows down at the top, and a cast let go there (`SWEET`) is clean: it flies a
  little further and scares no fish. `landing()` works out where it comes down, and `render/aim.ts` lays a ring there. The right button
  brakes the lure in the air.
- `sim/technique.ts` names what the player does with a lure and gives it up to three dots. The depth picture shows them. It sees only the
  path of the lure, like the fish.
- While the right button is down, the mouse moves the rod. `Fight` compares the side of the rod tip with `heads`, the side to which the fish
  pulls. Pressure against it tires the fish, and after a moment turns it round.
- `Session.praise()` adds experience for what was done well. The parts are in `CatchRecord.bonus`.
- `GameAudio.run()` is the sound of the reel: line running off, the drag, and the gears.

## Several rods, groundbait and the bottom

- `sim/rest.ts` is a rod on a stand (`Session.rests`). It has a `Tether` of its own, so its tip nods and its drag gives line like the one in
  the hand. A fish looks at the nearest bait. If nobody comes, it lets go or hooks itself. `Session.rest()` puts a rod down and
  `Session.pickUp()` takes one, with the fish on it. `Game.useStand()` and `Game.takeRod()` do the same with the models and the saved
  rods. `render/stand.ts` draws the stand and rings the alarm (event `alarm`).
- `sim/feed.ts` is groundbait in the water (`Session.feeds`). Fish that eat one of its `likes` come to it, and `Fish.fed` makes them eager
  there. `Progression.feed` is the one that is thrown next, and `render/crumbs.ts` throws it.
- `Session.snag` is set while a lure hangs on the bottom. `Session.snags` says how readily a place holds one.

## Boats

- `sim/boat.ts` is a hull on the water: motor, paddle, drag, wind, current, waves, anchor, running aground. It asks for the world through
  `Waters`. `sim/deck.ts` says where one stands, sits and puts the rod in each boat, and the models are built to it. `sim/dock.ts` places
  the jetty and the berths. `sim/sounder.ts` is the echo sounder.
- `harbour.ts` puts these into the game. `deeds()` lists what the player can do now with E, Q and G (A, B and the stick of the rod hand in a
  headset), and the hint on the screen (`ui/boatPanel.ts`) and the sign in the headset (`ui/boatCard.ts`) both draw that list.
- Aboard, the player moves with the boat: `Harbour.bring()` carries the feet, the body, the rod and the line along. Anything new that keeps a
  place in the world near the player needs the same. `Game.aboard` tells whether they are in a boat.
- Ask `Harbour.footing(x, z)` for the height of whatever one could stand on (deck, jetty, shore). `Harbour.walk` is the same for the feet,
  and closes the way through hulls.
- With a line out the boat goes no faster than trolling speed, and `AnglerInput.trolling` tells the lure how fast it is pulled.
- `Session.roam()` moves fish that are far away to the waters around the boat, so that there is something to catch out there. Legends stay.
- `render/boats/` holds the models. Only the parts of a hull below the water line go into `LAYER_REFRACT`, and a lid keeps the water out of
  the inside. The water shader looks past a hull when it hides the bed. `render/wake.ts` is the foam behind a boat.
- In a headset the horizon stays level: the boat rolls under the player, and the room does not. Both grips held while seated in the paddle
  kayak are real paddling: the blades push where they are in the water.

## The menu

`src/ui/menu.ts` is the frame: the tabs, the level, the money. Each tab is a file in `src/ui/pages/` with a `Page` (an element
and `render()`), and `Host` in `pages/page.ts` is all that a page may ask of the frame. Another part of the game adds a page of its
own with `menu.add(tab, page)`. `render()` builds the page again after every change. `swap()` in `dom.ts` keeps the focus and
the scrolling, for elements with a `data-key` or `data-scroll`.

What the pages show comes from files without any elements in them, so that the menu in the headset (`vrMenu.ts`, drawn on a
canvas) shows the same: `tackleList.ts` and `boatList.ts` (what there is, and what can be done with it), `stats.ts` (numbers as
bars), `worldMap.ts` (the projection, the journey). Change these before you change a page.

- Every page but Today covers the view. `game.covered` is set then: the world stands still, and nothing is drawn.
- Pictures are found by name (`pictures.ts`): `public/assets/shop`, `fish` and `places`. `tests/menu.test.ts` fails while one is missing.
- `news.ts` shows messages. A message with `news` becomes a card, one without a line of text. `levelUp` becomes the banner.
- Styles: `theme.css` (colours, buttons, bars, the loading page), `menu.css`, `hud.css` (all that lies over the water).
- Travel on the flat screen loads the page again with `?at=`. `index.html` shows the photo of the place before the game is there.
## Contests, legendary fish and the hour

- `progression/contest.ts` draws three contests a day for each place (`contestsFor`) and runs one (`Contest`). What the rivals will catch is
  drawn at the start from the fish of the place, so they never react to the player. The clock only runs while someone plays.
  `Game.enterContest()` starts one, `Game.contest` is the one that runs, and `Progression.award()` pays. `ui/contest.ts` has the table on the
  screen (`ContestPanel`), the page of the menu (`contestPage`), the bite of the day (`forecastStrip`) and the story card (`legendCard`).
- `content/legends/<location>.ts` is the one big fish that people talk about. `Game.visitors()` lets it in during its hours
  (`Session.callLegend`), once a day until it is caught. It takes nothing but its `baits` (`Fish.only`), and always goes back into the water.
  `progression/legend.ts` says what the player has heard so far.
- `sim/forecast.ts`: twice a day, at other hours each day, all fish of a place feed harder. `Environment.conditions()` and the forecast read
  the same `peakAt`, so the forecast is never wrong, except for the weather. `Game.waitUntil(hour)` rests on the bank.

## Holding a fish

`sim/hold.ts` decides how a fish is held, from its species, length and weight: in the `palm`, in `one` hand, in `two` hands, or on the
`ground` with the angler on their knees (from about 18 kg or 1.3 m). `render/hold.ts` moves the fish and the hands: it is fetched from
the water, lifted, held, and then let go or kept. On the desktop `present()` chooses the pose. In a headset `follow()` lets the fish hang
between the real hands: turn a palm up under the fish and it rests there, take one hand away and it hangs from the other, dip it into the water
and it swims off. A giant lies on its side and can be heaved up at the head.

`render/grip.ts` closes the fingers. No grip is drawn by hand: each finger bends until it touches the body of the fish, whose shape
(`FishBody`) comes from the same numbers as the model. So a new species needs nothing extra, and `tests/hold.test.ts` checks every one
at its usual and its record weight. The rod and the auger use the same fingers through `Hand.fist()`. `Hand.arm()` places the elbow
between the shoulder and the hand. `handSkin.ts` paints the skin once per hand at the start.

`FishModel.held` bends the body around the grips. `Session.held` is the mouth of a landed fish, so that the line leads there.

**Paint before the frame.** `FishModel.paint()` renders the skin into a texture. Call it before the scene is drawn, never in
`onBeforeRender`: in a headset, drawing to a texture in the middle of a frame leaves the wrong camera for one eye.

## Light

Units are physical in proportion: the sun is about 20 before the atmosphere, the sky follows from it, and `sky.exposure` is
the camera. Do not add ambient lights to fix a dark scene: fix the albedo or the exposure.

`G.uAmbient` is the light that a flat ground gets from the sky. `Sky` measures it in each new cube map, so shaders that use this
number (distant trees, foam, snowflakes) agree with materials that read the cube map. Do not set it by hand. Northern lights
(from about 60 degrees of latitude, on clear nights), the halo and the mock suns are part of the cube map too, so they light the
ground and show in reflections. `G.uLamp` is the one lamp of a location. `surface()` adds its light.

**Night.** `core/astro.ts` says where the sun, the moon and the stars stand. `G.uSunDir` and `G.uSunColor` are the light that
casts shadows: the sun by day, and the moon once the sun is 3 degrees down. So everything that sunlight does (shadows, glitter,
caustics, glints on snow, lit clouds), moonlight does too, at no extra cost. To ask whether it is dark, use `G.sun`, never `G.uSunDir`.
`render/nightSky.ts` draws the 8800 real stars and the Milky Way. `develop()` in `render/tonemap.ts` takes the colour out of what is
too dim for colour vision, on the desktop and in a headset alike.

`render/headlamp.ts` is the lamp of the player (L, or a press of the stick of the rod hand). It has no shadow, because it sits beside
the eyes. `headLight()` in `render/globals.ts` gives its light at a point. `surface()`, the water and distant trees add it. A shader
of your own that uses `ATMOSPHERE_GLSL` can call it too, and `aerial()` draws the beam in mist. `Sky.glare` closes the eyes for lamps.

`render/precipitation.ts` draws falling snow and rain in a box around the head. The flakes stand still in the world, so both eyes
see them at the right distance.

## In a headset

- `Player.rig` is the room of the player, and `Player.feet` is where they stand. On the desktop the two are the same. Use `feet` for
  anything that depends on the place of the player. The feet follow the head, but not over the edge of a jetty or a boat.
- `XRControls.arrive()` puts the head over the feet, facing the way the player faces. It runs at the start, after a reset of the view by
  the headset, and from the Comfort page.
- When the rig moves or turns, the rod goes along through `Session.carry`. Without that a turn counts as a strike.
- `Game.head()` puts the camera between the eyes. Three.js would leave it in the left one.
- `input/comfort.ts` keeps the choices of the Comfort page: rod hand, turning, dark edge, chair. Ask `xr.rodHand` and `xr.freeHand`, and never
  assume left or right.
- `render/xrContext.ts` gives the headset smooth edges on medium and high, where the canvas itself has none.
- `Game.warmUp()` builds the shaders for the headset ahead, so that the first frame does not hang.
- `render/veil.ts` darkens the edge of the view while the stick moves the player.
- `Game.travel(id)` changes the place without leaving the headset: it fades out, shows a sign (`ui/passage.ts`) that stays put in the
  world while the head moves, takes the old place down (`leave()`, `render/dispose.ts`) and loads the next. When a place does not load,
  the player goes back to where they were. A location that keeps something outside `ctx.scene` must free it by itself.
- `render/body.ts` is the body one sees when looking down. It hangs from the head, bends its knees for whatever height is missing, and
  takes steps. The head and cap show only in the shadow and in the water. Arms begin at `body.shoulder(side)`.
- `core/pace.ts` keeps the frame rate of the headset. When frames come late, it goes down a level (`STEPS`): sharpness at the edge of the
  view, how often the mirror is drawn, the size of the picture. It goes up again only as a try. The Comfort page shows the level.
- Sounds that come from all around keep their direction in the world (`GameAudio.around`). Give every other sound a place.

## Quality levels

`core/quality.ts`: `low` for standalone headsets and phones, `medium` for graphics built into a processor, `high` for separate
cards. Force one with `?quality=low`. On the desktop the resolution also scales to hold the frame rate.

What was slow on a real integrated Radeon, so that it does not come back:

- Slivers. Triangles thinner than a pixel cost several times their area with multisampling. Distant ground needs few points.
- Texture reads per pixel. The ground reads two layers at most.
- Draw calls. Join small parts with `mergeStatic`, and use instances for anything repeated.
- Drawing what cannot be seen. The water is drawn first and hides its bed. Only the refraction view shows what is under it.
- Drawing what lies behind the player. `render/sight.ts` leaves out the parts of the land, the woods and the instanced crowds that are
  out of view. A static `InstancedMesh` with 24 copies or more, which casts no shadow, gets this by itself. Shadows need the things
  behind the back too, so a crowd that casts one is always drawn whole.

`speed.html` on the live site draws every place on the computer that opens it, and times it by day, at night with the headlamp and
with a landed fish (`?at=nile-aswan&quality=high` narrows it down). `node tools/speed.mjs --at nile-aswan` counts triangles and draw
calls without a graphics card, and lists the biggest meshes.

Budgets for one frame: high 6 M triangles, low 1 M for both eyes together. A headset on low draws the view and the refraction for
each eye, half a mirror and a quarter of a shadow map. By that count the ice has 0.6 M, the Bow River 0.9 M, the reef 1.1 M and the
Gamada 1.7 M (2026-12-24), and `core/pace.ts` makes up for the rest. Each location should stay below 25 MB of downloads.
