"""Mix the supplied song into the Grand Tour, leaving the V5 master intact."""
from pathlib import Path
from tempfile import TemporaryDirectory
import os
import subprocess
import numpy as np
from scipy.io.wavfile import read
from scipy.signal import butter, resample_poly, sosfilt
from timing import samples, speed, peals

HERE = Path(__file__).resolve().parent
MEDIA = HERE.parent / 'media'
SONG = MEDIA / 'barovia-tour-song.mp3'
OUTPUT = MEDIA / 'barovia-tour-mix.wav'
FFMPEG = os.environ.get('FFMPEG_PATH', 'ffmpeg')
RATE = 48000


def gain(db):
    return 10 ** (db / 20)


def ramp(y, start, end, first, last):
    """Apply a smooth gain change over a slice, in playback seconds."""
    a, b = round(start * RATE), round(end * RATE)
    t = np.linspace(0, 1, b - a, dtype=np.float32)
    y[a:b] *= (first + (last - first) * t * t * (3 - 2 * t))[:, None]


def effect_pass(path):
    rate, pcm = read(path)
    if rate != RATE or pcm.shape != (samples, 2) or pcm.dtype != np.int16:
        raise ValueError(f'Unexpected sound pass format in {path}')
    return pcm.astype(np.float32) / 32768


def mix(folder):
    bed = effect_pass(folder / 'ambience.wav')
    thunder = effect_pass(folder / 'effects.wav') - bed
    # The two passes must cancel completely outside the lightning sequence.
    arrivals = [flash / speed + delay for flash, delay in peals]
    if np.any(thunder[:round((arrivals[0] - .1) * RATE)]) or np.any(thunder[round((arrivals[-1] + 9) * RATE):]):
        raise ValueError('The two effects passes are out of sync')
    for t in arrivals:
        if np.max(np.abs(thunder[round(t * RATE):round((t + .5) * RATE)])) < .1:
            raise ValueError(f'Missing thunder near {t:.2f} s')

    # The opening hit comes 0.21 s into this recording. Land it under
    # the gate arch, with the final chord on the approach to Ravenloft.
    offset = 4.07
    raw = subprocess.check_output([FFMPEG, '-v', 'error', '-i', str(SONG),
        '-map', '0:a:0', '-ar', str(RATE), '-ac', '2', '-f', 'f32le', '-'])
    track = np.frombuffer(raw, '<f4').reshape(-1, 2)
    start = round(offset * RATE)
    end = start + len(track)
    if end > samples or end < (arrivals[-1] + 3) * RATE:
        raise ValueError('Check the song duration and flight timing before mixing')
    music = np.zeros_like(bed)
    music[start:end] = track * gain(-4)
    ramp(music, offset, offset + .04, 0, 1)
    ramp(music, end / RATE - .25, end / RATE, 1, 0)

    # Briefly make room for each peal. Leave the entire thunder stem
    # at unity gain, including the spatial returns from the mountains.
    for t in arrivals:
        ramp(music, t - .22, t, 1, gain(-3))
        ramp(music, t, t + .45, gain(-3), gain(-3))
        ramp(music, t + .45, t + 2.25, gain(-3), 1)

    # Reduce the wind, rain, water and local effects by 9 dB under music.
    # Let the natural sound carry the opening and closing camera moves.
    bed = sosfilt(butter(2, 28, btype='highpass', fs=RATE, output='sos'), bed, axis=0).astype(np.float32)
    bed[:round(3.9 * RATE)] *= gain(-4)
    ramp(bed, 3.9, 4.7, gain(-4), gain(-9))
    bed[round(4.7 * RATE):end-RATE] *= gain(-9)
    ramp(bed, end / RATE - 1, end / RATE + .7, gain(-9), gain(-4))
    bed[end+round(.7 * RATE):] *= gain(-4)
    ramp(bed, samples / RATE - 2, samples / RATE, 1, 0)

    result = music + bed + thunder
    # Measure intersample peaks in overlapping blocks. Lower only the few
    # overloaded peaks with short stereo-linked lookahead if necessary.
    peaks = []
    for i in range(0, samples, RATE * 4):
        lo, hi = max(0, i - 96), min(samples, i + RATE * 4 + 96)
        x = resample_poly(result[lo:hi], 4, 1, axis=0)
        x = x[(i-lo)*4:(i-lo+RATE*4)*4]
        values = np.abs(x).ravel()
        peaks.append(np.maximum.reduceat(values, np.arange(0, len(values), 384)))
    peaks = np.concatenate(peaks)
    limit = gain(-1.6)
    print(f'Song {offset:.3f}–{end/RATE:.3f} s, peak before limiting {20*np.log10(peaks.max()):.2f} dBTP')
    if peaks.max() > limit:
        from scipy.ndimage import maximum_filter1d, gaussian_filter1d
        excess = np.maximum(0, 20 * np.log10(np.maximum(peaks, 1e-8) / limit))
        hold = maximum_filter1d(excess, 21)
        reduction = gaussian_filter1d(np.maximum(hold, gaussian_filter1d(hold, 15)), 2)
        result *= gain(-np.interp(np.arange(samples)/48, np.arange(len(peaks))+.5, reduction))[:, None]
        print(f'Peak reduction {reduction.max():.2f} dB over {(reduction > .01).sum()} ms')
    if not np.isfinite(result).all() or np.max(np.abs(result)) >= 1:
        raise ValueError('Invalid or clipped audio')
    tmp = OUTPUT.with_suffix('.part.wav')
    subprocess.run([FFMPEG, '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '2',
        '-i', '-', '-c:a', 'pcm_s24le', '-metadata', 'title=Barovia — The Grand Tour',
        str(tmp)], check=True, input=result.astype('<f4', copy=False).tobytes())
    tmp.replace(OUTPUT)
    print('Saved', OUTPUT)


if __name__ == '__main__':
    if not SONG.is_file():
        raise FileNotFoundError(SONG)
    with TemporaryDirectory() as working:
        subprocess.run(['node', str(HERE / 'stems.mjs'), working], check=True)
        mix(Path(working))
