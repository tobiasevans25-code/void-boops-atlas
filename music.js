// music.js — Statiic Season Void Planet V2
// Loads two MP3 tracks, plays them in sequence on infinite loop with crossfade,
// and exposes amplitude bands (bass / mid / high) for the scene to react to.

const TRACKS = [
  'tracks/now-youre-a-king.mp3',
  'tracks/rumble-smuggle.mp3'
];

const CROSSFADE_SEC = 2.5;   // overlap between consecutive tracks
const MUSIC_GAIN    = 0.85;  // music level into the master chain
const FFT_SIZE      = 512;   // analyser resolution

let ctx = null;
let destinationNode = null;  // where music feeds into (the master compressor)
let musicBus = null;         // master gain for all music
let analyser = null;
let freqData = null;

// Decoded AudioBuffers (loaded once)
const buffers = [];

// Live playback state
let currentIndex = 0;
let currentSource = null;
let currentGain = null;
let scheduledNextAt = 0; // ctx time when the next track will be scheduled
let watchdogId = null;

// Public amplitude bands, read by scene.js every frame
export const bands = {
  bass: 0,
  mid: 0,
  high: 0,
  level: 0
};

/**
 * Initialize music. Call AFTER audio.js initAudio() so ctx exists.
 * @param {AudioContext} audioCtx
 * @param {AudioNode} destination - typically the master compressor input
 */
export async function initMusic(audioCtx, destination) {
  if (ctx) return; // already initialized
  ctx = audioCtx;
  destinationNode = destination;

  // Music bus → analyser → destination (compressor)
  musicBus = ctx.createGain();
  musicBus.gain.value = MUSIC_GAIN;

  analyser = ctx.createAnalyser();
  analyser.fftSize = FFT_SIZE;
  analyser.smoothingTimeConstant = 0.75;
  freqData = new Uint8Array(analyser.frequencyBinCount);

  musicBus.connect(analyser);
  analyser.connect(destinationNode);

  // Load both tracks in parallel
  try {
    const loaded = await Promise.all(TRACKS.map(loadBuffer));
    buffers.push(...loaded);
  } catch (err) {
    console.warn('[music] failed to load one or more tracks:', err);
    return;
  }

  // Start the first track and schedule the next
  playNext(ctx.currentTime + 0.1);

  // Watchdog in case a scheduled transition gets dropped (tab throttling, etc.)
  watchdogId = setInterval(checkAndSchedule, 1000);
}

async function loadBuffer(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`fetch ${url} → ${res.status}`);
  const arr = await res.arrayBuffer();
  return await ctx.decodeAudioData(arr);
}

function playNext(startAt) {
  if (!buffers.length) return;

  const buf = buffers[currentIndex];
  const src = ctx.createBufferSource();
  src.buffer = buf;

  const gain = ctx.createGain();
  // Equal-power crossfade in
  gain.gain.setValueAtTime(0, startAt);
  gain.gain.linearRampToValueAtTime(1, startAt + CROSSFADE_SEC);

  src.connect(gain);
  gain.connect(musicBus);

  src.start(startAt);

  // If there's an outgoing track, ramp it down over the crossfade
  if (currentGain) {
    currentGain.gain.cancelScheduledValues(startAt);
    currentGain.gain.setValueAtTime(currentGain.gain.value, startAt);
    currentGain.gain.linearRampToValueAtTime(0, startAt + CROSSFADE_SEC);
    if (currentSource) {
      try { currentSource.stop(startAt + CROSSFADE_SEC + 0.1); } catch (e) {}
    }
  }

  currentSource = src;
  currentGain = gain;

  // Schedule the transition into the next track
  const dur = buf.duration;
  scheduledNextAt = startAt + dur - CROSSFADE_SEC;

  currentIndex = (currentIndex + 1) % buffers.length;
}

function checkAndSchedule() {
  if (!ctx || !buffers.length) return;
  // If we're past the scheduled handoff and haven't queued the next yet, queue it now.
  if (ctx.currentTime >= scheduledNextAt - 0.3 && ctx.currentTime < scheduledNextAt + 5) {
    const startAt = Math.max(ctx.currentTime, scheduledNextAt);
    playNext(startAt);
  }
}

/**
 * Sample the analyser and update `bands`. Call once per render frame.
 */
export function sampleBands() {
  if (!analyser) return;
  analyser.getByteFrequencyData(freqData);

  // freqData maps 0..(sampleRate/2) across freqData.length bins.
  // At 48 kHz sample rate and fftSize 512 → 256 bins → ~93.75 Hz per bin.
  // Bass:  bins 0-4    (~0-470 Hz)
  // Mid:   bins 5-40   (~470-3800 Hz)
  // High:  bins 41-128 (~3800-12000 Hz)
  const bass  = avg(freqData, 0, 4);
  const mid   = avg(freqData, 5, 40);
  const high  = avg(freqData, 41, 128);
  const level = avg(freqData, 0, freqData.length - 1);

  // Normalize 0..1
  bands.bass  = bass  / 255;
  bands.mid   = mid   / 255;
  bands.high  = high  / 255;
  bands.level = level / 255;
}

function avg(arr, start, end) {
  let s = 0, n = 0;
  for (let i = start; i <= end && i < arr.length; i++) { s += arr[i]; n++; }
  return n ? s / n : 0;
}

export function setMusicVolume(v) {
  if (musicBus) musicBus.gain.linearRampToValueAtTime(v, ctx.currentTime + 0.3);
}

export function isReady() {
  return buffers.length > 0;
}
