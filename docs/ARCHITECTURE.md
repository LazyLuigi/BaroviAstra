# World architecture

## From map to flight

The source edition draws a navigation chart once, when you first open the map. `src/atlas.ts` shades the elevation grid, draws rivers, lakes and roads, then caches the chart for subsequent visits. Vite detects an optional `public/map.webp` at startup. When present it supplies the background of the local map instead. The player marker, destinations, scene pins and click coordinates work the same way on both backgrounds.

The scene origin corresponds to pixel (768, 492) on the parchment map. North is −Z, east is +X and altitude is +Y. For a point (u, v), X = 8.5 × (u − 768) metres and Z = 8.5 × (v − 492) metres. The map marker uses the inverse functions. Including the border, the map spans a nominal 13,056 m by 8,372.5 m. The mists steer the drone back before it reaches the edge.

This scale preserves the image proportions within the project’s target dimensions. It shortens distances compared with the printed legend, where one hexagon equals a quarter of a mile. The map has no numerical elevation data. The terrain, plots of land, locations hidden on the players’ map and small eastern tributary are interpretations.

| Landmark | Pixel (u, v) | Detail |
|---|---|---|
| Eastern gates | 1428, 540 | Passage runs east–west |
| Village of Barovia | 1208, 608 | Road south of the centre |
| Ravenloft | 1095, 501 | Access via the western bridge |
| Tser | 1047, 605 | Camp on the east bank |
| Vallaki | 617, 316 | South of Lake Zarovich |
| Krezk | 157, 291 | Abbey at the northern end of the enclosure |
| Tsolenka Pass | 409, 734 | Above the gorge |
| Amber Temple | 587, 908 | Position inferred from the southern hairpin |

The paths in `src/hydrography.ts` are interpolated segment by segment. Water elevation varies with distance along each segment, with fixed levels at the lakes. A spatial grid speeds up queries in `src/topography.ts`. The same function drives the geometry, ground contact, vegetation exclusion zones and safe flight altitude.

## Rendering pipeline

1. `src/main.ts` synchronises the clock, controls, sound sources and weather settings. During export, an external process drives this clock.
2. `land.ts` updates ten nested grids with spacing that doubles from 0.8 m to 409.6 m. The rings meet at shared vertices. The module decodes the base elevation from `elevations.ts` and adds detail on demand.
3. `woods.ts` uses deterministic 108 m tiles. Close-up trunks and branches give way to simpler models whose crowns maintain a stable orientation as the drone flies overhead. `meadows.ts` groups nearby grasses and ferns. The mask comes from the colour of the canopy on the map. The module releases tiles outside the active radius.
4. `castle.ts`, `villages.ts`, `crags.ts`, `alpine.ts`, `crossings.ts`, `wetland.ts` and `encampment.ts` group surfaces by material and district. Masonry uses normals, computed UV coordinates and painted shadows. A grid of 32 m cells indexes collision volumes.
5. `freshwater.ts` stores flow directions as attributes of the water ribbons. High through Cinematic quality enable planar reflections near lakes and stretches of river with a suitable gradient. The shader filters small waves according to their projected size on screen. Rock bars, foam, spray and reeds are handled separately.
6. `air.ts` reconstructs rays from the camera axes and focal length. Depth gives the position along each ray. The sky depends only on ray direction and accumulated wind time. Each ray passes through a moving density field layered by altitude, distance from the ground and moisture. The sample count ranges from 6 to 30. Depth-aware reconstruction preserves spires and branches. Light, rain and particles share a clock. The sky panorama contains only clouds. Meshes form all visible terrain.
7. Compositing applies approximate local occlusion, height-dependent adaptation, optional motion blur and a filmic curve. At High quality and above, a final pass smooths edges. Rendering uses WebGL 2, GLSL programs and an HDR buffer where the browser supports it. The scene has no separate WebGPU pipeline. Foliage deformation and materials modified through `onBeforeCompile` depend on the WebGL path.
8. `pilot.ts` integrates the flight model and subdivides movement according to the drone’s radius. Acro mode integrates orientation as a quaternion. `director.ts` supplies paths, targets and focal lengths. The autopilot smooths curves and angles before take-off. A cosine deceleration brings the final turn to a close.
9. `audio.ts` synthesises stereo wind, bird calls, rain, motor noise, water sounds, bells and layers of music. Distance and camera orientation modulate the sounds. A Web Audio processor and the offline PCM renderer share the same mixer.

## Automatic quality

`quality.ts` tracks the user preference, current quality level and relative resolution separately. Auto starts at Ultra. Each measurement window spans at least 1.1 seconds of real time. The decision logic discards the slowest frame in each window. The display counts every frame. Loading, resizing, pauses, inactive tabs and the settings panel interrupt measurements. The animated main menu counts as flight time.

After two windows below 86% of the target frame rate, resolution may drop before rendering quality does. Below 56%, quality drops after the first valid window. Four windows above 96.4% allow a gradual recovery, with an eight-second delay after a drop. If an increase fails quickly, the controller blocks that step for 35 seconds. Resolution ranges from 68% to 100% of the reference resolution. Cinematic quality is available manually. Frame-by-frame exports retain their initial quality.

## Terrain and settlements

The ten rings in `land.ts` keep their spacing when graphics quality changes. The fine ring converges towards the plane of the parent triangle before reaching its outer edge. Blended attributes include elevation, normal, moisture and ground type. The main view, shadows and reflections use the same centre. Each of the nine possible positions of the opening in the parent grid has its own triangle index buffer. `alpine.ts` applies high-altitude snow directly to the terrain. Beyond the map, the land slopes down into the mists.

`ramparts.ts` follows two paths from the gate pillars. Walls, battlements and towers are grouped by section and material. Solid volumes and tree exclusion zones follow the same paths. The southern wall stops short of the water.

`herds.ts` shares body, head and limb meshes among animals. Ground heights beneath the hooves determine foot placement. `folk-sites.ts` describes twenty sites and the footprints of the camps. `folk.ts` builds wagons, canvas covers and articulated figures. Local paths, smoke and gestures follow the world clock. The nearest fire drives the flickering light. Crackling and bells come from fire centres and lead animals.

The fourteen `encounters` entries in `director.ts` supply the Scenes tab, links such as `?start=camp` and capture mode views. The 22 map landmarks and flight timings are independent of these entries.

## Flight controls

`pilot.ts` reads the four Mode 2 channels. The spring-centred gamepad profile maps the centre position to hover thrust, or 9.81 / 38 in level flight. The RC profile uses the full stick range and the AETR profile reorders the USB axes. Rotations are local to the drone. The pilot can set camera tilt independently, and Acro mode preserves the field of view. The stick display in Settings remains active while flight is paused.

## Tree distance

Each of the eight trunk and crown families has two meshes and a pair of views in a texture atlas. The meshes share the same trunk origin, size and rotation. The second simplifies the branching of the first. Distant crowns gradually shift from a side view to a top view. The orientation of the reflection camera or light leaves the thresholds unchanged.

| Quality | Detailed to simplified 3D model | Simplified 3D model to atlas |
|---|---|---|
| Low | 23–44 m | 77–142 m |
| Medium | 34–62 m | 115–195 m |
| High | 50–84 m | 155–268 m |
| Ultra | 64–105 m | 190–320 m |
| Cinematic | 76–122 m | 218–360 m |

Nominal ranges use the distance to the vertical line segment representing the trunk. A deterministic variation of ±5.5% staggers transitions. Increasing the focal length extends the range by up to 16%. Where ranges overlap, a fixed dithering pattern assigns each sample to a single level. Meshes retain their proportions. A margin around the field of view gives the engine time to update instances as the drone turns and rolls. Grasses, reeds, fences and village objects have their own visibility ranges.

## Colour and volumetric light

`grading.ts` precomputes seven RGB lookup tables of 25³ entries each in a WebGL 2 3D texture. Trilinear filtering stays inside each palette’s cube. The engine normalises spatial weights by map coordinates and altitude. Svalich keeps its fir greens and copper tones. Ravenloft favours slate and amber, the villages sunlit wood, the lakes silver, Berez peat, the mountains snowy blues and the west vineyard reds. Seeking restores the colours for that moment independently of the previous frame.

In `air.ts`, nearby rays integrate moisture and shadows cast by geometry at 5, 9, 13, 18 or 24 positions, depending on quality. A second integration samples openings in the cloud layer above the valley. Terrain and depth limit scattering. Use `?shafts=0&grading=0` to compare a view at the same location with both effects switched off.

## Flight, sky and lens

All 14 cinematic flights play at 0.7× their original speed. The 90-second introduction now runs for about 128.57 seconds and the 144-second Grand Tour for about 205.71 seconds. Manual flight keeps its own speed.

`src/timing.json` stores the speed and original route lengths. `src/timing.ts` converts between two time scales. Splines, animation, weather, lightning and lens deposits follow the original timeline. The interface, the `t` URL parameter, chapters, audio samples and export timestamps use playback seconds. Divide an original cue time by 0.7 to find its playback time. The supplied stereo mix follows this longer timeline.

For cinematic motion blur, `main.ts` samples the camera path at both ends of a 1/60-second interval centred on the requested playback time. This keeps the motion estimate independent of dropped frames, seeks and export order. In `air.ts`, the shader reprojects each visible surface point through both camera matrices, limits streak length and weights twelve samples by depth to reduce bleeding across edges. At the default **Motion blur** setting of 25%, the effective exposure spans 75–90% of the interval depending on camera speed. Multi-sample exports instead combine several rendered instants across a 270° shutter interval.

Routes 0 and 13 share the same timing across playback, capture and mixing. On route 13, camera position and gaze are set independently. The planner samples short segments and long crossings over the terrain. It unwraps angles before smoothing to avoid an unintended spin when crossing north. A forward and backward filter limits yaw rate as the drone leaves an ellipse. The other twelve flights retain their local atmosphere.

- `journey.ts` interpolates wind, solar time, clouds, mist and precipitation between cues. The wind integral can be recomputed independently of the previous frame. Seeking from the start to the middle of the lake gives the same air mass displacement as playing through the sequence. A single function positions the sun in the sky and in reflections. When the pilot takes control, free flight inherits the values of the last frame.
- `squall.ts` moves volumes of rain, snow and blowing snow through the scene. Relative velocity around the drone determines streak direction. `strike.ts` shares the time, location and branches of each lightning bolt across sky, reflections and audio. The mixer delays thunder by the distance to the strike divided by 343 m/s. The flashes occur as the camera passes the cues at 108.5, 114.9 and 117.2 seconds on the original timeline, or about 155.0, 164.14 and 167.43 seconds in playback.
- `lens.ts` samples the ground, water and two plumes of spray. Speed and proximity determine how much material lands on the lens. Rain adds a fourth component and washes away mud. The shader bends rays passing through drops, lights their edges and then composites the mud splashes. The centre of the lens receives fewer splashes. Free flight simulates deposits and their disappearance in real time. For both films, a history sampled at 30 Hz on the original timeline supports playback in either direction and out-of-order rendering.

## Cliffs and streets

The ledges in `gorge.ts`, the faces of Ravenloft’s rock pillar in `crags.ts` and the spurs in `scree.ts` have enough volume to change the skyline as the camera moves. Two crack patterns at different scales modify the normals of rock surfaces. Triplanar projections and moss deposits blend according to orientation. The Tsolenka boulders follow both banks beneath the bridge. Junipers take root on their edges. A row of smaller strata follows the slope behind the manor.

The houses retain their original positions. `patina.ts` creates a shared mask for seepage and materials along façades. `villages.ts` builds damaged structures, recessed openings and timber framing. `townlife.ts` adds 30 pedestrians, including nine pairs, 28 people at their posts and 32 installations. Their gestures and routes are scripted by hand. The rain setting affects the posture and position of customers near the stalls.

## Reproducing the build

The project includes precompiled terrain and vegetation atlas data. To regenerate them, run the following commands from the project root with Python 3, NumPy, SciPy, Pillow and Node 22.18 or later.

```sh
python tools/relief.py
python tools/needles.py
npm run check
npm test
npm run build
```

With no argument, `tools/needles.py` regenerates the tree atlas and preserves the existing woodland field. Supplying an image path also regenerates `src/wood-mask.ts` from that image.

The path check samples each flight at 60 Hz. It tests terrain, tree trunks and collision volumes. Intersections with individual leaves or architectural details can still occur. The test also checks that destination coordinates survive a round trip between map and world space.

## Sky checks

Three pairs of views cross the panorama seam, the longitude discontinuity and the zenith, respectively. The first two use offsets of ±0.00001 radians. The last crosses the vertical at ±0.000001 π radians. The script compares the top 280 rows of each image, clear of the terrain.

```sh
npm run film -- --out controle-ciel --width 768 --quality 2 --views seamLeft,seamRight,wrapLeft,wrapRight,poleLeft,poleRight
node tools/check-sky.mjs controle-ciel
```

## Depth reprojection for the showcase film

The native mode described in the guide computes every frame. The third-edition CPU render used 1,026 views to cover the original 144-second route. The interval depended on turns and movement relative to the surface. The 22 landmark times and the lightning flash near the castle were mandatory views. With 16-bit logarithmic depth and 14% overscan, the renderer could reproject the scenery into 8,640 successive drone poses. One extra pose at the end supported motion blur.

`tools/reproject.cpp` resolves visibility from the two adjacent views and looks for a third, earlier view if needed. It extends the background into newly exposed areas that still lack data. The centred virtual shutter uses depth and limits sample displacement. The original film used a 156° shutter. The current renderer uses 270° and `tools/render.mjs` schedules extra canopy views and lightning samples in playback time. Detail can be lost when the drone passes close to a foreground object or flies through a gorge. The method does not recompute independent object motion at each pose.

The commands below adapt the third-edition workflow to the current Grand Tour. At 60 fps, rounding up to a whole frame gives 12,343 frames, or 205.716667 seconds. This replaces the original `-t 144` limit. Use Bash, a C++17 compiler and FFmpeg. Allow more space than the original 2.5 GB of intermediate files for the longer flight. For a native render, see the [export instructions](FLIGHT-GUIDE.md).

```sh
set -o pipefail
npm run film -- --route 13 --rgbd --out calcul --quality 1 --width 896 --resume
npm run film -- --route 13 --audio --out calcul --quality 1 --width 896
g++ -O3 -march=native -ffast-math -std=c++17 tools/reproject.cpp -o calcul/reproject
calcul/reproject calcul | ffmpeg -f rawvideo -pix_fmt rgb24 -s 896x504 -r 60 -i - -i calcul/barovia-grand-tour.wav -vf 'scale=1920:1080:flags=lanczos:out_color_matrix=bt709,format=yuv420p,unsharp=5:5:0.36:3:3:0' -c:v libx264 -preset veryfast -crf 18 -color_primaries bt709 -color_trc bt709 -colorspace bt709 -maxrate 19M -bufsize 28M -g 120 -af apad -c:a aac -b:a 192k -t 205.716667 calcul/video.mp4
node tools/chapters.mjs calcul calcul/video.mp4 media/barovia-grand-tour.mp4
python tools/check-film.py media/barovia-grand-tour.mp4 calcul/places.json
```

`src/cinema-export.ts` provides a third path. It encodes native frames in the browser, uses the same clock for picture and sound and builds WebM seek indexes. The file stays in local memory during playback. Returning to the menu releases its temporary URL.
