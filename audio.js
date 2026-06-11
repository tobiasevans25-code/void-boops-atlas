// audio.js — Statiic Season Void Planet V2
// All ambient sound synthesized at runtime. No audio files.

let audioCtx = null;
let masterGain = null;
let compressor = null;
let synthGain = null;
let isMuted = false;
let tickTimeoutId = null;

const MASTER_GAIN_TARGET = 0.6;
const SYNTH_GAIN_TARGET = 0.44;

export function getAudioContext() { return audioCtx; }
export function getMusicDestination() { return compressor; }

export function initAudio() {
  if (audioCtx) return;

  const Ctor = window.AudioContext || window.webkitAudioContext;
  audioCtx = new Ctor();

  compressor = audioCtx.createDynamicsCompressor();
  compressor.threshold.value = -12;
  compressor.knee.value = 6;
  compressor.ratio.value = 4;
  compressor.attack.value = 0.005;
  compressor.release.value = 0.25;

  masterGain = audioCtx.createGain();
  masterGain.gain.value = 0;

  synthGain = audioCtx.createGain();
  synthGain.gain.value = SYNTH_GAIN_TARGET;

  compressor.connect(masterGain);
  masterGain.connect(audioCtx.destination);
  synthGain.connect(compressor);

  masterGain.gain.linearRampToValueAtTime(
    MASTER_GAIN_TARGET,
    audioCtx.currentTime + 2
  );

  const droneFilter = audioCtx.createBiquadFilter();
  droneFilter.type = 'lowpass';
  droneFilter.frequency.value = 300;
  droneFilter.Q.value = 1;
  droneFilter.connect(synthGain);

  const filterLFO = audioCtx.createOscillator();
  filterLFO.frequency.value = 0.05;
  const filterLFOGain = audioCtx.createGain();
  filterLFOGain.gain.value = 80;
  filterLFO.connect(filterLFOGain);
  filterLFOGain.connect(droneFilter.frequency);
  filterLFO.start();

  const drone1 = audioCtx.createOscillator();
  drone1.type = 'sawtooth';
  drone1.frequency.value = 55;
  const drone1Gain = audioCtx.createGain();
  drone1Gain.gain.value = 0.08;
  drone1.connect(drone1Gain);
  drone1Gain.connect(droneFilter);
  drone1.start();

  const drone2 = audioCtx.createOscillator();
  drone2.type = 'sawtooth';
  drone2.frequency.value = 55.3;
  const drone2Gain = audioCtx.createGain();
  drone2Gain.gain.value = 0.08;
  drone2.connect(drone2Gain);
  drone2Gain.connect(droneFilter);
  drone2.start();

  const sub = audioCtx.createOscillator();
  sub.type = 'sine';
  sub.frequency.value = 27.5;
  const subGain = audioCtx.createGain();
  subGain.gain.value = 0.05;
  sub.connect(subGain);
  subGain.connect(synthGain);
  sub.start();

  const noiseBuffer = audioCtx.createBuffer(
    1,
    audioCtx.sampleRate * 2,
    audioCtx.sampleRate
  );
  const noiseData = noiseBuffer.getChannelData(0);
  for (let i = 0; i < noiseData.length; i++) {
    noiseData[i] = Math.random() * 2 - 1;
  }

  const noiseSource = audioCtx.createBufferSource();
  noiseSource.buffer = noiseBuffer;
  noiseSource.loop = true;

  const shimmerFilter = audioCtx.createBiquadFilter();
  shimmerFilter.type = 'bandpass';
  shimmerFilter.frequency.value = 2400;
  shimmerFilter.Q.value = 8;

  const shimmerGain = audioCtx.createGain();
  shimmerGain.gain.value = 0.02;

  const shimmerLFO = audioCtx.createOscillator();
  shimmerLFO.frequency.value = 0.03;
  const shimmerLFOGain = audioCtx.createGain();
  shimmerLFOGain.gain.value = 0.01;
  shimmerLFO.connect(shimmerLFOGain);
  shimmerLFOGain.connect(shimmerGain.gain);
  shimmerLFO.start();

  noiseSource.connect(shimmerFilter);
  shimmerFilter.connect(shimmerGain);
  shimmerGain.connect(synthGain);
  noiseSource.start();

  scheduleTick();
}

function scheduleTick() {
  if (!audioCtx) return;
  const delayMs = 8000 + Math.random() * 14000;
  tickTimeoutId = setTimeout(() => {
    playTick();
    scheduleTick();
  }, delayMs);
}

function playTick() {
  if (!audioCtx || isMuted) return;
  const now = audioCtx.currentTime;

  const osc = audioCtx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.value = 800 + Math.random() * 700;

  const filter = audioCtx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 1200;
  filter.Q.value = 12;

  const gain = audioCtx.createGain();
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(0.15, now + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(synthGain);

  osc.start(now);
  osc.stop(now + 0.12);
}

export function updateSynthDucking(level) {
  if (!audioCtx || !synthGain || isMuted) return;
  const duck = 1 - Math.min(1, level) * 0.35;
  synthGain.gain.cancelScheduledValues(audioCtx.currentTime);
  synthGain.gain.linearRampToValueAtTime(
    SYNTH_GAIN_TARGET * duck,
    audioCtx.currentTime + 0.12
  );
}

export function toggleMute() {
  if (!masterGain || !audioCtx) return;
  isMuted = !isMuted;
  const target = isMuted ? 0 : MASTER_GAIN_TARGET;
  masterGain.gain.linearRampToValueAtTime(
    target,
    audioCtx.currentTime + 0.3
  );
}

export function isAudioMuted() {
  return isMuted;
}
