# Development log

This log records each edition’s original timings, frame counts and test results. For current playback times at 70% speed, see the [flight guide](FLIGHT-GUIDE.md).

The supplied 1,536 × 985 px map defines the coordinate system. A uniform scale of 8.5 m per pixel preserves the proportions. The positions of individual buildings and their elevations are interpretations.

## Art direction

Late autumn, silver light and misty Carpathian forest. Keep the camera low at the gates, then climb facing the cliff. Target ratings are 10/10 for realism, 10/10 for density and 7/10 for signs of life. The references show layers of firs, almost black in the foreground and pale gray in the distance. The clouds have much stronger contrast than the valley haze. The houses have high roof ridges, and the road is only one or two facades wide.

## First edition

- Set up TypeScript, Vite and Three.js. Integrated the map and studied the photographs and geography.
- Assembled the terrain, 22 destinations, two flight modes, weather, the main route and twelve other flights. Checked WebGL 2 with software rendering. A test at 60 samples per second prompted the removal of several trunks and the relocation of a house. Smoothed the camera’s gaze over the cemetery.
- The first visual review led to adjustments to the tower silhouettes, cliff angles, roadside, vertical sky seam, fog falloff and vegetation density. Ground-level and aerial still checks and video export were in progress. Timings came from CPU rendering without an RTX card.
- Visually checked all 22 destinations. Corrected the arrival points for the abbey and Argynvostholt. All 13 flights passed the 63,073-pose check. The portable build loads the world from a local file.
- The first 90 s export rendered 1,080 views in 923.7 s and produced 5,400 presentation frames with a 48 kHz stereo track. Review showed foliage occasionally obscuring the path beyond the gates. The next steps were to rerender the clearing, check the street, then review the edit and final build performance.
- Revised the clearing and street and rerendered both the forest and street sequences. The film’s 5,400 timestamps are spaced 1/60 s apart. The 48 kHz AAC track covers all 90 seconds.
- Exported 33 stills at native resolution. Checked the reeds, wet rocks and riverbank reflections in seven new views. All 22 destinations are in place, with varying levels of detail. Every destination in the menu now exists.
- The final 13-flight test passed at all 63,073 positions. CPU tests showed about 1 fps in the 900 × 506 interactive check. At 1,152 × 648, the final series reached 858,266 triangles and an estimated 254 MiB. See [PERFORMANCE.md](PERFORMANCE.md).
- Built the static and standalone versions. The next development step was to measure the flight from the eastern gate into the forest on an RTX 4060 at High quality, 1,920 × 1,080, with adaptive resolution off. Compare frame times with the 16.67 ms budget before adjusting the vegetation radius.

## Sky, flight and landscape revision

- Reviewed the five Bottle Sea reference screenshots. Set up film checkpoints around the gate, bridge, street and emergence from the cloud.
- Reworked the spherical projection and mist. Viewport resizing waits for the next frame to begin. Cloud movement depends on accumulated wind. Taking control, seeking backward or pausing clears previous camera velocities.
- Checked the 3,928 m route and all 63,073 poses across thirteen flights. Revised the undergrowth, streets, paths, rocks, water and castle silhouettes.
- All 22 destinations are in place. Tser camp, the falls and the willows of Berez received a second pass, as did the abbey, manor, winery and peaks.
- Checked six sky views. The maximum difference was two levels per channel out of 255. Rendered all 39 final stills at 1,920 × 1,080. Compared with the references, the undergrowth and streets were darker. Fog reduced contrast in the distance.
- Verified the standalone interface in both languages, including the map, photo mode, flight mode switching and four timeline jumps. WebM playback depends on browser codec support. [PERFORMANCE.md](PERFORMANCE.md) describes the limits of the download tests.
- At Ultra quality, the stills showed median values of 130 draw calls and 58,238 trees in loaded tiles. The test machine used software rendering. Testing on an RTX 4060 remained outstanding.
- The presentation film used 739 views with depth data and the exact 5,400 poses along the route. [ARCHITECTURE.md](ARCHITECTURE.md) documents the resume commands. The verification script is `tools/check-film.py`.

## Third edition

- Linked the 22 stops in a single 144-second flight. The player retains the previous 13 flights. Use `?route=13` for direct access. The interface and the capture mode with the interface hidden share one clock.
- The forest has three levels of detail and two gradual transitions. The tree range setting is independent of overall quality. Close-up details retain their dimensions as they appear.
- Seven LUTs blend according to position and altitude. Added local volumetric lighting, breaks in the cloud cover, depth-dependent blur and intensity controls.
- CPU checks covered 71,714 flight positions, 210 transition views and 120 rotating views. All six sky checks passed. [PERFORMANCE.md](PERFORMANCE.md) contains statistics for the 22 Ultra views. Distant foliage, cliffs and small buildings still need refinement.
- Added an HD gallery of *The Grand Tour* and new views of the playable version. Canopy passes near 38 s, 82 s, 88 s and 98 s use a higher frame density. To resume offline rendering, follow [ARCHITECTURE.md](ARCHITECTURE.md) with the same working directory and `--resume`. Then check chapters and decoding with `tools/check-film.py`.
- Completed the MP4 check. All 8,640 frames decode at 60 Hz. Verified the 22 chapters, track durations and captions in both languages. The smaller 30 Hz copy passed the same checks across 4,320 frames.

## Fourth edition

- Auto starts at Ultra, adjusts quality and resolution independently, accounts for the target frame rate and smooths changes in tree range.
- The mountains have a single surface, shared edges and gradual transitions. Vertical differences stayed below 0.06 mm across all 1,656 grid changes tested.
- The two walls at the Gates of Barovia extend 1,003 m and 980 m. All 3,990 collision probes passed.
- Added Mode 2 Acro controls, a four-channel display, radio settings and support for gamepads and USB AETR. Tested simulated axes, keyboard, mouse and two-finger touch input.
- Eight pastures and twenty other sites house the 116 additions. Nine scenes are available from the map and in free flight. Checked positions, stereo playback, all 14 routes and all 22 destinations.
- Built the static and standalone WebGL 2 versions. [PERFORMANCE.md](PERFORMANCE.md) contains CPU rendering data. The presentation MP4 was still the third-edition film. Every map location was in place. Interiors and close-up details still needed work.

## Fifth edition

- Redrew the routes for both films. The main route’s 22 stops and all twelve local routes remain available. Ground-clearance checks, 71,714 poses and 14 map starting points all passed.
- Added shadows and low morning light, snow flurries, rain, storm clouds and a red sunset. Lightning over the lake brings delayed thunder. Mud, dew and water collect on the lens. Playback from a specific time used `?route=13&t=112`. Verified the journey settings and the option to disable lens splashes in the standalone page.
- Reworked the geology at Tser, Ravenloft, Argynvostholt and the mountain passes. Added ornaments, ruins, window glass and a flooded bell tower in Berez. Towns gained 58 residents and 32 structures and props. All 22 landmarks are in place. Most houses remain closed.
- Visually checked the approaches. Cleared the line of sight to the manor, raised the flight path at Baratok and toned down reflections on droplets. Rendered a 6.5 s stereo video excerpt over the lake and a gallery. [PERFORMANCE.md](PERFORMANCE.md) lists CPU rendering times. The complete new route is available in real time and for export. The previous full-length master remains the third-edition film.

## Next development step

On a computer with a dedicated graphics card, fly route 13 twice at 1,920 × 1,080. First use `?route=13&quality=auto`, then use fixed High quality with adaptive resolution off. Record frame times and quality changes at the gates and both peaks. Repeat the test on a phone, then check the endpoints and direction of all four channels on a physical USB radio.
