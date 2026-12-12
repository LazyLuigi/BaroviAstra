# Would WebGPU speed up Barovia?

**Keep WebGL 2 for this release.** On an Apple M1 Max, Three.js r180 took longer on WebGPU at all four viewpoints when the test retained Barovia’s original buffer usage flags. With static copies of those buffers, WebGPU saved only 0.04–0.19 ms per frame in the median. The ranges of individual batches overlapped in all four static tests.

These results cover a common subset of the scene. The full game and movie exporter still use WebGL 2. A full WebGPU port could behave differently, especially during a moving flight.

## Matched geometry at 1920 × 1080

Each cell gives the median milliseconds per frame, with lower values indicating less time. “Original” and “Static” refer to buffer usage in the same simplified scene. Both cameras were stationary.

| Grand Tour viewpoint | Draws | Triangles | Original WebGL 2 | Original WebGPU | Static WebGL 2 | Static WebGPU |
|---|---:|---:|---:|---:|---:|---:|
| Gates of Barovia | 85 | 1,173,086 | 1.31 | 3.96 | 1.03 | 0.99 |
| Vallaki | 99 | 601,083 | 1.01 | 4.34 | 0.70 | 0.59 |
| Lake Zarovich | 12 | 191,460 | 0.28 | 1.11 | 0.29 | 0.23 |
| Castle Ravenloft | 27 | 321,434 | 0.64 | 2.59 | 0.63 | 0.44 |

The [benchmark scene](../tools/bench-webgpu-scene.mjs) uses the High preset’s terrain grids, opaque buildings, ramparts and 3D vegetation. Both renderers use unlit materials with texture maps and alpha cutouts. The comparison excludes distant tree billboards, water, shadows, atmosphere, motion blur, other post-processing and per-frame world updates. Lake Zarovich is a camera location here. The lake surface appears only in the full-scene test below.

Both renderers submitted the same number of draws and triangles for each pose. After correcting for row order, the largest mean absolute RGB difference was 0.0682 levels out of 255 across the eight image pairs.

### Why the buffer flags matter

[Three.js r180’s WebGPU attribute path](https://github.com/mrdoob/three.js/blob/r180/src/renderers/common/Attributes.js#L89) updates buffers marked `DynamicDrawUsage` even when their version has stayed the same. [Its WebGL path](https://github.com/mrdoob/three.js/blob/r180/src/renderers/webgl/WebGLAttributes.js#L210) checks for an increased version. Barovia uses dynamic buffers in [terrain grids](../src/land.ts) and [forest instances](../src/woods.ts). The static control changes only private copies in the benchmark. In flight, many of those buffers really do change.

The first useful WebGPU experiment would track upload volume on a moving route, update only changed ranges and repeat the comparison. A second experiment could keep tree selection and instance data on the GPU. Measure both before undertaking a renderer migration.

## Full scene on WebGL 2

The separate control renders the actual offline build at four chapter times, including the cinematic shutter, weather, lighting and scene updates. Each pose repeats at one fixed playback time. The 1080p and 540p runs use the same High preset, draw counts and triangle counts.

| Viewpoint | Playback time (s) | Draws | Triangles | 1080p (ms) | 540p (ms) |
|---|---:|---:|---:|---:|---:|
| Gates of Barovia | 2.86 | 174 | 2,768,683 | 10.19 | 9.80 |
| Vallaki | 157.14 | 407 | 2,858,268 | 11.95 | 9.48 |
| Lake Zarovich | 164.29 | 68 | 1,613,801 | 7.66 | 5.46 |
| Castle Ravenloft | 198.57 | 59 | 1,223,352 | 8.24 | 5.50 |

Reducing pixel count by 75% saved about 4% at the gates and 33% at the castle. The gates are a useful place to profile geometry and shadow work. At the castle, measure [atmospheric scattering and composition](../src/air.ts) separately. Resolution alone cannot identify the bottleneck.

A migration would also require shader work. The [Three.js renderer guide](https://threejs.org/manual/pages/webgpurenderer) describes the incompatibility of GLSL `ShaderMaterial` and `onBeforeCompile` patches with `WebGPURenderer`. The current scene uses both extensively. A representative prototype should include terrain, tree transitions, lake reflections, depth-aware blur and the depth export path. Check visual agreement and moving frame times on target hardware before changing the production renderer.

## Reproduce the measurements

Measured with macOS 26.6.2, a 24-core Apple M1 Max GPU, Chrome 159.0.8154.58 in headless mode, ANGLE Metal for WebGL 2, the Apple Metal 3 WebGPU adapter, Node 24.21.0 and Three.js 0.180.0. Close other GPU-intensive applications before running. Set `CHROME_PATH` to use a particular local Chrome executable.

```sh
npm ci
npm run build
node tools/bench-webgpu.mjs
```

The [runner](../tools/bench-webgpu.mjs) builds the comparison in memory, serves local assets through Playwright and prints the measurements as a table and JSON. It rejects software rendering, a WebGPU fallback to WebGL, mismatched draw counts and large image differences.

For each configuration the test warms up eight frames, then takes the median of eight batches of eight frames. In the matched comparison it alternates renderer order and uses eight distinct render targets. One pixel is read back at the end of each batch to wait for completion. The full scene reuses a single canvas and reads one pixel after every frame. Compare the columns within each table separately. Times include CPU submission and synchronization. Neither test measures sustained interactive FPS, startup cost, full-image transfer or video encoding.
