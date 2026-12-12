# Credits and usage rights

## Map and fictional setting

The repository uses a terrain chart drawn in the browser by [atlas.ts](../src/atlas.ts). The supplied 1,536 × 985 WebP illustration bears a Wizards of the Coast notice. The illustration stays local at `public/map.webp` and is excluded from Git. The original survey coordinates and the 192 × 128 woodland density field were derived from the supplied plan. The elevation grid was synthesised from the survey.

Local builds and portable ZIP files can include the private illustration if present. Build the public site from a clean checkout. Before sharing a build, check the survey data, setting, artwork and recordings against the terms for their intended use.

The names Barovia, Ravenloft and Curse of Strahd and the campaign setting belong to their respective rights holders. This unofficial interpretation has no affiliation with any publisher. The buildings, all spaces accessible in flight, procedural materials, animated animals, emblem, motion, musical composition and sound synthesis were created for this project. No models were extracted from a game.

The links in the [reference notebook](REFERENCES.md) document the visual research. The photographs in the notebook do not appear in the rendered scene.

## Ramparts, residents and herds

The project generates the fourth edition’s models, animations, canvas and wool patterns, flames, smoke and bell sounds. The walls reuse the stone and roofing materials listed below. This edition adds no third-party character models or recordings.

## Fifth-edition scenery and weather

The supplied photograph of the ledges and waterfall served as a terrain reference. The project models the cliffs using geological profiles, noise and the existing rock materials. The facade and furniture geometry, weathering, additional residents and their gestures are original. Precipitation, lens splashes, lightning strikes, their reflections and thunder are all computed locally. The 3D engine rendered the new gallery images.

## Textures and sky

The following files come from [Poly Haven](https://polyhaven.com/license) under CC0. The bundled versions were converted to WebP or JPEG and downsized for the web. Normal maps use the suffix `-n`.

| Asset | Author or contributors | Destination |
|---|---|---|
| [Approaching Storm](https://polyhaven.com/a/approaching_storm) | Greg Zaal | `tools/skylight.mjs` extracted the sky luminance from the 2K HDR panorama, excluding the ground, and saved it as `sky.webp`. |
| [Bark Willow](https://polyhaven.com/a/bark_willow) | Dimitrios Savva and Dario Barresi | willow.jpg |
| [Cliff Side](https://polyhaven.com/a/cliff_side) | James Ray Cock, Jenelle van Heerden and Dario Barresi | ground/cliff_side |
| [Brown Mud 03](https://polyhaven.com/a/brown_mud_03) | Rob Tuytel | ground/brown_mud_03 |
| [Rocky Terrain 02](https://polyhaven.com/a/rocky_terrain_02) | Amal Kumar | ground/rocky_terrain_02 |
| [Mud Forest](https://polyhaven.com/a/mud_forest) | eye-candy.xyz | ground/mud_forest |
| [Rock Boulder Dry](https://polyhaven.com/a/rock_boulder_dry) | Dimitrios Savva and Rico Cilliers | ground/rock_boulder_dry |
| [Castle Wall Slates](https://polyhaven.com/a/castle_wall_slates) | Rob Tuytel | castle/castle_wall_slates |
| [Roof Slates 03](https://polyhaven.com/a/roof_slates_03) | Rob Tuytel | castle/roof_slates_03 |
| [Old Stone Wall](https://polyhaven.com/a/old_stone_wall) | Charlotte Baglioni | village/old_stone_wall |
| [Medieval Wood](https://polyhaven.com/a/medieval_wood) | Rob Tuytel | village/medieval_wood |
| [Roof Slates 02](https://polyhaven.com/a/roof_slates_02) | Rob Tuytel | village/roof_slates_02 |
| [Worn Mossy Plasterwall](https://polyhaven.com/a/worn_mossy_plasterwall) | Amal Kumar | village/worn_mossy_plasterwall |

## Engine and typography

The [MIT licence](../public/licences/engine.txt) applies to the original flight engine in `src/`. It grants no rights to the fictional setting, names, routes, geographical data, artwork, audio or third-party components, including when those are embedded in source files. See the [fan content notice](../README.md#credits-and-rights).

- [Three.js](https://github.com/mrdoob/three.js), copyright three.js authors, MIT license. The project also uses Reflector, BufferGeometryUtils and the bundled distribution of [fflate](https://github.com/101arrowz/fflate) by Arjun Barrett, also under the MIT license.
- [Cinzel](https://github.com/NDISCOVER/Cinzel) and [Cormorant Garamond](https://github.com/CatharsisFonts/Cormorant) via Fontsource, both under SIL OFL 1.1.
- The notices for these components are in `public/licences`. Vite, TypeScript and Playwright support development and export. Video export requires an external FFmpeg executable, which is not included.

## Methods studied

[World Taste](https://github.com/StarKnightt/world-taste) by Prasenjit Nayak helped with reference gathering and still-frame review. [Bottle Sea](https://github.com/StarKnightt/bottle-sea) by StarKnightt inspired the separate camera path and look target, the reduced-resolution fog pass and the export clock. The valley’s engine, routes, shaders and sound are specific to this project.

## Cinema edition

- Source installs use the npm lockfile. In the portable edition, `vendor/playwright-core` contains Microsoft’s Playwright Core 1.66.0 under the Apache 2.0 license. The distribution includes `LICENSE`, `NOTICE` and `ThirdPartyNotices.txt`.
- The optional local song recording, its mix and the finished film stay outside the source repository. The recorded song has separate rights from the procedural score.
- The original stereo master of *The Grand Tour* combines the engine mix and the score from `audio-master5`, both produced for this project. Cinema export uses this local WAV file.
- Node.js, browsers and FFmpeg are external programs. The Windows launcher can install a portable copy of Node locally from nodejs.org. When needed, the render script obtains FFmpeg through the `@ffmpeg-installer` npm package.
