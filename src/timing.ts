import timing from './timing.json' with {type:'json'}

// Splines, animation, weather, lightning and lens pickups share authored
// seconds. UI, audio samples and exported timestamps use playback seconds.
export const {speed, cueLengths} = timing
export const cueTime = (seconds:number) => seconds * speed
export const playbackTime = (cue:number) => cue / speed
export const durations = cueLengths.map(playbackTime)
export const frameCount = (seconds:number, fps:number) => Math.ceil(seconds * fps - 1e-8)
