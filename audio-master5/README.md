# Barovia — The Grand Tour stereo master

## Local song mix

Place the supplied recording in `media/barovia-tour-song.mp3`. Run these commands from the project root using Node.js 22.18+, the project dependencies installed with `npm ci`, Python with NumPy and SciPy, and FFmpeg.

```sh
python audio-master5/tour.py
npm run cinema
```

The first command generates `media/barovia-tour-mix.wav` in 24-bit stereo at 48 kHz. The desktop recorder uses this file when present. Add `--original-mix` to select `media/barovia-master5.wav` instead. Both commands keep the original score available. To encode a new mix from a complete frame cache, use `npm run cinema -- --encode`. This replaces the output MP4. The interactive player and WebM export keep their procedural audio.

The song **Bătălia vampilor** runs from 4.07 to 200.48 seconds at its original tempo and pitch. The first strong attack coincides with the flight through the arch. Its final chord falls over Castle Ravenloft. The environment carries the opening and closing shots.

`stems.mjs` runs the same seeded flight twice with the in-game score off. Subtracting the pass without lightning from the pass with lightning isolates thunder and its reflections. The mix keeps this signal at unity and lowers the remaining effects by 9 dB under the song and 4 dB in the exposed opening and tail. The song dips by 3 dB during each thunderclap. The resulting WAV measures −17.4 LUFS integrated and −2.5 dBTP. The source MP3 and local mix are separate from the portable archive.

## Original score

Run these commands from the project root after building the site. The first command generates the 48 kHz stereo soundscape in `media/barovia-grand-tour.wav`. The remaining commands synthesise the score, mix both tracks and compare their timing. The mixing step replaces `media/barovia-master5.wav`.

```sh
npm run film -- --audio --route 13
OPENBLAS_NUM_THREADS=1 python audio-master5/score.py
bash audio-master5/master.sh
OPENBLAS_NUM_THREADS=1 python audio-master5/verify.py
```

The original dependencies were Python, NumPy 2.3.5, SciPy 1.17 and FFmpeg. The current master was built with Python 3.12, NumPy 2.5.5, SciPy 1.18.1 and FFmpeg. Use the same Python environment for all three scripts. Set `CHROME_PATH` to a local browser executable if Playwright cannot find Chromium.

The instruments, reverb impulse responses and resonances are synthesised. The score uses D minor, matching the sparse notes in the flight engine. The music recedes for three rolls of thunder and the strings swell as the castle comes into view.

The original 144-second cue sheet now plays at 0.7×. The shared [timing settings](../src/timing.json) put the last sample at about 205.71 seconds. The score generator moves note onsets and extends sustained notes while retaining instrument pitch, natural reverb and the physical delay between lightning and thunder. The mix follows the same clock, including the church bells, passing sounds and the final fade. Regenerate the master after changing flight timing.

| Mix | Integrated loudness | Loudness range | True peak |
|---|---:|---:|---:|
| Current stereo WAV | −19.6 LUFS | 5.7 LU | −1.6 dBTP |
| Current AAC check at 256 kbit/s | −19.7 LUFS | 5.6 LU | −1.7 dBTP |
| Original V5 WAV | −19.3 LUFS | 6.3 LU | −1.6 dBTP |
| Original AAC check at 256 kbit/s | −19.4 LUFS | 6.2 LU | −1.7 dBTP |

The current WAV has 9,874,286 samples per channel. All twelve timing checks were within one sample of the source soundscape. The master is ready to use directly in the edit.
