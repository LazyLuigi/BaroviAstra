# BAROVIA — Through the Mists

[BaroviAstra](../README.md) · [Flight guide](FLIGHT-GUIDE.md) · [Architecture](ARCHITECTURE.md) · [Performance](PERFORMANCE.md) · [Credits](ASSETS.md)

## Getting started

For a fresh checkout, follow the [source setup](../README.md#run-locally). The links below use the default Vite server on port 5173. To prepare a portable edition, first build the [original stereo master](../audio-master5/README.md#original-score).

Extract the archive and open `dist/Barovia.html`. To work on the source, run `npm ci` followed by `npm run dev`. Run `npm run build` to rebuild the static site and its standalone HTML file. Then run `python tools/release.py` to package the contents of `dist`, the source, the recorder, the stereo mix and selected stills in `Barovia-Cinema.zip` at the project root. The current engine plays the flights directly.

## Fifth edition

- From dawn to sunset, [The Grand Tour](https://lazyluigi.github.io/BaroviAstra/?route=13) takes you from the frost on Mount Ghakis through a storm over the lake to the glow of the castle. Links accept a start time in playback seconds. The lake at 112 s in the original film corresponds to [160 s in the local version at 70% speed](https://lazyluigi.github.io/BaroviAstra/?route=13&t=160). The weather follows the playhead as you scrub.
- Mud, dew and droplets collect on the lens according to surface type, altitude, speed and weather. In Settings, turn off **Lens splashes** for a clear view or disable **Journey weather** to set conditions manually.
- The falls, castle buttresses, mountain passes and cliff below the manor have three-dimensional rock formations. Mullioned windows, signs, stained plaster, collapsed roofs and a bell tower standing in the waters of Berez add detail to the towns and ruins.
- In the original cut, the main flight stayed below 5 m for 27.78 s and the introduction stayed below 3 m for 38.45 s. At 70% speed those stretches last about 39.69 s and 54.93 s, respectively.
- **Auto** starts at Ultra and adjusts quality to meet a target of 30 or 60 fps. Choose a fixed level in the **Video** tab.
- The mountains form a single rocky surface. All ten grids share matching edges and normals. The outer boundary drops away into the mist.
- Two crenellated walls and sixteen towers flank the eastern gate. The northern stretch runs 1,003 m and the southern stretch 980 m.
- **M → Scenes** offers fourteen starting points. The valley contains 26 cattle, 30 sheep, 15 residents and travelers, 4 zombies, 4 apparitions, 4 fires and 33 other scenery elements. Towns add 58 animated residents and 32 structures and props, including six market stalls, to those 116 placements. The total of 206 includes variants.

## Flying

- Drag to look around. Move with WASD or ZQSD. Use Space and Ctrl to climb and descend, Shift to boost and Alt for slow flight.
- Press F to enable Acro FPV. The left stick controls throttle and yaw, and the right controls pitch and roll. On a keyboard use WASD or ZQSD for the left stick and the arrow keys for the right. **Settings → Flight** shows the axes for gamepads and radios. Press R to return the drone to its starting position.
- Press M to open the map and C to see all fourteen flights. P freezes the atmosphere so you can compose a photo. H hides the instruments. Esc opens Settings.
- Click **Take control** or move a flight control to interrupt an automatic route. At the end of the route, free flight resumes at your current position.

## Films and rendering

- [The Grand Tour](https://lazyluigi.github.io/BaroviAstra/?route=13) visits all 22 landmarks. At 70% speed it takes about 3 min 26 s, up from 2 min 24 s in the original cut. Click the folded map during playback to choose a stop. Sound and playback controls remain available. H hides the entire interface.
- The introductory flight, [Through the Mists](https://lazyluigi.github.io/BaroviAstra/?route=0), now lasts about 2 min 9 s. The original ran for 90 s. All twelve local routes remain available in the menu.
- Devices with WebCodecs support can export either film as WebM. The [flight guide](FLIGHT-GUIDE.md) explains how to render a native MP4 with FFmpeg.
- The original hosted flight and local exports are based on the fifth edition. Its earlier Zarovich excerpt ran for 6.5 s at 832 × 468 and 24 fps. The previous full-length MP4 is the third edition, with 22 chapters and two place-name tracks. It used depth-based rendering followed by upscaling. Blur and fast movement can still soften branches.
- In **Settings → Video**, adjust tree distance, regional color grading, volumetric light in the mist and motion blur. The browser remembers these settings when storage is allowed. Cinematic motion blur uses scene depth and the camera positions at the start and end of a 1/60 s interval centered on each frame. At the default setting, the exposure spans 75% to 90% of that interval, depending on flight speed.

## Verification

The site and standalone version share the same terrain, geographical landmarks, textures and audio engine. All 22 destinations were reviewed from their approach angles. The original spatial test covered 71,714 poses across the fourteen flights and found no intersections with the collision volumes tested. Moving foliage and small ornaments can cross the camera’s field of view.

The fifth edition passed TypeScript checks and the production build. Standalone page tests covered language switching, all 22 pins on the embedded map, fourteen routes, switching flight modes, entering photo mode and hiding the interface. The [performance report](PERFORMANCE.md) covers the original CPU tests and current GPU-assisted recordings. See the [WebGPU comparison](WEBGPU.md) for the renderer study.

## Remaining work

1. **Close-up realism.** Repeated buildings, distant tree crowns, angular cliffs and the limits of reflections remain visible. Add house variants, scanned deciduous trees and more irregular rocky edges.
2. **Locations and inhabitants.** You can fly across the bridge and through the castle courtyards, hall, chapel and a gallery. Many houses remain closed. People and animals have local animations. Their silhouettes still look simple up close. Large solid objects have collision volumes, and the drone can pass through characters. The mill, ruins, vineyards and abbey would benefit from more interiors and historical detail.
3. **Geography and cinematography.** The terrain, hidden locations and eastern tributary are interpretations. The original introduction covered 4,152 m in 90 s and peaked at about 233 km/h. The twelve local flights reached at most 138 km/h. At 70% speed these peaks are about 163 km/h and 97 km/h. The Grand Tour compresses the long stretches between landmarks to cover 38.1 km in about 206 s, up from 144 s. Manual flight is capped at 150 km/h. A longer introduction could stay within that limit on the same route.
4. **Rendering.** The engine uses WebGL 2, local directional shadows, approximate indirect lighting and planar reflections on selected lakes and rivers. Clouds combine a sky panorama, procedural variation and volumes of mist. Work remains on WebGPU shader support, startup time and flicker in fine branches. The app uses WebP and JPEG textures and locally generated meshes.
5. **Validation.** Measure performance and power consumption on a dedicated GPU and a phone, and test with a physical controller. Render a fresh native 1080p60 master with multiple samples per frame on a GPU-equipped machine.
