# BAROVIA — Through the Mists

[Project overview](../README.md) · [Desktop recorder](../LIRE-MOI.txt) · [Map and engine](ARCHITECTURE.md)

![Castle Ravenloft seen from the valley](../media/stills/ravenloft.jpg)

The gates vanish behind you. On your left, a gap in the beeches leads down to a stream. Follow it under the stone arch, pass the first houses and look for the bell tower. Beyond it, to the northwest, the mist lifts.

## First flight

From a source checkout, run `npm ci` and `npm run dev` with Node.js 22.18 or newer. The flight links below open the public simulator. For local testing, append the same query string to the URL printed by Vite. For offline use, run `npm run build` and open `dist/Barovia.html`.

If you have the portable edition, extract the entire archive and open **dist/Barovia.html** on a computer with a WebGL 2 browser. This file contains the engine, terrain, textures, sound and fonts. You can fly without an internet connection. The main menu opens in English by default. Choose **FR** or **EN** to change languages. The browser remembers your choice when storage is available.

Choose **Enter Barovia** to start a free flight facing the castle. For the approach from the gates, select **Cinematic flights → Through the Mists**. This introduction lasts about 2 min 9 s. Move the drone or click **Take control** to fly at any point. The flight switches to manual control above the keep. Twelve shorter local itineraries run from about 1 min 29 s to 2 min 34 s.

Click once to enable sound. The drone motors are silent by default. Raise **Settings → Sound → Motors** to hear them. Separate sliders control the environment and music.

| Svalich Woods | The main street |
|:---:|:---:|
| ![Forest road](../media/stills/view-forest.jpg) | ![Village houses](../media/stills/view-ground.jpg) |
| **Ravenloft bridge** | **Lake Zarovich** |
| ![Bridge towers](../media/stills/view-bridge.jpg) | ![Boat by the landing](../media/stills/08-lac-zarovich.jpg) |

## Record a film on your computer

The following shortcuts use the **portable edition** or a checkout with a [prepared stereo master](../audio-master5/README.md) and a compiled site. For a fresh checkout, use [Camera export](#camera-export) to render with procedural audio.

On Windows, double-click **RECORD.cmd** after extracting the archive. The original **ENREGISTRER.cmd** command still works. On macOS or Linux, use Node.js 22.18+, Chrome or Chromium and FFmpeg. The [quick start guide](../LIRE-MOI.txt) covers dependencies, options and interrupted renders.

| Windows PowerShell | macOS or Linux | Output |
|---|---|---|
| `.\RECORD.cmd --test` | `npm run cinema:test` | Three seconds of the storm over the lake in `media/Essai.mp4` |
| `.\RECORD.cmd` | `npm run cinema` | Full 1080p60 film with stereo mix, chapters and optional subtitles in `media/Barovia-Cinema.mp4` |

The recorder uses the bundled site and the [stereo master](../audio-master5/README.md). If you have prepared the local song mix in `media/barovia-tour-mix.wav`, it takes precedence. Add `--original-mix` to use the original score. It renders the scene on the GPU and encodes video and audio on the CPU. You can skip the development and advanced export instructions if you only want to fly or record this edition.

## A day in 3 minutes and 26 seconds

[**Start The Grand Tour**](https://lazyluigi.github.io/BaroviAstra/?route=13) · [Fly without the interface](https://lazyluigi.github.io/BaroviAstra/?route=13&hud=0)

| [Early morning on the Ivlis](https://lazyluigi.github.io/BaroviAstra/?route=13&t=20) | [Snowstorm on Ghakis](https://lazyluigi.github.io/BaroviAstra/?route=13&t=71.429) |
|:---:|:---:|
| ![Dawn beneath the bridge](../media/stills/aube-ivlis.jpg) | ![Flying through snow](../media/stills/neige-ghakis.jpg) |
| [**Storm over Zarovich**](https://lazyluigi.github.io/BaroviAstra/?route=13&t=160) | [**Ravenloft at sunset**](https://lazyluigi.github.io/BaroviAstra/?route=13&t=190) |
| ![Lightning over the lake](../media/stills/orage-zarovich.jpg) | ![Last light on the towers](../media/stills/soir-ravenloft.jpg) |

Morning gold turns to sunset red. The first snowflakes appear on the climb to Ghakis. After the mountain passes, rain sweeps across Vallaki. Three lightning strikes mark the approach to the lake and the crossing. The last snow from Mount Baratok melts away before the climb up the cliffs. Click **Take control** to keep the current conditions. To direct light and weather during playback, uncheck **Settings → Weather → Journey weather**.

Fly low over ruts and mud sticks to the glass. Over grass, finer beads of dew appear. Close to the water, droplets bend light and slide down the lens. Rain washes the mud away. Turn off **Settings → Video → Lens splashes** for a clear view, including in browser exports.

### The Grand Tour

Choose **Cinematic flights → The Grand Tour** to visit 22 landmarks in one uninterrupted 38.1 km flight. The drone speeds up over long distances and slows on each approach. It circles the mill and Yester Hill, ducks under the bridge and skims the vines. It spends about 39.7 seconds below five metres, including 23.4 seconds below two metres.

All 14 cinematic flights play at 70% of their original speed. Manual flight retains its original speed. The player, chapter menu, `?t=` links and export tools all use elapsed playback seconds. For a cue from the original hosted edition, divide its time by 0.7. The local links in this guide use the new timing.

Choose a stop from the folded map at the top of the screen. On a direct link, click the speaker to enable sound. To hover over a landmark, pause the film, choose the place, then click **Take control**. **H** hides everything, including labels. The complete MP4 has English chapter titles and separate English and French subtitle tracks.

| Time | Landmark | Time | Landmark |
|---|---|---|---|
| 0:02.9 | Gates of Barovia | 1:35.7 | Tsolenka Pass |
| 0:07.9 | Svalich Woods | 1:42.9 | Lake Luna |
| 0:17.1 | Village of Barovia | 1:54.3 | Yester Hill |
| 0:24.3 | Ivlis River | 2:02.9 | Wizard of Wines |
| 0:31.4 | Tser Pool | 2:11.4 | Krezk |
| 0:39.3 | Tser Falls | 2:17.1 | Abbey of Saint Markovia |
| 0:48.6 | Old Bonegrinder | 2:27.1 | Lake Baratok |
| 0:59.3 | Argynvostholt | 2:37.1 | Vallaki |
| 1:05.7 | Ruins of Berez | 2:44.3 | Lake Zarovich |
| 1:17.1 | Mount Ghakis | 2:57.1 | Mount Baratok |
| 1:25.7 | Amber Temple | 3:18.6 | Castle Ravenloft |

## Along the road

On the map (**M**), the **Scenes** tab offers fourteen free-flight starting points. Choose a scene and click **Fly here**. Press **R** to return to the starting point. You can also start from these links.

| [Rampart walk](https://lazyluigi.github.io/BaroviAstra/?start=southwall) | [Campfire near the village](https://lazyluigi.github.io/BaroviAstra/?start=camp) |
|:---:|:---:|
| ![South wall](../media/stills/view-southwall.jpg) | ![Barovian campfire](../media/stills/view-camp.jpg) |
| [**The mill**](https://lazyluigi.github.io/BaroviAstra/?start=millFlock) | [**Lady of the mists**](https://lazyluigi.github.io/BaroviAstra/?start=apparition) |
| ![Mill pastures](../media/stills/view-millflock.jpg) | ![Apparition by the ruins](../media/stills/view-apparition.jpg) |

| [Vallaki market](https://lazyluigi.github.io/BaroviAstra/?start=stalls) | [Below the falls](https://lazyluigi.github.io/BaroviAstra/?start=waterfall) |
|:---:|:---:|
| ![Market stall under its awning](../media/stills/etal.jpg) | ![Cascades at Tser](../media/stills/embruns.jpg) |

Find the merchants in [Barovia](https://lazyluigi.github.io/BaroviAstra/?start=market), the small [market in Krezk](https://lazyluigi.github.io/BaroviAstra/?start=krezk) or the [castle cliff](https://lazyluigi.github.io/BaroviAstra/?start=nearface). Across the towns, 58 residents fill the streets and stalls. Turn up the rain to watch customers seek shelter.

The walls at the Gates of Barovia run 1,003 m north and 980 m south. Follow the sixteen towers to the Ivlis. Near the villages, listen for livestock. Young animals take a few steps while the adults graze and raise their heads as the drone passes. Travellers guard the wagons around four campfires. The dead appear away from the roads.

## Controls

| Action | Default control |
|---|---|
| Move | WASD on QWERTY, ZQSD on AZERTY |
| Look around | Drag in the scene or use the arrow keys. Double-click to lock the mouse |
| Climb and descend | Space and Ctrl |
| Boost and slow down | Shift and Alt. The wheel adjusts cruising speed |
| Roll | Q and E on QWERTY, A and E on AZERTY |
| Switch between Acro and stabilised flight | F |
| Map and destinations | M, then select a diamond, a name or a point on the map and click **Fly here** |
| Watch a guided flight | C. Space pauses or resumes playback |
| Photo | P freezes the landscape. Reframe the view, adjust blur and click **Capture** to save a PNG |
| Hide or restore instruments | H. On touchscreens, tap the eye to hide them and touch with two fingers to restore them |
| Return to the starting point | R |
| Open settings or close a panel | Esc. With the mouse locked, the first press may release the pointer |

Reassign flight keys in **Settings → Keys**. On a phone in stabilised flight, the left stick moves the drone, the right stick turns the camera and the vertical buttons change altitude.

### Acro FPV in Mode 2

Press **F** or enable **Settings → Flight → Acro FPV**. The sticks control thrust and angular rates. With the sticks centred, the drone holds its attitude. Try it first high above the lake.

| Stick | Axis | QWERTY | AZERTY |
|---|---|---|---|
| Left vertical | Increase and decrease throttle | W and S | Z and S |
| Left horizontal | Yaw left and right | A and D | Q and D |
| Right vertical | Push to pitch down, pull to pitch up | ↑ and ↓ | ↑ and ↓ |
| Right horizontal | Roll left and right | ← and → | ← and → |

The mouse controls pitch and roll. The wheel trims throttle. Space and Ctrl also adjust throttle. On a keyboard or touchscreen, throttle stays at the selected value when you release the control. The flight display shows the stick position as a percentage.

Move the sticks in **Settings → Flight** to check all four axes. With **Gamepad**, a spring-loaded stick at centre provides hover thrust in level flight. **RC · Mode 2** uses the full travel of the left stick. **USB · AETR** expects roll, pitch, throttle and yaw, in that order. Reverse throttle and pitch if needed. Detection depends on the axes the browser receives from your device.

Acro keeps the field of view fixed. Camera tilt adjusts separately from 0 to 60°. At rotation rate 1, full stick deflection gives 360°/s in pitch and roll and 250°/s in yaw. Flight assist is off by default.

## Finding your way

North stays at the top of the map. The arrow shows your position and heading. From the Village of Barovia, the road climbs west towards Tser. Take the mountain fork to reach the castle bridge. From Vallaki, Lake Zarovich lies north, Krezk west and Mount Ghakis south. The map and all 22 destinations share the terrain’s coordinate system.

The source edition draws the chart from relief, roads and waterways. A local build can use a separate parchment illustration. The map spans about 13.1 × 8.4 km including its border. Distances are uniformly compressed relative to the parchment scale. Elevations and sites missing from the map are interpretations. An eastern tributary lets you follow the water from the gates. The introduction follows this geography at speeds above the manual flight limit of 150 km/h.

Find ten atmosphere presets under **Settings → Weather**. Try **Ravenloft Thunderstorm** from the castle bridge, then **The Last Light of Day** by the lake. Adjust time, wind and precipitation independently.

## Image quality

**Settings → Video → Quality → Auto** starts at **Ultra** on every launch. Choose a target of **30 or 60 fps**. The default is 60 on desktop and 30 on devices whose primary pointer is a touchscreen. After measuring performance, the engine lowers quality if necessary and raises it once frame rates stabilise. **Performance** displays the active preset, frame rate and rendering resolution during flight.

Five fixed levels are available. **Dynamic resolution** adjusts the internal image size independently. Turn it off to lock the resolution too. Start with `?quality=auto` or use `?quality=0` through `?quality=4` for Low, Medium, High, Ultra or Cinematic.

### Forests, lighting and motion blur

In **Settings → Video**, adjust **Tree distance** separately. The displayed distances mark the transition from 3D trees to flat silhouettes. With automatic tree distance at High quality, detailed trees remain visible to about 50 m. Simpler 3D trees take over to about 84 m. Distant silhouettes begin blending in at 155 m and the transition ends near 268 m. Thresholds vary with the tree and focal length.

**Regional colours** controls seven palettes that blend according to position and altitude. **Volumetric light** controls rays through the mist. To see the effect, look at the backlit trees by the gates and turn both settings down to zero.

**Motion blur** has its own slider. Each cinematic frame uses the camera path on either side of the current time. Depth checks keep nearby branches from smearing across the sky. The default 25% slider setting gives an exposure of 75–90% of a 60 Hz frame, depending on speed. Set the slider to zero for a sharp image. The browser remembers all three intensities and the tree distance when storage is available.

## Development

Use Node.js 22.18 or later and npm. Run the following commands at the project root, alongside `package.json`.

```sh
npm ci
npm run dev
```

Open the address printed by Vite. To check the project, build the static version and preview it, run

```sh
npm run check
npm test
npm run build
npm run preview
```

The build produces a static site in `dist/` and a self-contained `dist/Barovia.html`. Serve `dist/index.html` over HTTP or open the standalone file directly. Rebuild after source changes before recording or sharing the local copy.

## Save a film in the browser

Choose **Cinematic flights → Save the film**, select the flight and resolution, then click **Render film**. Keep the tab open. The browser synthesises the soundtrack before rendering each frame. The progress bar shows the number of frames ready. When rendering finishes, use the player to review the film and download the WebM.

| Flight | Duration | 720p30 | 1080p60 |
|---|---:|---:|---:|
| The Grand Tour | 205.71 s | 6,172 frames | 12,343 frames |
| Through the Mists | 128.57 s | 3,858 frames | 7,715 frames |

The export keeps the quality level active at the start. The button appears when WebCodecs can encode VP8 or VP9 with Opus. Rendering can take much longer than playback on a slower device. Click **Cancel** to return to the previous view.

## Camera export

Add `?hud=0` to the page address for a clean recording. Use `?route=13&hud=0` for the whole tour, `?route=5&hud=0` for the lake flight or `?cam=hero&hud=0` for a fixed view of the castle. The `quality` parameter ranges from 0 to 4.

The capture engine runs offline with Chromium and FFmpeg on the PATH. It sets simulation time explicitly for each frame. Use `CHROME_PATH` and `FFMPEG_PATH` to specify installed executables.

```sh
npx playwright install chromium
npm run build
npm run film -- --stops --quality 3 --width 1920 --out captures
npm run film -- --route 13 --quality 4 --width 1920 --fps 60 --samples 3 --resume
```

The first capture produces 22 sharp stills. Add `--shutter` to include flight blur in `--times` and `--stops` captures. The last command renders 12,343 native frames with three temporal samples per frame, synthesises the soundtrack and encodes `media/barovia-grand-tour.mp4`. Multiple samples cover a 270° shutter interval and replace the single-frame blur pass. The full tour includes chapter markers and place-name tracks. For the introduction, use `--route 0`. Its output is `media/barovia-cinematic.mp4`.

For a 6.5-second stereo excerpt of the lake storm at the new speed, run

```sh
npm run film -- --route 13 --width 832 --fps 24 --quality 1 --start 162.70833333 --end 169.20833333 --out zarovich
```

Allow several gigabytes of temporary space. Use `--resume` and repeat the same command after an interruption. For a short test, add `--start 78 --end 85 --out test`. Run `npm run film -- --help` for all options.

The third-edition showcase MP4 used 1,026 source views at 896 × 504 with depth and 14% overscan. The camera was evaluated 60 times a second and the reconstructed image upscaled to 1,920 × 1,080. The 22 PNGs were rendered directly at 1,920 × 1,080 on Ultra. The [performance report](PERFORMANCE.md) explains the limitations of that method.

## Scope and further reading

Flight, terrain, weather, the map, photo mode and all fourteen routes are playable. The 3D construction remains visible close to foliage and buildings. Some secondary sites are best explored from outside. This is an unofficial project based on the supplied map. Read the [asset credits and usage terms](ASSETS.md) before redistribution.

- [Terrain, rendering and audio architecture](ARCHITECTURE.md)
- [WebGPU comparison on Apple M1 Max](WEBGPU.md)
- [Measurements and verification history](PERFORMANCE.md)
- [Visual references](REFERENCES.md)
- [Development log](PROGRESS.md)
- [Current features, known limits and next steps](DONE.md)
