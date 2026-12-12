# BaroviAstra

BaroviAstra is a first-person drone flight simulator for exploring a 3D interpretation of Barovia in a WebGL 2 browser. You pilot the drone or follow a guided flight. There are no quests, combat, scores or win conditions.

Follow the Ivlis under a stone bridge, climb through blowing snow on Mount Ghakis and cross Lake Zarovich in a thunderstorm. At any point, take the controls and choose your own route.

![Castle Ravenloft above the misty valley](media/stills/ravenloft.jpg)

[**Fly in your browser**](https://lazyluigi.github.io/BaroviAstra/) · [Watch the Grand Tour](https://lazyluigi.github.io/BaroviAstra/?route=13) · [Run locally](#run-locally) · [Controls](#controls) · [Film export](#film-export)

**This is an unofficial fan project.** If you enjoyed flying over Barovia, [pick up the official *Curse of Strahd* adventure book](https://marketplace.dndbeyond.com/adventures/curse-of-strahd), gather your friends and play the campaign together.

## Run locally

Use Node.js 22.18 or newer, npm and a browser with WebGL 2. From the repository root, run

```sh
npm ci
npm run dev
```

Open the address printed by Vite. Choose **Enter Barovia** to fly, or **Cinematic flights → The Grand Tour** to watch the entire journey. A click enables sound. The interface supports English and French.

For an offline copy, run `npm run build` and open `dist/Barovia.html` directly. The map, textures, fonts and procedural audio work offline. The separate `dist/index.html` entry is for an HTTP server.

## The flight

The Grand Tour covers **38.1 km and 22 landmarks in 3 min 26 s** without a cut. The weather follows the playhead. Pause in a storm, take control and the weather stays with you.

| Time | What to look for |
|---|---|
| 0:03 | The eastern gates give way to Svalich Woods. |
| 0:24 | The drone drops to river level on the Ivlis. |
| 0:39 | Spray hits the lens below Tser Falls. |
| 1:17 | The pass over Mount Ghakis disappears into snow. |
| 2:44 | Lightning strikes the lake beyond Vallaki. |
| 3:19 | The last light catches the towers of Ravenloft. |

| Dawn on the Ivlis | Storm over Lake Zarovich |
|:---:|:---:|
| ![Flying under the bridge](media/stills/aube-ivlis.jpg) | ![Lightning reflected on the water](media/stills/orage-zarovich.jpg) |

Append `?route=13&t=160` to the local address to approach the storm, or `?start=camp` to start at a campfire. The [flight guide](docs/FLIGHT-GUIDE.md) covers the fourteen cinematic routes, map, weather, camera and controller setup.

## Controls

| Action | Input |
|---|---|
| Fly and look around | WASD or ZQSD, drag to look |
| Climb and descend | Space and Ctrl |
| Open the map or the flight list | M or C |
| Pause a flight or take over | Space or **Take control** |
| Switch between stabilised and Acro FPV flight | F |
| Photo mode, hide instruments, reset | P, H, R |

## Film export

**Cinematic flights → Save the film** exports WebM when the browser supports the required video and audio encoders. For a frame-by-frame MP4, install FFmpeg with H.264 and AAC support, then render a short clip with the engine’s stereo soundtrack.

```sh
npx playwright install chromium
npm run build
npm run film -- --route 13 --start 163 --end 166 --width 1280 --fps 30 --out captures
```

The clip is saved to `captures/barovia-grand-tour.mp4`. See [camera export](docs/FLIGHT-GUIDE.md#camera-export) for the full film, chapters and subtitle tracks. The [desktop recorder](LIRE-MOI.txt) uses a [separately prepared master](audio-master5/README.md). Audio recordings, rendered films and build products stay outside the repository.

## Inside the project

| Directory | Contents |
|---|---|
| [src](src/) | TypeScript flight engine, scene generation, shaders, controls and audio |
| [public](public/) | Textures, sky, emblem and third-party notices |
| [tools](tools/) | Terrain generators, regression tests, frame capture and packaging |
| [audio-master5](audio-master5/) | Score synthesis, mixing and timing checks |
| [media/stills](media/stills/) | Frames rendered by the engine |
| [docs](docs/) | Flight guide, engineering notes, benchmarks and credits |

Run `npm run check` for TypeScript, `npm test` for the simulations and `npm run build` for the browser and standalone builds.

Read the [engine architecture](docs/ARCHITECTURE.md), [performance measurements](docs/PERFORMANCE.md) and [WebGPU comparison](docs/WEBGPU.md). The production renderer uses Three.js and WebGL 2.

## Credits and rights

BaroviAstra is unofficial fan content under the [Wizards of the Coast Fan Content Policy](https://company.wizards.com/en/legal/fancontentpolicy). Wizards has neither approved nor endorsed this project. Portions of the materials used are property of Wizards of the Coast. © Wizards of the Coast LLC.

The [MIT licence](public/licences/engine.txt) covers the original flight engine code only. The setting, place names, geography and artwork fall outside that licence. The simulator draws its own terrain chart using roads, rivers and woodland coverage derived from a reference map. The original illustration stays outside this repository. See [map sources and credits](docs/ASSETS.md) for details.

[Bottle Sea](https://github.com/StarKnightt/bottle-sea) inspired the approach to guided flight and frame capture.
