"""Shared playback clock for the score, the mix and the sample checks."""
import json
from pathlib import Path

timing = json.loads((Path(__file__).resolve().parents[1] / 'src/timing.json').read_text())
speed = timing['speed']
duration = timing['cueLengths'][13] / speed
samples = round(duration * 48000)

# Measure the audio delay in real seconds from each flash.
peals = [(108.5, 2.447), (114.9, 2.28), (117.2, 2.581)]
