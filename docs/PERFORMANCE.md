# Rendering measurements

## Current 0.7× edition on Apple M1 Max

The desktop recorder used Chrome in headless mode, WebGL 2 over ANGLE Metal and the Cinematic preset. Both tests used 1,920 × 1,080, 60 fps, one sample per frame, the depth-aware shutter and the prepared stereo master. Timings are rounded to the nearest second from the recorder logs.

| Clip | Video length | Frames | Render and save | H.264 and AAC encoding | Total including browser startup and shutdown |
|---|---:|---:|---:|---:|---:|
| Lake storm | 3.00 s | 180 | 12 s | 8 s | 27 s |
| Gates of Barovia | 5.58 s | 335 | 21 s | 13 s | 41 s |

Rendering includes CPU scene preparation, GPU rendering, pixel transfer, JPEG compression and writing the frames to disk. FFmpeg used the CPU for H.264 and stereo AAC. The [WebGPU comparison](WEBGPU.md) measures rendering separately on a smaller set of materials and geometry.

A separate 640 × 360 test covered the whole tour at 2 fps. FFprobe and FFmpeg confirmed 412 frames, the 22 English chapter titles and all 44 captions across both languages. In the standalone player the tour produced 12,344 camera poses at 60 Hz, including the endpoint. At the gates, enabling motion blur changed the frame. Rendering it again after jumping to the lake gave the same pixels.

Browser WebM tests used a small synthetic canvas and silent audio to exercise the encoder and muxer over both full durations. Decoding returned 6,172 frames for the tour at 30 fps and 7,715 for the introduction at 60 fps. A separate full 1080p60 export used the Cinematic preset and the local song mix. The renderer reused 335 frames from the opening shot and computed the other 12,008 frames. Encoding ran concurrently. The final MP4 passed `tools/check-film.py` with 12,343 decoded video frames, regular 60 Hz timestamps, 48 kHz stereo AAC, 22 chapters and 44 captions. The test found no black or duplicate consecutive thumbnails. The movie and its audio files stay local.

## Historical measurements and hardware

These tests ran on Linux with headless Chromium and WebGL 2 over ANGLE and Vulkan SwiftShader. The CPU rendered the pixels. The tests had access to neither an RTX 4060 nor a physical phone. The 60 fps target at 1,920 × 1,080 on High quality with an RTX 4060 still needs measurement. The 30–60 fps target on a mid-range system also needs verification.

The edition reports below preserve the original measurements, frame counts, timecodes and commands. They predate the change to 0.7× cinematic playback. For example, the original 144-second Grand Tour now takes about 205.71 seconds. Divide an original cue time by 0.7 to find its current playback time. Rendering times per image are measured costs and should be read as recorded.

## Fifth edition

### The 22 flight stops

Offline renders used High quality at 960 × 540 with flight motion blur enabled. Each time includes submission, software rendering, readback and PNG compression. The first view includes startup for several systems. Other tests used the CPU early in the run. The median across the 22 views was 2.35 seconds per PNG. This is not a prediction of GPU frame rate in flight.

| Stop | Draw calls | Triangles submitted | Estimated memory (MiB) | Seconds per PNG |
|---|---:|---:|---:|---:|
| Gates of Barovia | 174 | 2,768,683 | 405 | 8.17 |
| Village of Barovia | 277 | 1,919,194 | 405 | 2.76 |
| Tser Falls | 188 | 3,009,214 | 405 | 2.85 |
| Mount Ghakis | 27 | 772,102 | 453 | 1.42 |
| Lake Baratok | 247 | 2,493,040 | 459 | 3.08 |
| Vallaki | 407 | 2,858,268 | 459 | 2.95 |
| Lake Zarovich | 68 | 1,613,801 | 459 | 1.85 |
| Ravenloft | 59 | 1,223,352 | 459 | 1.85 |

To repeat the series, run `npm run film -- --software --route 13 --stops --shutter --quality 2 --width 960 --out controle`. The raw readings go to `controle/measurements.jsonl`.

### Flight paths and rendering

- Tests sampled 71,714 poses across 14 flights at 60 Hz. No contact was measured with the obstacles tested. Some secondary trees, animated foliage and ornaments lack collision volumes.
- The introduction covered 4,152 m in 90 seconds with a minimum clearance of 0.91 m. The drone spent 38.45 seconds below 3 m and 27.71 seconds below 2 m. Peak speed was 233 km/h.
- The Grand Tour covered 38,108 m in 144 seconds with a minimum clearance of 1.02 m. The drone spent 27.78 seconds below 5 m and 16.40 seconds below 2 m. Apparent speed reached 3,715 km/h on accelerated transitions. The 150 km/h limit applies only to manual flight.
- Weather and lens signals were compared in forward and reverse playback at 8,641 and 5,401 positions, including the endpoints. Checks covered three lightning strikes and their secondary flashes. In the six sky test views, the maximum difference across seams was 2 levels out of 255 per channel.
- The lake excerpt ran from 113.875 to 120.375 seconds. All 156 native H.264 frames at 832 × 468 and 24 fps decoded successfully at Medium quality. The audio track was 48 kHz stereo AAC. Audio and video each lasted 6.5 seconds. The check found no black frames or prolonged freezes.
- Tests of the standalone page in Chromium covered all 22 chapters, manual weather, saved lens splash preferences, map starting points, photo mode and a 375-pixel viewport width. The mobile view was simulated on a desktop computer.

## Fourth edition

### Rendering measurements

The 18 Ultra views were rendered at 1,920 × 1,080 with one temporal sample per frame on SwiftShader. Several checks ran in parallel. Time per PNG includes waiting for the render, reading pixels and compressing the image. These timings cannot predict the GPU frame rate in flight.

| View | Draw calls | Triangles submitted | Estimated memory (MiB) | Seconds per PNG |
|---|---:|---:|---:|---:|
| Gates and towers | 165 | 4,418,991 | 376 | 9.46 |
| Southern rampart | 120 | 3,829,458 | 376 | 9.62 |
| Village camp | 229 | 3,100,410 | 376 | 7.12 |
| Mill pasture | 146 | 1,784,438 | 376 | 7.65 |
| Cattle herd | 196 | 2,538,959 | 424 | 9.99 |
| Apparition | 112 | 3,956,799 | 424 | 13.10 |
| Mount Ghakis | 23 | 482,922 | 376 | 3.71 |

Across the 18 views, the medians were 133 calls and 9.54 seconds per PNG. The 933 active forest tiles held between 5,833 and 89,445 counted trees, depending on the viewpoint. The amount of geometry retained in memory grew along the route. Estimated memory use ranged from 376 to 424 MiB.

### Regression checks

- In the standalone file, Auto started at Ultra with a 60 fps target and reduced quality during flight. The algorithm test replays 30 and 60 fps targets, an isolated stall, sustained drops, a recovery and a failed recovery. The forest tests also cover fifteen whole or intermediate levels between Low and Ultra.
- Geometry checks covered 1,566,576 triangles, 17,424 seams and 1,656 samples switching grids. The maximum difference at a switch was 0.057 mm. This compares the same position at the moment of transition. It does not measure the absolute error of distant terrain.
- The gate and both walls passed 3,990 collision probes. The nine starting points, 116 placements and 71,714 poses along the fourteen routes passed the spatial check. The fire and bell audio renders are reproducible byte for byte.
- All three control profiles were simulated with independent axes. Tests covered both throttle endpoints, rotation, gravity, inverted flight, keyboard takeover and two simultaneous touch points. Physical tests with an RC transmitter and a phone remain outstanding.
- The standalone interface was checked in French and English. Controls responded for all 22 Grand Tour stops, all 14 routes, tree distance, switching flight modes and photo mode. The map and stick panel were inspected in a 375 × 790 viewport. The six sky test captures showed a maximum difference of 2 out of 255 per channel at the seams and zenith.

The following command reproduces the original series after a build with a WebGL 2 browser. The `--times` values use the fourth-edition timeline.

```sh
npm run film -- --out galerie --width 1920 --quality 3 --views camp,millFlock,southwall,ramparts,apparition,cattle,undead,sheep,vallakicamp,farmer,ground,forest --places 2,16,18 --route 13 --times 54.2,60,122.4
```

## Third edition

### The 22 Grand Tour stops

The series of 22 PNGs at 1,920 × 1,080 used Ultra quality on SwiftShader with motion blur off and other rendering tasks running in parallel. Measurements include buffer readback and PNG compression. The tree count includes instances prepared for rendering, some hidden or outside the frame. The memory estimate covers scene buffers and textures, excluding driver and JavaScript memory.

| Metric | Minimum | Median | Maximum |
|---|---:|---:|---:|
| Draw calls | 22 | 136.5 | 318 |
| Triangles including auxiliary passes | 398,816 | 2,045,830 | 4,582,749 |
| Trees prepared | 5,848 | 48,708 | 89,684 |
| Forest tiles | 933 | 933 | 933 |
| Estimated memory (MiB) | 348 | 396 | 403 |
| Rendering and export (ms) | 3,263 | 6,938 | 29,724 |

### Level-of-detail transitions

`tools/check-woods.mjs` examines instance attributes and the thresholds injected into materials. It steps through both transition zones in 21 increments for each of the five presets. Across all 210 views, theoretical mask coverage was monotonic. The maximum difference between the proportion selected on a 64 × 64 grid and the fade curve was 0.00121. Across 120 orientations and focal lengths, all 128,442 presence checks on 3,023 trees found the required levels. The test also changes tree distance independently while the camera remains still.

These checks evaluate the data sent to the GPU. They do not measure shape or lighting differences between the final 3D crown and its flat representation. Dithering can still be visible at low resolution. The woodland and street views are darker than the reference photographs. Atmospheric haze reduces contrast in the distance.

### Flights and colour grading

The 60 Hz check covered 71,714 positions along 14 routes without touching any tested volume. The 8,641 Grand Tour poses, including the endpoint, yielded a path of 37,191 m and a minimum surface clearance of 2.05 m. The drone came within 140 m horizontally of each of the 22 landmarks within ±3.5 seconds of the announced time. The castle and pass were framed from farther back. Time compression between stops produced a peak equivalent speed of 3,327 km/h. The manual flight speed limit remained in effect.

The combined weight of the seven lookup tables stayed within 0.000001 of 1. The maximum change in a single weight between consecutive poses was 0.0721, with a maximum of 0.0069 per metre on the measured segments. The three sky seams at High quality showed differences of at most two levels out of 255 per channel.

The standalone version was opened from the local file. Navigation tests ran in landscape and then in a 375 × 790 portrait viewport. They covered the built-in map, selection of all 22 stops, pause, pilot takeover, hidden interface, independent settings and duration selection for WebM export. The test did not cover a physical phone. The full 144-second WebM render in a hardware-accelerated browser remained untested.

### Grand Tour video

The showcase MP4 used 1,026 views at 896 × 504 with depth, Medium quality, a wider frame and 60 Hz poses. The renderer used a native engine view for every frame of the canopy passes from 37.38 to 37.88 seconds, from 81.55 to 82.22 seconds and around 88.37 seconds. Six extra views covered the exit from Krezk around 98 seconds. The output was upscaled to 1,920 × 1,080. Fast motion sometimes reveals stretching at the edges, especially on nearby leaves. The native capture command in the guide avoids reprojection between views.

```sh
python tools/check-film.py media/barovia-grand-tour.mp4 calcul/places.json
```

The main MP4 passed verification. All 8,640 H.264 frames had timestamps spaced 1/60 second apart. The video and 48 kHz stereo AAC track each lasted 144 seconds. The decoded peak was −6.01 dBFS. The test found no black frames or identical consecutive pairs among the 160 × 90 greyscale thumbnails. The largest change coincided with the lightning flash at 138 seconds. All 22 chapters and 44 captions matched the stop list in both languages.

The lightweight version retained the same chapters and captions. All 4,320 frames at 1,280 × 720 decoded at 30 Hz, with no black thumbnails or identical consecutive pairs. Both main tracks lasted 144 seconds.

The second argument is optional. It compares the text in both languages with the engine’s captions.

## Second-edition captures

The table summarises the capture system’s JSONL logs. Calls and triangles include auxiliary passes counted by Three.js. Timings cover rendering, image readback, compression and initial shader startup. Other tasks ran concurrently. Each series covered different views. Software rendering times provide no measure of GPU frame rate.

| Series | Images | Median time per image | Calls, median / max | Triangles, median / max | Forest tiles | Median trees |
|---|---:|---:|---:|---:|---:|---:|
| Initial check, 800 × 450, Medium | 13 | 1,056 ms | 49 / 157 | 846,266 / 1,274,432 | 333 | 23,438 |
| Sky and scenery check, 768 × 432, High | 16 | 1,841 ms | 38.5 / 214 | 551,479 / 2,858,040 | 553 | 41,681 |
| Gallery, 1,920 × 1,080, Ultra | 39 | 8,786 ms | 130 / 235 | 1,415,408 / 3,975,008 | 933 | 58,238 |

The Ultra series covered all 22 destinations, four close-ups and thirteen moments in the film. Seven images were rendered again after a final correction to the transition between clouds and mountains. The original medians were kept. The tile and tree counters cover the loaded area around the camera.

For the Ultra series, estimated memory use ranged from 342 to 397 MiB. `src/profile.ts` adds up buffers, textures with their levels of detail and the main render targets. It excludes the driver, compiled shaders, internal browser copies and other allocations.

## Second-edition sky and playback

The sky continuity test compares all three RGB components across six views. In the top 280 rows of 768 pixels, the maximum difference per channel was 2 out of 255 for each pair. The measurement evaluates local continuity at the zenith and around the seams. It does not cover differences between graphics drivers.

The thirteen routes were checked at 60 Hz. No collisions with tested volumes occurred over 63,073 positions. Minimum surface clearance during the introduction was 1.4 m. Camera speed peaked at 201 km/h, down from 292 km/h in the initial version. Maximum rotation between consecutive poses corresponded to 40 degrees per second. The other flights peaked at 138 km/h or less.

The standalone page was tested in the browser by seeking while paused to 1 min 22 s, 54 s, 3 s and 1 min 29 s. A short WebM test render of the scene at 1,280 × 720 was decoded, followed by tests of video seeking and render cancellation. The 90-second WebM container test used a simplified scene. The test browser blocked downloads from the player, even for a control text file. A full native WebM render on a device remained unverified.

## 90-second showcase film

The film followed the same path as the browser version. Both exports used engine-generated sound with a fixed simulation step. The [guide](FLIGHT-GUIDE.md) explains how to generate every frame at native resolution.

- The renderer used 739 WebGL 2 source views at 960 × 540 and Medium quality. Lighting and animation samples were 6 to 10 output frames apart outside the lightning sequence. The drone pose was evaluated every sixtieth of a second.
- The renderer reprojected depth samples into successive camera views, resolved visibility, applied a shutter effect and upscaled to 1,920 × 1,080 using Lanczos filtering. Fine details and motion can soften, especially around passing leaves or near water.
- The playable version includes the final adjustments to the horizon, camp, façades and vegetation. Video rendering began before those changes.

To check the generated file, run the following command with FFmpeg, FFprobe, Python and NumPy installed. The script checks presentation timestamps, stereo track duration, decoding of every frame and the presence of black frames. Branches and water eddies still need visual inspection.

```sh
python tools/check-film.py media/barovia-through-the-mists.mp4
```

## GPU test procedure

Open the production build at 1,920 × 1,080, set quality to High, turn off dynamic resolution and enable **Settings → Video → Performance**. In free flight, record frame times, actual resolution, tiles, draw calls and triangles. Test four situations separately. Fly between the trees at the gates, over Vallaki, along the lakeshore and through the chapel. Wait for shader compilation to finish, then record at least one minute per situation. At 60 fps, the total frame budget is 16.67 ms.
