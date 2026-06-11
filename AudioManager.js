export class AudioManager {
  constructor({ startup, worlds }) {
    this.startup = startup;
    this.worlds = worlds;
    this.ctx = null;
    this.masterGain = null;
    this.analyser = null;
    this.freqData = null;
    this.channels = new Map();
    this.activeChannels = new Set();
    this.primaryChannel = null;
    this.currentWorld = null;
    this.volume = 0.86;
    this.muted = false;
    this.ambienceStop = null;
    this.limiter = null;
    this.lyricOffsetStoreKey = 'void-atlas-lyric-offsets-v1';
    this.lyricOffsets = this.loadLyricOffsets();
  }

  async init() {
    if (this.ctx) {
      await this.ctx.resume();
      return;
    }

    const Ctor = window.AudioContext || window.webkitAudioContext;
    this.ctx = new Ctor();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.volume;
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.smoothingTimeConstant = 0.8;
    this.freqData = new Uint8Array(this.analyser.frequencyBinCount);

    // Master peak limiter — prevents layered tracks (e.g. crimson primary + memory)
    // from summing past 0 dBFS and hard-clipping into distortion.
    this.limiter = this.ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -3;
    this.limiter.knee.value = 2;
    this.limiter.ratio.value = 20;
    this.limiter.attack.value = 0.003;
    this.limiter.release.value = 0.12;

    // masterGain -> analyser (taps full dynamics) -> limiter (final clamp) -> output
    this.masterGain.connect(this.analyser);
    this.analyser.connect(this.limiter);
    this.limiter.connect(this.ctx.destination);

    const tracks = [this.startup.song];
    this.worlds.forEach((world) => {
      tracks.push(world.audio.primary);
      world.audio.layers.forEach((layer) => tracks.push(layer));
    });
    tracks.forEach((track) => this.createChannel(track));
    await this.ctx.resume();
  }

  createChannel(track) {
    if (this.channels.has(track.id)) return this.channels.get(track.id);
    const audio = new Audio(track.src);
    audio.loop = track.loop !== false;
    audio.preload = 'metadata';  // 'auto' caused heavy upfront decode of 22MB WAV (creeper) on first load; metadata + play() streams on demand
    audio.playsInline = true;
    // Slow playbackRate without the time-stretch warble — pitches down cleanly
    // (tape/vinyl slowdown) instead of producing glitchy artifacts.
    audio.preservesPitch = false;
    audio.mozPreservesPitch = false;
    audio.webkitPreservesPitch = false;

    const source = this.ctx.createMediaElementSource(audio);
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    source.connect(gain);
    gain.connect(this.masterGain);

    const channel = { audio, gain, track };
    this.channels.set(track.id, channel);
    return channel;
  }

  async playHubTrack() {
    await this.init();
    this.stopWorldAudio();
    this.setAmbience('cosmos', {
      gainScale: 1.45,
      fadeIn: 1.6,
      fadeOut: 0.65,
      startDelay: 0.2
    });
    this.primaryChannel = await this.fadeInTrack(
      this.startup.song,
      this.startup.song.volume,
      this.startup.song.playbackRate || 1,
      true
    );
  }

  async playWorld(world) {
    await this.init();
    this.currentWorld = world;
    this.stopAllMedia();
    // Entry timing: quickly drop orbit ambience, then bring in a softer local bed.
    this.clearAmbience(0.2);
    this.setAmbience(world.audio.ambience, {
      gainScale: 0.38,
      fadeIn: 1.35,
      fadeOut: 0.28,
      startDelay: 0.58
    });
    this.primaryChannel = await this.fadeInTrack(
      world.audio.primary,
      world.audio.primary.volume,
      world.audio.primary.playbackRate || 1,
      true
    );
    for (const layer of world.audio.layers) {
      await this.fadeInTrack(layer, layer.volume, layer.playbackRate || 1, true);
    }
  }

  async fadeInTrack(track, targetVolume, playbackRate, resetTime) {
    const channel = this.channels.get(track.id);
    if (!channel) return null;
    channel.audio.pause();
    if (resetTime) channel.audio.currentTime = 0;
    channel.audio.loop = track.loop !== false;
    channel.audio.playbackRate = playbackRate;
    channel.gain.gain.cancelScheduledValues(this.ctx.currentTime);
    channel.gain.gain.setValueAtTime(0, this.ctx.currentTime);
    try {
      await channel.audio.play();
    } catch (error) {
      console.warn('[AudioManager] play failed:', error);
    }
    channel.gain.gain.linearRampToValueAtTime(targetVolume, this.ctx.currentTime + 0.9);
    this.activeChannels.add(channel);
    this._warbleSmoothed = null;  // reset smoothing for new track (prevents carry-over glitches from previous world's rate)
    return channel;
  }

  stopWorldAudio() {
    this.stopAllMedia();
    this.clearAmbience();
    this.currentWorld = null;
    this.primaryChannel = null;
    this._warbleSmoothed = null;
  }

  stopAllMedia() {
    for (const channel of this.activeChannels) {
      channel.gain.gain.cancelScheduledValues(this.ctx.currentTime);
      channel.gain.gain.setValueAtTime(channel.gain.gain.value, this.ctx.currentTime);
      channel.gain.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.45);
      const audio = channel.audio;
      window.setTimeout(() => {
        audio.pause();
      }, 520);
    }
    this.activeChannels.clear();
  }

  setAmbience(type, options = {}) {
    this.clearAmbience();
    const {
      gainScale = 1,
      fadeIn = 1.1,
      fadeOut = 0.35,
      startDelay = 0
    } = options;
    const root = this.ctx.createGain();
    root.gain.value = 0;
    root.connect(this.masterGain);

    const tone = this.ctx.createOscillator();
    const shadow = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const tremolo = this.ctx.createOscillator();
    const tremoloGain = this.ctx.createGain();

    tone.type = type === 'glass' || type === 'cosmos' || type === 'emerald' ? 'triangle' : 'sine';
    shadow.type = type === 'crimson' ? 'sawtooth' : (type === 'cosmos' ? 'sine' : 'triangle');
    filter.type = type === 'static' ? 'bandpass' : 'lowpass';
    filter.Q.value = type === 'azure' ? 7 : (type === 'cosmos' ? 0.8 : (type === 'emerald' ? 2.2 : 1.2));

    const presets = {
      crimson: { tone: 52, shadow: 104.1, cutoff: 340, gain: 0.1 },
      azure: { tone: 74, shadow: 148.3, cutoff: 620, gain: 0.08 },
      glass: { tone: 94, shadow: 188.8, cutoff: 860, gain: 0.07 },
      emerald: { tone: 66, shadow: 132.4, cutoff: 520, gain: 0.08 },
      static: { tone: 42, shadow: 85, cutoff: 240, gain: 0.09 },
      cosmos: { tone: 34, shadow: 68.2, cutoff: 255, gain: 0.11, tremolo: 0.07 }
    }[type] || { tone: 60, shadow: 120, cutoff: 420, gain: 0.08 };

    tone.frequency.value = presets.tone;
    shadow.frequency.value = presets.shadow;
    filter.frequency.value = presets.cutoff;
    tremolo.frequency.value = presets.tremolo || 0.12;
    tremoloGain.gain.value = presets.gain * gainScale * 0.35;

    tremolo.connect(tremoloGain);
    tremoloGain.connect(root.gain);
    tone.connect(filter);
    shadow.connect(filter);
    filter.connect(root);

    tone.start();
    shadow.start();
    tremolo.start();

    const now = this.ctx.currentTime;
    const targetGain = presets.gain * gainScale;
    const startAt = now + Math.max(0, startDelay);
    root.gain.cancelScheduledValues(now);
    root.gain.setValueAtTime(0, now);
    root.gain.linearRampToValueAtTime(0, startAt);
    root.gain.linearRampToValueAtTime(targetGain, startAt + Math.max(0.12, fadeIn));

    this.ambienceStop = (overrideFadeOut = fadeOut) => {
      const fade = Math.max(0.05, overrideFadeOut);
      const stopNow = this.ctx.currentTime;
      root.gain.cancelScheduledValues(stopNow);
      root.gain.setValueAtTime(root.gain.value, stopNow);
      root.gain.linearRampToValueAtTime(0, stopNow + fade);
      window.setTimeout(() => {
        tone.stop();
        shadow.stop();
        tremolo.stop();
      }, fade * 1000 + 80);
    };
  }

  clearAmbience(fadeOut) {
    if (this.ambienceStop) this.ambienceStop(fadeOut);
    this.ambienceStop = null;
  }

  getLevels() {
    if (!this.analyser) return { bass: 0, mid: 0, high: 0, level: 0 };
    this.analyser.getByteFrequencyData(this.freqData);
    const bass = average(this.freqData, 0, 6) / 255;
    const mid = average(this.freqData, 7, 40) / 255;
    const high = average(this.freqData, 41, 110) / 255;
    const level = average(this.freqData, 0, this.freqData.length - 1) / 255;
    return { bass, mid, high, level };
  }

  // If the active world's primary track has a playbackRateWarble config, ride
  // the rate up and down with the chosen frequency channel each frame so it
  // sounds like a half-broken tape head. Called from the main render loop.
  tickWarble(levels) {
    const track = this.currentWorld?.audio?.primary;
    const warble = track?.playbackRateWarble;
    if (!warble || !this.primaryChannel) return;
    const base = track.playbackRate || 1;
    const src  = levels?.[warble.source] ?? 0;          // 'bass' | 'mid' | 'high' | 'level'
    const dev  = (src - 0.5) * 2 * warble.amount;       // -amount .. +amount around base
    const target = Math.max(0.4, Math.min(1.6, base + dev));

    // Smooth the rate changes to prevent audio "freeze", clicks, or stuttering on rapid bass swings
    // (especially noticeable on Dark Static's low 0.72 base + warble, and during heavy scene work)
    if (this._warbleSmoothed == null) this._warbleSmoothed = target;
    this._warbleSmoothed += (target - this._warbleSmoothed) * 0.18;  // light damping
    this.primaryChannel.audio.playbackRate = this._warbleSmoothed;
  }

  getCurrentTime() {
    return this.primaryChannel?.audio.currentTime || 0;
  }

  getTrackContext(world = this.currentWorld) {
    if (world?.audio?.primary) {
      return { worldId: world.id, track: world.audio.primary };
    }
    return { worldId: 'startup', track: this.startup.song };
  }

  getLyricOffsetKey(world = this.currentWorld) {
    const { worldId, track } = this.getTrackContext(world);
    return `${worldId}::${track.id}`;
  }

  getDefaultLyricOffset(world = this.currentWorld) {
    const { track } = this.getTrackContext(world);
    return Number(track?.lyricOffset ?? 0);
  }

  getLyricOffsetFor(world = this.currentWorld) {
    const key = this.getLyricOffsetKey(world);
    const saved = this.lyricOffsets[key];
    return typeof saved === 'number' ? saved : this.getDefaultLyricOffset(world);
  }

  getLyricContext(world = this.currentWorld) {
    const { worldId, track } = this.getTrackContext(world);
    return {
      key: `${worldId}::${track.id}`,
      worldId,
      label: track.label,
      offset: this.getLyricOffsetFor(world),
      defaultOffset: this.getDefaultLyricOffset(world)
    };
  }

  setCurrentLyricOffset(value) {
    const key = this.getLyricOffsetKey();
    const normalized = roundOffset(clamp(value, -8, 8));
    const fallback = this.getDefaultLyricOffset();
    if (Math.abs(normalized - fallback) < 0.001) {
      delete this.lyricOffsets[key];
    } else {
      this.lyricOffsets[key] = normalized;
    }
    this.saveLyricOffsets();
    return this.getLyricOffsetFor();
  }

  nudgeCurrentLyricOffset(delta) {
    return this.setCurrentLyricOffset(this.getLyricOffsetFor() + delta);
  }

  resetCurrentLyricOffset() {
    delete this.lyricOffsets[this.getLyricOffsetKey()];
    this.saveLyricOffsets();
    return this.getLyricOffsetFor();
  }

  getLyricTime() {
    const baseTime = this.getCurrentTime();
    const offset = this.getLyricOffsetFor();
    return Math.max(0, baseTime + offset);
  }

  seek(seconds) {
    if (this.primaryChannel) this.primaryChannel.audio.currentTime = seconds;
  }

  seekLyricTime(seconds) {
    if (!this.primaryChannel) return;
    const offset = this.getLyricOffsetFor();
    this.primaryChannel.audio.currentTime = Math.max(0, seconds - offset);
  }

  setVolume(value) {
    this.volume = value;
    if (!this.masterGain) return;
    const target = this.muted ? 0 : value;
    this.masterGain.gain.linearRampToValueAtTime(target, this.ctx.currentTime + 0.15);
  }

  toggleMute() {
    this.muted = !this.muted;
    this.setVolume(this.volume);
    return this.muted;
  }

  playUiClick(frequency = 920) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.045, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  loadLyricOffsets() {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    try {
      const raw = window.localStorage.getItem(this.lyricOffsetStoreKey);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (error) {
      console.warn('[AudioManager] lyric offset load failed:', error);
      return {};
    }
  }

  saveLyricOffsets() {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      window.localStorage.setItem(this.lyricOffsetStoreKey, JSON.stringify(this.lyricOffsets));
    } catch (error) {
      console.warn('[AudioManager] lyric offset save failed:', error);
    }
  }
}

function average(array, start, end) {
  let sum = 0;
  let count = 0;
  for (let i = start; i <= end && i < array.length; i++) {
    sum += array[i];
    count++;
  }
  return count ? sum / count : 0;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function roundOffset(value) {
  return Math.round(value * 100) / 100;
}
