# BaroviAstra guide

- [Fly the valley](FLIGHT-GUIDE.md) with a keyboard, touchscreen, gamepad or radio. Jump to the [22 landmarks](FLIGHT-GUIDE.md#the-grand-tour) or [record the flight](FLIGHT-GUIDE.md#camera-export).
- [Explore the engine](ARCHITECTURE.md) from terrain generation and camera paths to atmosphere, depth and motion blur.
- [Build the score](../audio-master5/README.md) and check the stereo timing.
- [Review performance](PERFORMANCE.md) and the [WebGPU experiment](WEBGPU.md).
- [Trace the artwork and dependencies](ASSETS.md) and browse the [visual references](REFERENCES.md).
- [Read the development log](PROGRESS.md) and [known limitations](DONE.md#remaining-work).

## Source and portable editions

The [source checkout](../README.md#run-locally) uses npm dependencies. It draws its own map from the terrain, generates sound in the browser and supports WebM and MP4 export. A normal build needs no Python installation or private files.

The [portable recorder](../LIRE-MOI.txt) bundles a compiled site, Playwright Core and the original stereo master. To prepare it from a checkout, run `npm ci`, `npm run build`, follow the [original score instructions](../audio-master5/README.md#original-score), then run `python tools/release.py`. The resulting `Barovia-Cinema.zip` is a local artifact. Use a clean checkout for packaging if your workspace contains private artwork.
