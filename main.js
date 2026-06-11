import { AudioManager } from './AudioManager.js';
import { LyricsSidebar } from './LyricsSidebar.js';
import { PlanetScene } from './PlanetScene.js?v=20260603-research1';
import { WorldTransition } from './WorldTransition.js';
import { BUILD_INFO, HUB_COPY, LOCKED_WORLD, STARTUP_SEQUENCE, WORLDS } from './WorldData.js?v=20260603-research1';

const $ = (id) => document.getElementById(id);

function handleBeginClick() {
  if (typeof startExperience === 'function') {
    startExperience();
  } else {
    console.warn('startExperience not ready, retrying...');
    // fallback direct call if possible
    if (window.startExperience) window.startExperience();
  }
}

const beginButton = $('begin-button');
const loadingOverlay = $('loading-overlay');

// Attach early and directly so the begin button always works even if later top-level code has issues (e.g. scene init)
if (beginButton) {
  beginButton.addEventListener('click', handleBeginClick, { once: true });
}

// Safety: also listen on the entire loading overlay for clicks on the load area (in case button is covered by CSS stacking, intro words, or other elements from recent design/brightness changes)
if (loadingOverlay) {
  loadingOverlay.addEventListener('click', (e) => {
    if (!started && (e.target.id === 'begin-button' || e.target.closest('.load-copy'))) {
      handleBeginClick();
    }
  });
}

let started = false;   // declared early to avoid TDZ in the overlay safety listener closure

const loadCopy = document.querySelector('.load-copy');
const introWords = $('intro-words');
const worldState = $('world-state');
const worldTitle = $('world-title');
const worldDescription = $('world-description');
const worldMeta = $('world-meta');
const backButton = $('back-button');
const worldCard = $('world-card');
const worldCardToggle = $('world-card-toggle');
const worldCardReset = $('world-card-reset');
const worldCardGrip = $('world-card-grip');
const worldCardResize = $('world-card-resize');
const muteButton = $('mute-button');
const volumeSlider = $('volume-slider');
const tooltip = $('scene-tooltip');
const toast = $('toast');
const buildIndicator = $('build-indicator');
const buildStatus = $('build-status');
const buildPort = $('build-port');
const buildLabel = $('build-label');
const buildDetail = $('build-detail');
const buildResetBtn = $('build-reset-test');
const ozoneEntry = $('ozone-entry');
const ozoneTitleEl = document.querySelector('[data-ozone-title]');
const ozoneEyebrowEl = document.querySelector('[data-ozone-eyebrow]');
const ozoneSequenceEl = document.querySelector('[data-ozone-sequence]');
const ozoneBiomeEl = document.querySelector('[data-ozone-biome]');
const lyricsOffsetDown = $('lyrics-offset-down');
const lyricsOffsetUp = $('lyrics-offset-up');
const lyricsOffsetReset = $('lyrics-offset-reset');
const lyricsOffsetReadout = $('lyrics-offset-readout');
let ozoneHideTimer = 0;
let ozoneSettleTimer = 0;
let ozoneCloseTimer = 0;

const WORLD_CARD_STATE_KEY = 'void-atlas-world-card-v1';
const LYRIC_OFFSET_KEY = 'void-atlas-lyric-offsets-v1';
const worldCardState = loadWorldCardState();

// Dev helper: clear only Atlas local test state (safe, no other data)
window.__clearAtlasTestState = () => {
  try {
    localStorage.removeItem(WORLD_CARD_STATE_KEY);
    localStorage.removeItem(LYRIC_OFFSET_KEY);
  } catch (e) {}
  location.reload();
};
const worldCardPointer = {
  mode: null,
  pointerId: null,
  startX: 0,
  startY: 0,
  originX: 24,
  originY: 24,
  originWidth: 560,
  originHeight: 520
};

const audio = new AudioManager({ startup: STARTUP_SEQUENCE, worlds: WORLDS });

let lyricsSidebar = null;
const lyricsRoot = $('lyrics-sidebar');
if (lyricsRoot) {
  try {
    lyricsSidebar = new LyricsSidebar(lyricsRoot, (time) => audio.seekLyricTime(time));
  } catch (err) {
    console.error('[void] lyrics sidebar init failed:', err);
  }
}

let transition = null;
const transitionRoot = $('transition-mask');
if (transitionRoot) transition = new WorldTransition(transitionRoot);

let scene = null;
const canvas = $('scene-canvas');
if (canvas) {
  try {
    scene = new PlanetScene({
      canvas,
      worlds: WORLDS,
      lockedWorld: LOCKED_WORLD,
      onHover: handleHover,
      onSelect: enterWorld,
      onLocked: (world) => showToast(world.unlockGate?.message || world.tooltip)
    });
  } catch (err) {
    console.error('[void] 3D scene init failed, continuing without scene:', err);
  }
}

let rafId = 0;
let paused = false;
let activeWorld = null;
let hoverWorld = null;
let toastTimer = 0;
let requestedWorldId = getRequestedWorldId();

renderIntroWords();
applyWorldCardState();
updateCard();
syncBuildIndicator();
lyricsSidebar?.setWorld({ name: STARTUP_SEQUENCE.title, lyrics: STARTUP_SEQUENCE.lyrics }, buildLyricsMeta());
syncLyricControls();
bindEvents();
loop();
publishAtlasDebugState();

/* === BOOPS HORROR INTEGRATION (sandbox only - additive, non-breaking) === */
import('./boops/atlas-boops-layer.js').then(({ AtlasBoopsLayer }) => {
  window.__VoidBoops = { AtlasBoopsLayer, layers: new Map() };
  console.log('[void-boops] Horror layer ready. Will spawn on room entry.');
}).catch(err => {
  console.warn('[void-boops] Layer module not available yet:', err);
});

function bindEvents() {
  backButton?.addEventListener('click', returnToHub);
  worldCardToggle?.addEventListener('click', toggleWorldCard);
  worldCardReset?.addEventListener('click', resetWorldCardState);
  worldCardGrip?.addEventListener('pointerdown', beginWorldCardDrag);
  worldCardResize?.addEventListener('pointerdown', beginWorldCardResize);
  if (buildResetBtn) {
    buildResetBtn.addEventListener('click', () => {
      try {
        localStorage.removeItem('void-atlas-world-card-v1');
        localStorage.removeItem('void-atlas-lyric-offsets-v1');
      } catch (e) {}
      // Hard reload to pick fresh state
      location.reload();
    });
  }
  muteButton?.addEventListener('click', () => {
    const muted = audio.toggleMute();
    muteButton.textContent = muted ? 'Unmute' : 'Mute';
  });
  volumeSlider?.addEventListener('input', () => audio.setVolume(volumeSlider.valueAsNumber));
  lyricsOffsetDown?.addEventListener('click', () => adjustLyricOffset(-0.25));
  lyricsOffsetUp?.addEventListener('click', () => adjustLyricOffset(0.25));
  lyricsOffsetReset?.addEventListener('click', resetLyricOffset);
  window.addEventListener('pointermove', handleWorldCardPointerMove);
  window.addEventListener('pointerup', endWorldCardPointer);
  // Debounced resize: avoids stutter from rapid window resize events + multiple reflows on card.
  // Scene has its own debounced listener (see PlanetScene.js).
  let resizeT = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeT);
    resizeT = setTimeout(() => {
      clampWorldCardState();
      applyWorldCardState();
      syncBuildIndicator();
    }, 80);  // ~80ms throttle is responsive but smooth
  });
  document.addEventListener('visibilitychange', () => {
    paused = document.hidden;
    if (!paused) loop();
  });
  document.addEventListener('keydown', (event) => {
    if (handleSceneNavigationKey(event, true)) {
      event.preventDefault();
      return;
    }
    switch (event.key.toLowerCase()) {
      case 'm':
        muteButton?.click();
        break;
      case 'f':
        toggleFullscreen();
        break;
      case '[':
        adjustLyricOffset(-0.1);
        break;
      case ']':
        adjustLyricOffset(0.1);
        break;
      case '\\':
        resetLyricOffset();
        break;
      case 'escape':
        if (scene?.isInteractionActive()) {
          scene.closeWorldInteraction();
          showToast('Surface feed closed.');
        } else if (activeWorld) {
          returnToHub();
        } else if (lyricsSidebar && !lyricsSidebar.isCollapsed()) {
          lyricsSidebar.collapse();
        } else if (worldCard && !worldCard.classList.contains('minimized')) {
          minimizeWorldCard();
        } else if (document.fullscreenElement) {
          document.exitFullscreen();
        }
        break;
    }
  });
  document.addEventListener('keyup', (event) => {
    if (handleSceneNavigationKey(event, false)) {
      event.preventDefault();
    }
  });
}

async function startExperience() {
  if (started) return;
  started = true;
  if (loadCopy) loadCopy.style.opacity = '0';
  loadingOverlay?.classList.add('sequence');
  playIntroWords();
  // Guarantee the page advances past the begin screen even if audio fails or hangs.
  window.setTimeout(() => loadingOverlay?.classList.add('open'), 4300);
  window.setTimeout(() => {
    loadingOverlay?.classList.remove('sequence');
    if (loadingOverlay) loadingOverlay.style.display = 'none';
    minimizeWorldCard();
    lyricsSidebar?.collapse();
    // Ensure we start in hub view with planets visible (defensive against modeBlend or previous state)
    if (scene) {
      scene.mode = 'hub';
      scene.modeBlend = 0;
      if (scene.hubGroup) scene.hubGroup.visible = true;
    }
  }, 5300);
  window.setTimeout(() => maybeAutoEnterRequestedWorld(), 5450);
  // Audio is best-effort — never let it block the UI.
  try {
    await audio.init();
    audio.setVolume(volumeSlider ? volumeSlider.valueAsNumber : 0.86);
    await audio.playHubTrack();
    syncLyricControls();
  } catch (err) {
    console.warn('[void] audio unavailable, continuing silently:', err);
  }
}

function renderIntroWords() {
  if (!introWords) return;
  introWords.innerHTML = '';
  STARTUP_SEQUENCE.lyrics.forEach((line, index) => {
    const word = document.createElement('span');
    word.className = 'intro-word';
    word.textContent = line.text;
    introWords.appendChild(word);
    if (index === 2) introWords.appendChild(document.createElement('br'));
  });
}

function playIntroWords() {
  if (!introWords) return;
  const words = [...introWords.querySelectorAll('.intro-word')];
  words.forEach((word) => word.classList.remove('live'));
  STARTUP_SEQUENCE.lyrics.forEach((line, index) => {
    window.setTimeout(() => words[index]?.classList.add('live'), line.time * 1000);
  });
}

async function enterWorld(world) {
  if (!world || (transition && transition.busy)) return;
  audio.playUiClick(540);
  showOzoneEntry(world);
  const entryLabel = world.atlas?.ozoneEntry?.sequence?.[0] || world.name;
  const apply = async () => {
    activeWorld = world;
    hoverWorld = null;
    document.body.dataset.activeWorld = world.id;
    scene?.enterWorld(world.id);
    lyricsSidebar?.setWorld(world, buildLyricsMeta(world));
    syncLyricControls(world);
    expandWorldCard();
    lyricsSidebar?.collapse();
    updateCard();
    if (world.id === 'crimson-void') {
      showToast('Drag to look. W A S D to drift. Esc returns to orbit.');
    }
    try {
      await audio.playWorld(world);
    } catch (err) {
      console.warn('[void] world audio failed:', err);
    }
  };
  if (transition) await transition.run(entryLabel, apply);
  else await apply();
}

function showOzoneEntry(world) {
  if (!ozoneEntry) return;
  window.clearTimeout(ozoneHideTimer);
  window.clearTimeout(ozoneSettleTimer);
  window.clearTimeout(ozoneCloseTimer);
  const ozone = world.atlas?.ozoneEntry;
  const sequence = ozone?.sequence || [world.name];
  const skyColor = world.skyAccent || world.color;
  const accent = world.accent || world.color;
  ozoneEntry.style.setProperty('--ozone-color', skyColor);
  ozoneEntry.style.setProperty('--ozone-accent', accent);
  if (ozoneEyebrowEl) ozoneEyebrowEl.textContent = `Entering // ${world.shortName || world.name}`;
  if (ozoneTitleEl) ozoneTitleEl.textContent = ozone?.name || world.name;
  if (ozoneBiomeEl) {
    const target = world.atlas?.surfaceOverview?.target;
    ozoneBiomeEl.textContent = target ? `Surface Target — ${target}` : 'Surface Target — Unknown';
  }
  if (ozoneSequenceEl) {
    ozoneSequenceEl.innerHTML = '';
    sequence.forEach((line) => {
      const li = document.createElement('li');
      li.textContent = line;
      ozoneSequenceEl.appendChild(li);
    });
  }
  ozoneEntry.classList.remove('active', 'closing', 'settle');
  void ozoneEntry.offsetWidth;
  ozoneEntry.classList.add('active');
  ozoneSettleTimer = window.setTimeout(() => ozoneEntry.classList.add('settle'), 520);
  ozoneHideTimer = window.setTimeout(() => hideOzoneEntry(), 3350);
}

function hideOzoneEntry({ immediate = false } = {}) {
  if (!ozoneEntry) return;
  window.clearTimeout(ozoneHideTimer);
  window.clearTimeout(ozoneSettleTimer);
  window.clearTimeout(ozoneCloseTimer);
  ozoneEntry.classList.remove('settle');
  if (immediate) {
    ozoneEntry.classList.remove('active', 'closing');
    return;
  }
  if (!ozoneEntry.classList.contains('active')) return;
  ozoneEntry.classList.add('closing');
  ozoneCloseTimer = window.setTimeout(() => {
    ozoneEntry.classList.remove('active', 'closing');
  }, 430);
}

async function returnToHub() {
  if (!activeWorld || (transition && transition.busy)) return;
  audio.playUiClick(680);
  scene?.closeWorldInteraction();
  hideOzoneEntry();
  const apply = async () => {
    activeWorld = null;
    document.body.dataset.activeWorld = '';
    scene?.exitWorld();
    try {
      await audio.playHubTrack();
    } catch (err) {
      console.warn('[void] hub audio failed:', err);
    }
    lyricsSidebar?.setWorld({ name: STARTUP_SEQUENCE.title, lyrics: STARTUP_SEQUENCE.lyrics }, buildLyricsMeta());
    syncLyricControls();
    minimizeWorldCard();
    lyricsSidebar?.collapse();
    updateCard();
  };
  if (transition) await transition.run('Return To Orbit', apply);
  else await apply();
}

function handleHover(world, point) {
  hoverWorld = world;
  if (!activeWorld) updateCard();
  if (!tooltip) return;
  if (!world) {
    tooltip.classList.remove('visible');
    return;
  }
  const target = world.atlas?.surfaceOverview?.target;
  tooltip.textContent = world.locked
    ? world.tooltip
    : `${world.name} // ${target || world.status}`;
  tooltip.style.left = `${point.x + 18}px`;
  tooltip.style.top = `${point.y + 18}px`;
  tooltip.classList.add('visible');
}

function updateCard() {
  const world = activeWorld || hoverWorld;
  if (!worldMeta) return;
  worldMeta.innerHTML = '';
  worldDescription?.classList.remove('statement', 'glitching');

  if (!world) {
    if (worldState) worldState.textContent = 'Orbit Selector';
    if (worldTitle) worldTitle.textContent = HUB_COPY.title;
    if (worldDescription) worldDescription.textContent = HUB_COPY.subtitle;
    backButton?.classList.add('hidden');
    if (backButton) backButton.textContent = 'Return To Orbit';
    appendMeta('8 mapped worlds', 'atlas');
    appendMeta('1 sealed core', 'unknown');
    appendMeta('terrain dossier ready', 'surface');
    return;
  }

  if (worldState) worldState.textContent = world.atlas?.subtitle || world.status;
  if (worldTitle) worldTitle.textContent = world.name;
  if (worldDescription) {
    const sequence = world.atlas?.ozoneEntry?.sequence;
    worldDescription.textContent = activeWorld && sequence?.length
      ? sequence.join(' ')
      : world.description;
  }
  backButton?.classList.toggle('hidden', !activeWorld);
  if (backButton && activeWorld) backButton.textContent = activeWorld.id === 'crimson-void' ? 'Exit Crimson' : 'Return To Orbit';

  if (world.locked) {
    appendMeta('sealed', 'status');
    appendMeta('gold core', 'signal');
    appendMeta(world.unlockGate?.mode || 'placeholder', 'code gate');
    if (world.atlas) appendAtlasDossier(world);
    return;
  }

  if (world.atlas) {
    appendAtlasDossier(world);
  } else if (world.audio?.primary) {
    appendMeta(world.audio.primary.label, 'channel');
  }
}

function showStatement(world, which) {
  const state = world.states?.[which];
  if (!state || !worldDescription) return;
  audio.playUiClick(which === 'before' ? 600 : 780);
  worldDescription.textContent = state.line;
  worldDescription.classList.add('statement');
  // Restart the glitch animation
  worldDescription.classList.remove('glitching');
  void worldDescription.offsetWidth;
  worldDescription.classList.add('glitching');
}

async function triggerWorldState(world, which) {
  if (!world?.states?.[which]) return;
  showStatement(world, which);

  if (!activeWorld || activeWorld.id !== world.id) {
    showToast('Enter the world to run this state.');
    return;
  }

  if (world.id === 'crimson-void' && which === 'after') {
    const opened = await scene?.openWorldInteraction('crimson-video');
    if (opened) showToast("Crimson feed open. Press Esc to exit safely.");
    else showToast('Crimson feed unavailable.');
    return;
  }

  scene?.closeWorldInteraction();
}

function minimizeWorldCard() {
  worldCard?.classList.add('minimized');
  if (worldCardToggle) worldCardToggle.textContent = 'Show';
  worldCardState.minimized = true;
  applyWorldCardState();
  saveWorldCardState();
}

function expandWorldCard() {
  worldCard?.classList.remove('minimized');
  if (worldCardToggle) worldCardToggle.textContent = 'Hide';
  worldCardState.minimized = false;
  applyWorldCardState();
  saveWorldCardState();
}

function toggleWorldCard() {
  if (!worldCard) return;
  if (worldCard.classList.contains('minimized')) expandWorldCard();
  else minimizeWorldCard();
}

function beginWorldCardDrag(event) {
  if (!worldCard || worldCard.classList.contains('minimized') || event.target.closest('button')) return;
  worldCardPointer.mode = 'drag';
  worldCardPointer.pointerId = event.pointerId;
  worldCardPointer.startX = event.clientX;
  worldCardPointer.startY = event.clientY;
  worldCardPointer.originX = worldCardState.x;
  worldCardPointer.originY = worldCardState.y;
  worldCard.classList.add('is-dragging');
  document.body.classList.add('panel-dragging');
  event.preventDefault();
}

function beginWorldCardResize(event) {
  if (!worldCard || worldCard.classList.contains('minimized')) return;
  worldCardPointer.mode = 'resize';
  worldCardPointer.pointerId = event.pointerId;
  worldCardPointer.startX = event.clientX;
  worldCardPointer.startY = event.clientY;
  worldCardPointer.originWidth = worldCardState.width;
  worldCardPointer.originHeight = worldCardState.height;
  worldCard.classList.add('is-resizing');
  document.body.classList.add('panel-resizing');
  event.preventDefault();
  event.stopPropagation();
}

let cardRaf = 0;
function handleWorldCardPointerMove(event) {
  if (!worldCardPointer.mode || event.pointerId !== worldCardPointer.pointerId) return;
  if (worldCardPointer.mode === 'drag') {
    worldCardState.x = worldCardPointer.originX + (event.clientX - worldCardPointer.startX);
    worldCardState.y = worldCardPointer.originY + (event.clientY - worldCardPointer.startY);
  } else if (worldCardPointer.mode === 'resize') {
    worldCardState.width = worldCardPointer.originWidth + (event.clientX - worldCardPointer.startX);
    worldCardState.height = worldCardPointer.originHeight + (event.clientY - worldCardPointer.startY);
  }
  // rAF-throttled apply during drag/resize to reduce style thrash + stutter on fast moves
  if (!cardRaf) {
    cardRaf = requestAnimationFrame(() => {
      cardRaf = 0;
      clampWorldCardState();
      applyWorldCardState();
    });
  }
}

function endWorldCardPointer(event) {
  if (!worldCardPointer.mode) return;
  if (event && worldCardPointer.pointerId !== null && event.pointerId !== worldCardPointer.pointerId) return;
  worldCardPointer.mode = null;
  worldCardPointer.pointerId = null;
  if (cardRaf) { cancelAnimationFrame(cardRaf); cardRaf = 0; }
  worldCard?.classList.remove('is-dragging', 'is-resizing');
  document.body.classList.remove('panel-dragging', 'panel-resizing');
  saveWorldCardState();
}

function resetWorldCardState() {
  const fresh = createDefaultWorldCardState();
  worldCardState.x = fresh.x;
  worldCardState.y = fresh.y;
  worldCardState.width = fresh.width;
  worldCardState.height = fresh.height;
  worldCardState.minimized = false;
  applyWorldCardState();
  expandWorldCard();
  showToast('Orbit Selector reset.');
}

function applyWorldCardState() {
  if (!worldCard) return;
  clampWorldCardState();
  worldCard.style.left = `${worldCardState.x}px`;
  worldCard.style.top = `${worldCardState.y}px`;
  worldCard.classList.toggle('minimized', Boolean(worldCardState.minimized));
  const w = worldCardState.width;
  const h = worldCardState.height;
  worldCard.style.width = worldCardState.minimized ? '82px' : `${w}px`;
  worldCard.style.height = worldCardState.minimized ? '72px' : `${h}px`;
  if (worldCardToggle) worldCardToggle.textContent = worldCardState.minimized ? 'Show' : 'Hide';
  // Compact mode for small/medium sizes: tighter padding, 1-col meta, scaled fonts to stop drift/offset/overflow
  const isCompact = !worldCardState.minimized && (w < 460 || h < 360);
  worldCard.classList.toggle('compact', isCompact);
}

function clampWorldCardState() {
  const bounds = getWorldCardBounds();
  worldCardState.width = clamp(worldCardState.width, bounds.minWidth, bounds.maxWidth);
  worldCardState.height = clamp(worldCardState.height, bounds.minHeight, bounds.maxHeight);
  worldCardState.x = clamp(worldCardState.x, 12, Math.max(12, window.innerWidth - worldCardState.width - 12));
  worldCardState.y = clamp(worldCardState.y, 12, Math.max(12, window.innerHeight - worldCardState.height - 12));
}

function loadWorldCardState() {
  const defaults = createDefaultWorldCardState();
  try {
    const raw = window.localStorage.getItem(WORLD_CARD_STATE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      x: numberOr(parsed.x, defaults.x),
      y: numberOr(parsed.y, defaults.y),
      width: numberOr(parsed.width, defaults.width),
      height: numberOr(parsed.height, defaults.height),
      minimized: Boolean(parsed.minimized)
    };
  } catch (error) {
    return defaults;
  }
}

function saveWorldCardState() {
  try {
    window.localStorage.setItem(WORLD_CARD_STATE_KEY, JSON.stringify(worldCardState));
  } catch (error) {
    console.warn('[void] world card state save failed:', error);
  }
}

function createDefaultWorldCardState() {
  const maxWidth = Math.max(380, window.innerWidth - 48);
  const maxHeight = Math.max(320, window.innerHeight - 48);
  return {
    x: 24,
    y: 24,
    width: Math.min(560, maxWidth),
    height: Math.min(Math.max(380, Math.floor(window.innerHeight * 0.68)), maxHeight),
    minimized: false
  };
}

function getWorldCardBounds() {
  // Tighter but usable mins to stop text offset / drift at "smallest" sizes.
  // Still allows compact mode; content inside will adapt via .compact rules.
  const minW = Math.max(340, Math.min(380, window.innerWidth - 40));
  return {
    minWidth: minW,
    maxWidth: Math.max(minW + 20, window.innerWidth - 32),
    minHeight: 280,
    maxHeight: Math.max(300, window.innerHeight - 32)
  };
}

function appendMeta(label, tag) {
  if (!worldMeta) return;
  const pill = document.createElement('div');
  pill.className = 'meta-pill';
  pill.innerHTML = `<small>${tag}</small><span>${label}</span>`;
  worldMeta.appendChild(pill);
}

function appendInteractiveMeta(label, tag, onClick) {
  if (!worldMeta) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'meta-pill interactive';
  button.innerHTML = `<small>${tag}</small><span>${label}</span>`;
  button.addEventListener('mouseenter', () => audio.playUiClick(860));
  if (onClick) {
    button.addEventListener('click', () => {
      worldMeta.querySelectorAll('.meta-pill.interactive').forEach((pill) => pill.classList.remove('active'));
      button.classList.add('active');
      void onClick();
    });
  }
  worldMeta.appendChild(button);
}

function appendAtlasDossier(world) {
  const atlas = world.atlas;
  const surface = atlas.surfaceOverview;

  appendMeta(atlas.type, 'type');
  appendMeta(atlas.environment, 'environment');
  appendMeta(atlas.composition, 'composition');
  appendMeta(atlas.atmosphere, 'atmosphere');
  appendMeta(atlas.gravity, 'gravity');
  appendMeta(atlas.ozoneEntry.name, 'ozone entry');
  appendMeta(surface.target, 'surface target');
  appendMeta(surface.landingBiome, 'biome highlight');
  if (world.locked && world.unlockGate?.message) {
    appendMeta(world.unlockGate.code, 'gate code');
  }
  if (activeWorld && activeWorld.id === world.id) {
    if (world.states?.before?.label) {
      appendInteractiveMeta(world.states.before.label, 'state', () => triggerWorldState(world, 'before'));
    }
    if (world.states?.after?.label) {
      appendInteractiveMeta(world.states.after.label, 'state', () => triggerWorldState(world, 'after'));
    }
  }

  appendDossierSection('Ozone Entry Layer', atlas.ozoneEntry.sequence);
  appendSurfacePanel(surface);
  if (world.locked && world.unlockGate?.message) {
    appendDossierSection('Code Gate', [
      world.unlockGate.message,
      `Gate key placeholder: ${world.unlockGate.code}`
    ]);
  }
  if (world.id === 'crimson-void') {
    appendDossierSection('Crimson Terrain Detail', [
      'crimson reflective water / black-red mirror liquid',
      'obsidian vein terrain',
      'floating dark-red orbs',
      'terrain hazards active',
      'Crimson Ziggurat Fields'
    ]);
  }
  appendDossierSection('Terrain Biomes', atlas.biomes);
  appendDossierSection('Flora / Fauna', atlas.floraFauna);
  appendDossierSection('Entry To Surface Match', [atlas.entryToSurfaceMatch]);
}

function appendSurfacePanel(surface) {
  const panel = document.createElement('section');
  panel.className = 'atlas-surface-panel';
  panel.innerHTML = `
    <div class="atlas-section-title">Surface Overview</div>
    <dl>
      <div><dt>Landing biome</dt><dd>${escapeHtml(surface.landingBiome)}</dd></div>
      <div><dt>Terrain read</dt><dd>${escapeHtml(surface.terrainRead)}</dd></div>
      <div><dt>Materials</dt><dd>${escapeHtml(surface.materials)}</dd></div>
      <div><dt>Hazards</dt><dd>${escapeHtml(surface.hazards)}</dd></div>
    </dl>
  `;
  worldMeta.appendChild(panel);
}

function appendDossierSection(title, items = []) {
  const section = document.createElement('section');
  section.className = 'atlas-dossier-section';
  const list = items.map((item) => `<li>${escapeHtml(item)}</li>`).join('');
  section.innerHTML = `
    <div class="atlas-section-title">${escapeHtml(title)}</div>
    <ul>${list}</ul>
  `;
  worldMeta.appendChild(section);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function showToast(message) {
  if (!toast || !message) return;
  toast.textContent = message;
  toast.classList.add('visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('visible'), 1800);
}

function loop() {
  if (paused) return;
  rafId = requestAnimationFrame(loop);
  if (scene) {
    try {
      const levels = audio.getLevels();
      scene.setLevels(levels);
      scene.update();
      syncSceneRuntimeData();
      audio.tickWarble(levels);
    } catch (err) {
      console.error('[void] scene update error (planets may be affected, try hard reload):', err);
      // Do not disable scene to keep planets visible; user can hard reload
    }
  }
  lyricsSidebar?.update(audio.getLyricTime());
}

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen().catch(() => {});
  } else {
    document.exitFullscreen();
  }
}

function buildLyricsMeta(world = null) {
  const context = audio.getLyricContext(world || null);
  return `${context.label} // offset ${formatOffset(context.offset)}`;
}

function syncBuildIndicator() {
  if (!buildIndicator || !buildLabel || !buildStatus || !buildPort || !buildDetail) return;
  const port = window.location.port || 'file';
  const params = new URLSearchParams(window.location.search);
  const queryBuild = params.get('build');
  const wrongPort = port !== BUILD_INFO.expectedPort;
  const staleBuild = !wrongPort && queryBuild && queryBuild !== BUILD_INFO.version;
  const status = wrongPort ? 'wrong-port' : staleBuild ? 'stale' : 'live';

  buildIndicator.dataset.status = status;
  document.body.dataset.portStatus = status;
  buildStatus.textContent = status === 'wrong-port' ? 'WRONG PORT' : status === 'stale' ? 'STALE' : 'LIVE';
  buildPort.textContent = `port ${port}`;
  buildLabel.textContent = BUILD_INFO.version;

  if (wrongPort) {
    buildDetail.textContent = `expected ${BUILD_INFO.expectedPort} for the live atlas`;
    buildIndicator.title = `Expected port ${BUILD_INFO.expectedPort}.`;
  } else if (staleBuild) {
    buildDetail.textContent = `query was ${queryBuild}; runtime normalized to ${BUILD_INFO.version}`;
    buildIndicator.title = 'Stale build tag detected.';
  } else {
    buildDetail.textContent = `${BUILD_INFO.channel} atlas ready`;
    buildIndicator.title = 'Live atlas build';
  }

  if (!wrongPort && queryBuild !== BUILD_INFO.version) {
    params.set('build', BUILD_INFO.version);
    const next = `${window.location.pathname}?${params.toString()}${window.location.hash}`;
    window.history.replaceState({}, '', next);
  }
}

function publishAtlasDebugState() {
  document.body.dataset.atlasBuild = BUILD_INFO.version;
  document.body.dataset.activeWorld = activeWorld?.id || '';
  window.__VOID_ATLAS_BUILD = BUILD_INFO;
  window.__VOID_ATLAS_RUNTIME = {
    expectedPort: BUILD_INFO.expectedPort,
    actualPort: window.location.port || 'file',
    build: BUILD_INFO.version
  };
  window.__VOID_ATLAS_WORLDS = WORLDS.map((world) => ({
    id: world.id,
    name: world.name,
    locked: Boolean(world.locked)
  }));
  window.__VOID_ATLAS_LOCKED_GATE = LOCKED_WORLD.unlockGate;
  window.__VOID_ATLAS_DEBUG = {
    enterWorldById: async (worldId) => {
      const world = WORLDS.find((entry) => entry.id === worldId);
      if (!world || world.locked) return false;
      await enterWorld(world);
      return true;
    },
    returnToHub: async () => {
      await returnToHub();
      return true;
    },
    getActiveWorldId: () => activeWorld?.id || null,
    getLyricOffset: () => audio.getLyricContext(activeWorld || null).offset,
    setNavigationKey: (key, pressed = true) => scene?.setNavigationKey?.(key, pressed) || false,
    getSceneState: () => scene?.getDebugState?.() || null
  };
}

function syncSceneRuntimeData() {
  const state = scene?.getDebugState?.();
  if (!state) return;
  document.body.dataset.sceneMode = state.mode || '';
  document.body.dataset.navEnabled = state.roomNav?.enabled ? '1' : '0';
  document.body.dataset.navEngaged = state.roomNav?.engaged ? '1' : '0';
}

function getRequestedWorldId() {
  const params = new URLSearchParams(window.location.search);
  return params.get('world') || '';
}

async function maybeAutoEnterRequestedWorld() {
  if (!requestedWorldId || activeWorld || !started) return;
  const world = WORLDS.find((entry) => entry.id === requestedWorldId && !entry.locked);
  requestedWorldId = '';
  if (!world) return;
  await enterWorld(world);
}

function syncLyricControls(world = activeWorld) {
  if (!lyricsOffsetReadout) return;
  const context = audio.getLyricContext(world || null);
  lyricsOffsetReadout.textContent = formatOffset(context.offset);
  lyricsSidebar?.setMeta(buildLyricsMeta(world || null));
}

function adjustLyricOffset(delta) {
  const next = audio.nudgeCurrentLyricOffset(delta);
  syncLyricControls(activeWorld);
  showToast(`Lyric offset ${formatOffset(next)}`);
}

function resetLyricOffset() {
  const next = audio.resetCurrentLyricOffset();
  syncLyricControls(activeWorld);
  showToast(`Lyric offset ${formatOffset(next)}`);
}

function handleSceneNavigationKey(event, pressed) {
  if (!scene || !activeWorld) return false;
  const key = event.key.toLowerCase();
  if (!['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
    return false;
  }
  return scene.setNavigationKey?.(key, pressed) || false;
}

function formatOffset(value) {
  const sign = value >= 0 ? '+' : '-';
  return `${sign}${Math.abs(value).toFixed(2)}s`;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function numberOr(value, fallback) {
  return Number.isFinite(Number(value)) ? Number(value) : fallback;
}

// Expose for onclick fallback and safety (in case module eval order or cache issues)
window.startExperience = startExperience;
window.handleBeginClick = handleBeginClick;
