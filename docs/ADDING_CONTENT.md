# Adding content

## A location

1. **Real land around it.** Pick coordinates on the water and a cloud-free month:
   `pip install rasterio mgrs pyproj scipy pillow numpy`
   `python3 tools/build_backdrop.py nile-aswan 24.0600 32.8750 --month 2023-03`
   Skip this for open sea, and leave out `backdrop`.
   For steep mountains add `--dem copernicus`, which has fewer gaps than the default. `--snow` also suits any place with white
   peaks, and `--neutral-shadows` then takes the blue out of dark slopes. Sharp summits are always blunt in the data: carve them
   again in `build(ctx)`, as `rio-vueltas/massif.ts` does for Fitz Roy.
   By the sea, add `--sea`: y = 0 is sea level, and the sea gets a bed. Set `backdrop.minHeight` to -60 to match. Where the
   elevation data is good (Norway, the Alps, the USA), `--zoom 14 --extent 14000 --height-size 1536` gives much sharper peaks.
   Steep mountains leave black shadows in the satellite picture: `--lift-shadows` fills them.
   For a wide river with islands, `tools/build_nile.py` also reads the real shorelines, plants and current from the satellite.
   With snow only on the peaks, add `--snow-peaks`: the snow stays white and the forest below keeps its colours.
2. **Ground and models.** Browse https://polyhaven.com (CC0), then
   `node tools/polyhaven.mjs texture desert-sand sand_01`
   `node tools/polyhaven.mjs list island_tree_01` and `... model <name> <assetId> --nodes ... --tris ...`
   Behind a proxy, set `NODE_USE_ENV_PROXY=1`. Give shared assets general names, and reuse what is already there.
   Check that the texture's real size matches `scale`. Grass is built in code: `@meadow`, `@sedge`, `@coiron`. Add kinds in `render/grass.ts`.
3. **The place.** Copy `src/content/locations/bow-river/index.ts` to a new folder. The important functions:
   - `height(x, z)`: the bed below 0, the land above. It must be smooth and fast, because it runs millions of times.
   - `floor(x, z)`, optional: where the angler stands on a jetty, a boat or the like. Return null to stand on the ground.
     Steps higher than about 0.4 m cannot be climbed.
   - `dock`, optional: the boats for hire. `boats` lists their ids, `jetty` is a floating jetty (`x`, `z` on the shore, `heading`, `length`),
     and the boats find their places along it. Without a jetty give each boat one of the `berths` (`x`, `z`, `heading`), for example on a
     beach. `sign` is the board with the prices. Leave it out where a boat makes no sense, such as on ice. `tests/boats.test.ts` checks
     that every berth floats and that one can walk to it.
   - `flow(x, z)`: the current in m/s. Return `[0, 0]` for a lake.
   - `water`: absorption and scattering per metre give the colour. Clear alpine `[0.36, 0.055, 0.075]` with little
     scattering. Silty rivers scatter about `[0.5, 0.35, 0.15]`. Sea water absorbs about `[0.35, 0.05, 0.03]`.
     `windExposure` is 0.3 for a sheltered river and 1 for open sea.
   - `build(ctx)`: anything special, such as an ice sheet, a boat, ruins or animals. Use `surface()` for its materials.
     `ctx.viewer` and `ctx.density` say where the player stands and how much weak hardware can take. Lofoten shows how to build
     houses, jetties and boats from planks (`lofoten/kit.ts`) and how to place kelp.
     `ctx.lamp(x, y, z)` places the one lantern that lights up at night. `chelatna-ice/camp.ts` is an example.
   - `moonAge`, optional: days since the new moon on the player's first day. 12 is a bright moon in the evening and a dark, starry
     hour before dawn. 0 is a night full of stars. Things that glow at night should watch `G.sun.value.y`, as `uSunDir` is the moon then.
   - `ice`, optional: a frozen lake. See below.
   - For a warm coast: `tools/build_keys.mjs` grows the mangroves and coconut palms and paints seagrass and pale coral sand.
     Ground under water is drawn at half its brightness, because it is wet, so give a white seabed a `tint` near 1.
     `florida-keys/shape.ts` shows how to lay out low islands on the open sea without a `backdrop`.
     `thingvallavatn/horizon.ts` shows how to draw mountains that stand far beyond the backdrop, and `uplands.ts` how to give hills
     between 100 m and 1 km more shape than the elevation data has.
   - For a coral reef: `tools/build_reef.py` reads the depth of clear water and the share of coral from satellite pictures, and
     `tools/make_reef.py` draws the sand, rubble and coral textures. `great-barrier-reef/corals.ts` grows the corals. Small fish that
     should be seen from a boat need 15 cm or more, over sand and within 9 m, because the ripples hide anything finer.
   - For a wet southern forest: `tools/make_fiordland_plants.mjs` grows tree ferns, beeches, rimu, rata and flax. `tools/plant_kit.mjs` holds the
     parts for scripts like it: tubes, blades, leaf pictures and bark. `milford-sound/build.ts` has waterfalls and cloud that hang on real slopes.
4. **Look at it.** Take pictures at dawn, noon, dusk, night and in rain, along the water, down into it, and back at the shore:
   `node tools/shot.mjs shots/dawn.jpg --at <id> --js "g.env.hour = 6.3; look(338, -3)"`
   Compare with photographs of the real place.

Bow River is the bar: no visible texture repeats, no bare edges between ground types, plants down to the bank, stones in the
shallows, and a view worth sitting in front of.

### Its picture

`node tools/places.mjs <id>` takes the photo for the map, the menu and the way there (about 2 minutes, with `npx vite` running).
Choose the view with `--yaw`, `--pitch`, `--hour`, `--weather`, `--x` and `--z`. The pin on the map follows from `lat` and `lon`.

### A frozen lake

Copy `src/content/locations/chelatna-ice/`. `height` stays the bed of the lake. `ice` lays a sheet over all of the water: its
thickness, how far it stands out (about 8 % of the thickness), the snow on it, and the holes that are there from the start. The
game then walks on the ice, drops the line down a hole, and lets the player drill more.

- A ground layer with `ice: true` is clear ice. Use the texture set `lake-ice`: it holds cracks, bubbles and frost, not a colour.
- `snow` (0..1) covers trees and stones. `exposure` corrects the camera where white ground would come out grey or burnt.
- `python3 tools/build_backdrop.py <id> <lat> <lon> --month 2021-04 --snow` keeps the brightness of snow in the satellite picture
  and takes out the shadows of the mountains. Pick a day with a high sun.
- `tools/make_snow_ice.py` draws the textures of snow and ice.
- Give the rods and lures for it `ice: true`.

## A fish

Add a file in `src/content/species/`. Use real numbers: common and record weight, `lengthK` from a length-weight table
(`length / weight^(1/3)`), depth and temperature.

`look` shapes the model and paints its skin. `src/content/fishLook.ts` explains every field. Start with `form`, `depth`, `width` and
the colours, then compare with photographs of a live fish and add what is missing (`marks`, `barbels`, fins, `scales`):

`node tools/fish.mjs shots/fish.jpg nile-perch,nile-tilapia` (a few seconds, with `npx vite` running). `--view three|front|top|other`
turns the fish, `--zoom 4 --u 0.1` looks closely at the head. `form:catfish` shows a plain example of a form.

`node tools/hold.mjs shots/held.jpg nile-tilapia,nile-perch:60 --view eye,front,below` shows the fish in the hands (15 to 25 seconds).
The number is the weight in kg. The hands find their own grip, so this is only to see that it looks right.

`activity`, `diet` and `retrieve` decide which tackle works. `tests/sim.test.ts` checks that every location has a fish that
the tackle in the shop can catch.

Its character follows from those numbers: how it bites, which retrieves it likes, how it fights. Say more in the optional
`behaviour` where the real fish is known for something, and leave out the rest:

- `bite`: `slam`, `inhale`, `peck` (taps first), `run` (swims off with the bait, wait before you strike) or `lift`
- `retrieves`: `steady`, `stopGo`, `twitch`, `liftDrop`, `crawl`, `still`. 1 is neutral, 1.4 a favourite
- `moves`: `run`, `dive`, `bulldog`, `shake`, `jump`, `roll`, `circle`, `charge`, each 0..1. A tarpon has `jump: 1`
- `mouth`: 0 soft (the hook tears out) .. 1 bony (a weak strike does not go in)
- `schooling`, `curiosity` (comes to a splash), and `cruise` in m/s for fish that patrol a lake or the sea

## A legendary fish

Every location has one in `src/content/legends/<location id>.ts`, and a test fails without it. Choose a species of the place and a weight between
its trophy and its record. `baits` are the only things that it takes, so its species must eat all of them. `hours` says when it is there.
The three `clues` are told after 1, 5 and 12 fish caught there. The last one should give away the hours. Invent the name and the story.

## Tackle and weather

Add a file in `src/content/tackle/` or `src/content/weather/`. Forces are in newtons (1 kg of drag is 9.81 N), masses in kg.

The shop, the menu in the headset, the jobs and the advice for each place all read the same lists, so new tackle and new
locations show up in them on their own. Some rules:

- `price: 0` means that everyone has it and that it never runs out. Give everything else a price. Lures, floats, hooks and
  leaders are lost when the line breaks, a bait is gone after a bite, and rods and reels wear down.
- `unlockLevel` belongs to tackle. A location's `unlockLevel` is only a hint in the menu: every place stays open.
- The shop needs a picture of it: start `npx vite`, then `node tools/shop.mjs new` takes one of everything that has none, new
  fish included. `--sheet shots/a.jpg` shows them without writing anything. What looks wrong gets a model in `tools/studio/models.ts`.
- `src/sim/rig.ts` combines the parts on the rod. Hook sizes: 10 is small, 1 is medium, -4 stands for 4/0.
- A rod or lure with `ice: true` is only offered where people fish through the ice.
- Give a species with sharp teeth `teeth` (0..1). It bites through every leader that is not wire. (`look.teeth` only draws them.)
- `value.credits: 0` protects a species: it cannot be kept.
- Groundbait (`type: 'groundbait'`) draws the fish that eat one of its `likes`.
- Weather with `snow` (0..1) lets snow fall in place of rain.

## A boat

A boat is a file in `src/content/boats/`: name, size, weight, top speed, how it is driven (`paddle`, `pedal`, `tiller`, `wheel`), rent, price
and level. Name it in the `dock` of the places that should have it. The shop and the inventory show it on their own. Its deck is in
`src/sim/deck.ts` and its model in `src/render/boats/`, one for each way of driving. Look at it with
`node tools/boat.mjs shots/a.jpg <id>`, without a location, and run `tests/boat.test.ts`: it drives every boat.
`node tools/shop.mjs new` takes its picture for the shop.

## Animal sounds

Each animal voice is a file in `src/audio/calls/`, built sample by sample with the tools in `src/audio/synth.ts`. Copy one,
and a location can use it by its id: `ambience: { ..., insects: 0.8, calls: { 'howler-monkey': 0.3, 'tree-frog': 12 } }`. The
number is how often a minute it may call. `when` in the file says at which part of the day it does. `insects` is cicadas by day
and crickets by night. In `build(ctx)`, `ctx.sound(id, x, y, z)` plays one at a place, for an animal that can be seen or a
sound that is no animal. `tests/audio.test.ts` checks every voice.

## Check that a beginner catches something

`tests/novice.test.ts` plays as someone who casts out, reels at the default speed and lifts the rod when told to. Give the first
places in the menu the same test. If it fails, look at `retrieve.speed` (a lure at the default setting moves at about 0.75 m/s),
at the depth of the fish against the depth of the lure, and at the number of fish within casting range.

Shrubs that shape the view should set `impostor: true`, so that they stay visible in the distance. `tint` corrects leaf colour.
`lenga-a`, `lenga-b` and `nire` are broadleaved trees with nearly white leaves (`tools/make_beech.mjs`), so `tint` alone gives the season.
