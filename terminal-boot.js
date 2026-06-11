/**
 * Analog Terminal Boot Sequence - Statiic / Void Boops Atlas
 * Pure HTML/CSS/JS overlay for psychological horror transition.
 * Follows the exact blueprint: timing, text, wipe, DOM deletion.
 *
 * Layered above the WebGL canvas. On completion: abrupt DOM removal
 * + hardware surge + reveal of the 3D (Boop colony in the Void enclosure).
 */

(function () {
  const TERMINAL_ID = 'terminal-boot';
  let terminalEl = null;
  let contentEl = null;
  let audioCtx = null;
  let humOsc = null;
  let humGain = null;

  // --- Audio (Web Audio API - no external assets required) ---
  function initAudio() {
    if (audioCtx) return;
    try {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) {
      console.warn('[terminal] Web Audio unavailable');
      return;
    }

    // Low CRT hum
    humOsc = audioCtx.createOscillator();
    humOsc.type = 'sine';
    humOsc.frequency.value = 48;

    const humFilter = audioCtx.createBiquadFilter();
    humFilter.type = 'lowpass';
    humFilter.frequency.value = 120;

    humGain = audioCtx.createGain();
    humGain.gain.value = 0.018;

    const noise = audioCtx.createBufferSource();
    const buffer = audioCtx.createBuffer(1, audioCtx.sampleRate * 2, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noise.buffer = buffer;
    noise.loop = true;

    const noiseFilter = audioCtx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = 180;
    noiseFilter.Q.value = 0.8;

    const noiseGain = audioCtx.createGain();
    noiseGain.gain.value = 0.006;

    const master = audioCtx.createGain();
    master.gain.value = 0.7;

    const compressor = audioCtx.createDynamicsCompressor();

    humOsc.connect(humFilter);
    humFilter.connect(humGain);
    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    humGain.connect(master);
    noiseGain.connect(master);
    master.connect(compressor);
    compressor.connect(audioCtx.destination);

    humOsc.start();
    noise.start();
  }

  function playClunk() {
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 38;

    const filter = audioCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 90;

    const gain = audioCtx.createGain();
    gain.gain.value = 0.9;

    const noise = audioCtx.createBufferSource();
    const buf = audioCtx.createBuffer(1, audioCtx.sampleRate * 0.6, audioCtx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() - 0.5) * (1 - i / d.length);
    noise.buffer = buf;

    const nGain = audioCtx.createGain();
    nGain.gain.value = 0.6;

    const master = audioCtx.createGain();
    master.gain.value = 0.85;

    osc.connect(filter);
    filter.connect(gain);
    noise.connect(nGain);
    gain.connect(master);
    nGain.connect(master);
    master.connect(audioCtx.destination);

    osc.start();
    noise.start();

    setTimeout(() => {
      gain.gain.linearRampToValueAtTime(0.0001, audioCtx.currentTime + 0.6);
      nGain.gain.linearRampToValueAtTime(0.0001, audioCtx.currentTime + 0.55);
      osc.stop(audioCtx.currentTime + 0.8);
      noise.stop(audioCtx.currentTime + 0.8);
    }, 40);
  }

  function playKeystroke(isNull = false) {
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    osc.type = isNull ? 'square' : 'sawtooth';
    osc.frequency.value = isNull ? 620 + Math.random() * 40 : 480 + Math.random() * 60;

    const filter = audioCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = isNull ? 1100 : 1400;

    const gain = audioCtx.createGain();
    gain.gain.value = isNull ? 0.22 : 0.18;

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(audioCtx.destination);

    osc.start();
    setTimeout(() => {
      gain.gain.linearRampToValueAtTime(0.0001, audioCtx.currentTime + 0.07);
      osc.stop(audioCtx.currentTime + 0.1);
    }, 8);
  }

  function playStatiicWipeCrash() {
    if (!audioCtx) return;
    // Brutal power-cord rip + digital distortion
    const noise = audioCtx.createBufferSource();
    const len = audioCtx.sampleRate * 1.8;
    const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      data[i] = (Math.random() * 2 - 1) * (1 - t * 0.7);
    }
    noise.buffer = buf;

    const filter = audioCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;

    const distortion = audioCtx.createWaveShaper();
    distortion.curve = new Float32Array(44100).map((_, i) => {
      const x = (i / 44100) * 2 - 1;
      return Math.tanh(x * 4.5) * 0.9;
    });

    const gain = audioCtx.createGain();
    gain.gain.value = 1.6;

    const master = audioCtx.createGain();
    master.gain.value = 0.95;

    noise.connect(filter);
    filter.connect(distortion);
    distortion.connect(gain);
    gain.connect(master);
    master.connect(audioCtx.destination);

    noise.start();

    // Sudden cutoff (the "ripped out" silence)
    setTimeout(() => {
      master.gain.linearRampToValueAtTime(0.0001, audioCtx.currentTime + 0.09);
      noise.stop(audioCtx.currentTime + 0.2);
    }, 420);
  }

  function playHardwareSurgeThump() {
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = 28;

    const gain = audioCtx.createGain();
    gain.gain.value = 1.4;

    const filter = audioCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 110;

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(audioCtx.destination);

    osc.start();
    setTimeout(() => {
      gain.gain.linearRampToValueAtTime(0.0001, audioCtx.currentTime + 1.4);
      osc.stop(audioCtx.currentTime + 1.6);
    }, 60);
  }

  // --- DOM / Text helpers ---
  function createTerminal() {
    terminalEl = document.createElement('div');
    terminalEl.id = TERMINAL_ID;

    contentEl = document.createElement('div');
    contentEl.className = 'terminal-content';
    terminalEl.appendChild(contentEl);

    // Insert as the very first child of body so it's on top
    const body = document.body;
    if (body.firstChild) {
      body.insertBefore(terminalEl, body.firstChild);
    } else {
      body.appendChild(terminalEl);
    }
  }

  function writeLine(text, className = '') {
    if (!contentEl) return;
    const line = document.createElement('div');
    line.className = `terminal-line ${className}`;
    line.textContent = text;
    contentEl.appendChild(line);
    contentEl.scrollTop = contentEl.scrollHeight;
    return line;
  }

  function typeLine(text, className = '', speed = 28, isNull = false) {
    return new Promise((resolve) => {
      if (!contentEl) return resolve();
      const line = document.createElement('div');
      line.className = `terminal-line ${className}`;
      contentEl.appendChild(line);
      contentEl.scrollTop = contentEl.scrollHeight;

      let i = 0;
      const interval = setInterval(() => {
        if (i < text.length) {
          line.textContent = text.slice(0, i + 1);
          playKeystroke(isNull);
          i++;
        } else {
          clearInterval(interval);
          resolve();
        }
      }, speed);
    });
  }

  function clearScreen() {
    if (contentEl) contentEl.innerHTML = '';
  }

  function showLLCSymbol() {
    if (!contentEl) return;
    const ascii = `
   ███████╗████████╗ █████╗ ████████╗██╗██╗ ██████╗
   ██╔════╝╚══██╔══╝██╔══██╗╚══██╔══╝██║██║██╔════╝
   ███████╗   ██║   ███████║   ██║   ██║██║██║     
   ╚════██║   ██║   ██╔══██║   ██║   ██║██║██║     
   ███████║   ██║   ██║  ██║   ██║   ██║██║╚██████╗
   ╚══════╝   ╚═╝   ╚═╝  ╚═╝   ╚═╝   ╚═╝╚═╝ ╚═════╝
    `.trim();

    const pre = document.createElement('pre');
    pre.style.fontSize = '15px';
    pre.style.lineHeight = '1.05';
    pre.style.margin = '18px 0';
    pre.style.color = '#ffdd99';
    pre.style.textShadow = '0 0 6px #ffaa00';
    pre.textContent = ascii;
    contentEl.appendChild(pre);
    contentEl.scrollTop = contentEl.scrollHeight;
  }

  // --- The Sequence ---
  async function runBootSequence() {
    createTerminal();
    initAudio();

    // Phase 1: BIOS Initialization
    playClunk();
    const biosLines = [
      'SYSTEM BOOT // V.1.20.1',
      'MOUNTING KERNEL... SUCCESS.',
      'ALLOCATING MEMORY TO [VOID_ATLAS]...',
      'ESTABLISHING LOCALIZED CONTAINMENT... SUCCESS.',
      'LOADING ESTATE PROTOCOLS: [BOOP_COLONY_SIM_001]',
      '',
      '[ WARNING ]: OUTSIDE NETWORK DETECTED.',
      '[ WARNING ]: OBSERVER PRESENCE CONFIRMED.',
      'BYPASSING SAFETY CHECKS...',
      '',
      'RENDERING LLC_IDENTITY...'
    ];

    for (const line of biosLines) {
      writeLine(line, line.includes('WARNING') ? 'warning' : '');
      await new Promise(r => setTimeout(r, 38));
    }

    await new Promise(r => setTimeout(r, 420));
    showLLCSymbol();
    await new Promise(r => setTimeout(r, 1550));
    clearScreen();

    // Phase 2: The Argument (real-time typing)
    await typeLine('[CREATION_DIR]: The boundaries are set. They have form.', 'entity-creation', 32);
    await new Promise(r => setTimeout(r, 680));

    await typeLine('[NULL_VOID]: It is a fragile box. They are already suffocating.', 'entity-null', 19, true);
    await new Promise(r => setTimeout(r, 920));

    await typeLine('[CREATION_DIR]: I gave them time. I gave them purpose to build.', 'entity-creation', 29);
    await new Promise(r => setTimeout(r, 710));

    await typeLine('[NULL_VOID]: You gave them a mirror. They will only build weapons against the glass.', 'entity-null', 17, true);
    await new Promise(r => setTimeout(r, 850));

    await typeLine('[CREATION_DIR]: It is a beautiful design.', 'entity-creation', 31);
    await new Promise(r => setTimeout(r, 640));

    await typeLine('[NULL_VOID]: It is an infection. Why make them aware?', 'entity-null', 22, true);
    await new Promise(r => setTimeout(r, 780));

    await typeLine('[CREATION_DIR]: So they can understand what you are going to do to them.', 'entity-creation', 26);
    await new Promise(r => setTimeout(r, 920));

    await typeLine('[NULL_VOID]: I do not need them to understand. I just need them to stop.', 'entity-null', 18, true);

    // Phase 3: The Statiic Wipe (exact timing)
    await new Promise(r => setTimeout(r, 420));

    terminalEl.classList.add('wipe');
    playStatiicWipeCrash();

    // Horizontal smear + white line happens via CSS
    await new Promise(r => setTimeout(r, 180));
    terminalEl.style.background = '#000';
    await new Promise(r => setTimeout(r, 1350)); // 1.5s darkness + silence

    // Phase 4: Hardware Surge & 3D Reveal
    // Abruptly delete the entire terminal DOM
    playHardwareSurgeThump();

    if (terminalEl && terminalEl.parentNode) {
      terminalEl.parentNode.removeChild(terminalEl);
    }

    // Seed initial horror bias for the colony reveal (makes the "cute" sim feel already wrong)
    window.__initialHorrorBias = 0.35 + (Math.random() * 0.25); // post-wipe the specimens are already "off"

    // Reveal / kick the existing 3D experience
    // The Atlas already has loading-overlay + begin logic
    const overlay = document.getElementById('loading-overlay');
    if (overlay) {
      overlay.style.transition = 'opacity 180ms linear';
      overlay.style.opacity = '0';
      setTimeout(() => {
        overlay.style.display = 'none';
        overlay.style.opacity = '';

        // Try to start the real experience (Atlas + future Boops merge)
        if (typeof window.startExperience === 'function') {
          window.startExperience();
        } else if (typeof window.handleBeginClick === 'function') {
          window.handleBeginClick();
        } else {
          // Fallback: make sure canvas and core UI are visible
          const canvas = document.getElementById('scene-canvas');
          if (canvas) canvas.style.visibility = 'visible';
        }
      }, 180);
    }

    // Optional: expose a global so other code can re-trigger the horror boot if needed
    window.__rebootAnalogTerminal = runBootSequence;
  }

  // Auto-start the sequence when the module/script loads (or call manually)
  // We run it after a tiny delay so the rest of the DOM (canvas etc.) is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(runBootSequence, 60));
  } else {
    setTimeout(runBootSequence, 60);
  }

  // Also expose for manual control from console or other scripts
  window.startStatiicBoot = runBootSequence;
})();
