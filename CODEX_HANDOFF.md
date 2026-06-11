# CODEX HANDOFF — Void Planet (Statiic Season V2)

> Read this file first before touching any code. It explains what exists, why it exists this way, and how to extend it without breaking V2.

---

## What This Project Is

**Void Planet** is an ambient, always-on, audio-reactive visual experience for the *Statiic Season* universe. It runs in a browser, has no build step, and loops two music tracks behind a reactive 3D scene.

**Aesthetic anchors (do not violate):**
- Pure void black background with crimson glow
- A single dark planet, slightly above center, rotating slowly
- 6 orbiting dark orbs at varying radii — they pulse with the mids
- ~800 crimson dust particles drifting right-to-left — opacity reacts to highs
- Reflective dark metallic floor
- **A lone hooded silhouette standing on the floor, facing the planet** (The Watcher — Toby/Statiic)
- Animated film grain + vignette + faint scanlines
- Synthesized ambient drone with random "signal tick" events, sitting underneath the music
- One key light source, off-frame lower-right, crimson
- No UI, no menus, no text in-scene

**See also:** `statiic_season_visual_style_sheet.md` for the locked palette and motifs.

---

## Stack & Constraints (do not change without reason)

- Vanilla HTML + CSS + ES modules. **No npm. No bundler. No build step.**
- Three.js loaded via importmap from `unpkg.com`. Pinned to `0.160.0`.
- Web Audio API for all synthesized sound. AnalyserNode for music reactivity.
- Two MP3s in `tracks/` form the looping playlist. Sequential play with 2.5 s crossfade.
- Single folder. `index.html` is the entry point.
- Must run by `python3 -m http.server` (Safari requires this; other browsers can double-click).

---

## File-by-File

```
void-planet/
├── index.html       Entry. DOM + importmap + module script tag.
├── style.css        Overlays (grain, vignette, scanlines), loading screen, palette.
├── main.js          Boot, animation loop, key handlers, visibility pause, wires music to audio.
├── scene.js         All Three.js — scene graph, silhouette, music-reactive parameters.
├── audio.js         All synth audio — drone, sub, shimmer, random ticks. Exposes ctx + compressor.
├── music.js         Track loader, sequential looper with crossfade, AnalyserNode + bands export.
└── tracks/          MP3 playlist files. Replace these or edit music.js TRACKS array.
```

### `index.html`
Importmap pins `three` to `0.160.0`. Loads Google Fonts (Special Elite, VT323). DOM stack bottom-to-top: `#scene-canvas` → `#grain-canvas` → `#vignette` → `#scanlines` → `#loading-overlay`. The loading overlay is the first user gesture, required for the Web Audio context.

### `style.css`
All colors come from the visual style sheet. Scene canvas fades in over 2 s when `.active` is applied. Grain uses `mix-blend-mode: overlay` at 10% opacity. Vignette and scanlines are static CSS overlays.

### `main.js`
- Calls `initScene()` immediately, defers audio + music until first user gesture.
- On gesture: `initAudio()` → `initMusic(ctx, compressor)` → `activateScene()` → start render loop.
- Visibility change pauses the render loop entirely.
- Keys: `M` mute, `F` fullscreen, `Esc` exit fullscreen.

### `scene.js`
Exports `initScene()`, `animateScene()`, `activateScene()`.

**`BASE` constants at top of file** are the resting values for everything reactive. Modulation around these is driven by `bands` imported from `music.js`.

- Planet: procedural vertex displacement, no textures.
- Orbs: 6 with independent `userData` orbit parameters; emissive + scale modulated by `bands.mid`.
- Particles: 800 additive points, wraparound; opacity modulated by `bands.high`.
- Floor: metallic PBR. **No realtime reflection** (kept stable for V2).
- Background: large inverted sphere with custom gradient ShaderMaterial.
- Silhouette ("The Watcher"): a Group of three primitives — tapered cylinder torso + slightly elongated sphere head + cone cape skirt. All MeshStandardMaterial in `#050505`. Positioned at `(-1.9, -1.6, 1.6)` and `lookAt(0,0,0)` — facing the planet.
- Camera: 35 FOV base, sinusoidal drift over 40 s, FOV punch tied to `bands.bass`.
- Crimson key light intensity: 35 base, +18 * `bands.bass`.
- Grain canvas: 320×320, redrawn every 2nd frame.

### `audio.js`
- Single AudioContext, created lazily on first user gesture.
- Signal chain: every synth source → `compressor` → `masterGain` → `destination`.
- Music routes into the same `compressor` via `music.js` (which exposes its own gain bus and analyser before that).
- Layers:
  - **Drone:** 2 sawtooths at 55 / 55.3 Hz → LFO'd lowpass.
  - **Sub:** 27.5 Hz sine.
  - **Shimmer:** noise → bandpass at 2400 Hz → LFO'd amp.
  - **Ticks:** random sawtooth bursts every 8–22 s.
- Exports `getAudioContext()` and `getMusicDestination()` — the entry point for music routing.
- `toggleMute()` ramps `masterGain` to 0 / 0.6.

### `music.js`
- `initMusic(ctx, destination)` — loads all tracks (parallel `fetch` + `decodeAudioData`), then starts playing the first.
- Sequential playback with **2.5 s crossfade** between tracks. Loops infinitely.
- A `setInterval` watchdog re-queues the next track if scheduling drifts (e.g. after tab throttling).
- `AnalyserNode` (FFT 512, smoothing 0.75) sits between the music bus and the compressor.
- Exports `bands` object — `{ bass, mid, high, level }` all 0..1.
- Exports `sampleBands()` — call once per frame from `scene.js` to refresh the values.
- Exports `setMusicVolume(v)` for runtime adjustment.

---

## How to Extend (Common Asks)

> Make changes near the top of the relevant file. Keep each addition behind a constant so it can be toggled.

### Swap tracks
Replace files in `tracks/` (same filenames) **or** edit the `TRACKS` array in `music.js`. Any number of files; they loop in order.

### Tune reactivity strength
All in `scene.js`. In `animateScene()`, find the lines like `BASE.planetEmissive + bass * 0.55` and adjust the multiplier. Higher = more dramatic.

### Add a second silhouette (Toby + Statiic side by side)
Duplicate `createSilhouette()` as `createSilhouettePair()`:
```js
function createSilhouettePair() {
  createSilhouette(); // Toby at (-1.9, -1.6, 1.6)
  // Add Statiic at (-1.4, -1.6, 1.45), faintly offset, slightly smaller
}
```
Statiic should be subtly different — maybe scale 0.93, slight rotation, head tilted a few degrees.

### Add literal reflection on the floor
Replace `createFloor()` with the `Reflector` recipe from V1's handoff. Note: `Reflector` + `FogExp2` can show banding in the reflection — switch fog to linear if needed.

### Camera shake on hard bass hits
In `animateScene()`, after the existing camera drift:
```js
if (bass > 0.75) {
  camera.position.x += (Math.random() - 0.5) * 0.03 * bass;
  camera.position.y += (Math.random() - 0.5) * 0.02 * bass;
}
```

### Display "Crimson Band bulletin" text every ~2 minutes
Add a `<div id="bulletin">` above `#vignette`. Every 120 s, fade in a Crimson Band bulletin string (use Special Elite, signal gray, distorted on/off). See `statiic_season_lore_bible_v1.md` for templates.

### Lower the synth drone when music is loud
In `audio.js`, expose `setSynthVolume(v)`. In `main.js` after `initMusic` resolves, call `setSynthVolume(0.4)`. Or implement a ducking sidechain by tying drone gain inversely to `bands.level`.

### Audio-driven dust velocity
In `scene.js animateScene()`, scale the per-particle velocity by `(1 + bands.high * 2)` before integration. Dust will rush during shimmery moments.

---

## Going to V3 (Wishlist)

- Add `EffectComposer` + `UnrealBloomPass` so the orbs glow more on peaks.
- Add literal `Reflector` floor (currently faked via PBR).
- Add a second silhouette (Statiic) standing slightly offset from the first (Toby) — visualizing the Swap.
- Add a "broadcast overlay" — Crimson Band bulletin text fading in every couple of minutes.
- Replace the synth drone with a ducking sidechain that responds inversely to music level.
- Add a beat-detection layer (peak picking on `bands.bass`) so kicks trigger a one-shot flash rather than continuous modulation.
- Optional dev panel toggled by `?` key — shows FPS, current track name, band levels.

---

## What NOT to Do

- ❌ Don't add a build step (Vite, Webpack, Parcel, etc.).
- ❌ Don't add bright colors. The palette is locked.
- ❌ Don't add user-controllable camera (no OrbitControls). The framing is the framing.
- ❌ Don't introduce framework dependencies (React, Vue, etc.).
- ❌ Don't break the click-to-begin overlay — it's how we satisfy the browser autoplay policy.
- ❌ Don't make the silhouette move toward the planet, leave the floor, or animate aggressively. It watches. That's all.
- ❌ Don't auto-skip tracks based on user input. The piece is meant to play through.

---

## Coding Conventions

- ES modules with `import`/`export`. No CommonJS.
- 2-space indent.
- Module state at the top, public exports next, builder functions at the bottom.
- All numeric tuning constants live near where they're used.
- Comments explain *why*, not *what*.
- Keep each file under ~400 lines. If it grows past that, split it.

---

## If Something Breaks

1. Open browser DevTools console. Look at the first red error.
2. **"Failed to resolve module specifier 'three'"** → importmap didn't load. User opened with `file://` in Safari. Tell them to use `python3 -m http.server 8012`.
3. **Silent music** → check `audioCtx.state` is `"running"`. If `"suspended"`, the user click wasn't registered. Reload and click the overlay again.
4. **"DecodeAudioData failed"** → MP3 file is missing or corrupted. Check `tracks/` exists and files are valid MP3.
5. **Choppy FPS** → drop `setPixelRatio` cap from 1.5 to 1.0; reduce particle count from 800 to 400; bump grain redraw to every 3rd frame.
6. **Tracks don't loop / get stuck** → the watchdog `setInterval` in `music.js` should rescue scheduling drift. If it still fails, increase `CROSSFADE_SEC` to 4 and verify the buffers loaded (`buffers.length` should equal `TRACKS.length`).

---

*V2: The Watcher stands. The signal loops. The reckoning is observed.*
