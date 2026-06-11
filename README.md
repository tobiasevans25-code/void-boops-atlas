# Void Planet Atlas

An interactive Static Season atlas with orbiting worlds, in-world descent, per-planet audio, lyric sync, and terrain dossiers.

---

## How to Run

Use one port only: `8012`.

### Option 1 — Use the launcher (recommended)
Double-click `Open Grok Void Atlas.command` (inside this folder, or the copy on your Desktop).

The launcher:
- Binds cleanly to 127.0.0.1:8012
- Adds `?build=...` cache-buster from current WorldData.js
- Refuses to stack a second server on the port
- Opens http://127.0.0.1:8012?... automatically
- Logs to `.void-atlas-server.log` next to the project

To stop: close the Terminal window that the launcher opened, or press Control-C in it.
To restart: close the old Terminal, then double-click the launcher again.

### Option 2 — Run the local server directly
Open Terminal, cd to this folder and run:

```bash
python3 -m http.server 8012 --bind 127.0.0.1
```

Then open: **http://127.0.0.1:8012** (add ?build=... manually for cache-busting during dev).

---

## Local Testing Stability (dev only — prevents stale cache confusion)

When iterating on planet visuals (especially outer surfaces), **browser cache + localStorage + lingering server processes** are the #1 source of "it looks broken / old" reports.

**Clean test ritual (do this before judging any visual change):**

1. In terminal: `pkill -f "http.server 8012" || true` (stop any old server on the port)
2. `cd /Users/tstylin22/GROK_VOID_ATLAS`
3. `python3 -m http.server 8012`  (or double-click `Open Grok Void Atlas.command` — preferred, it auto-adds ?build= and checks)
4. In browser: go to **http://127.0.0.1:8012** (preferred over localhost for some setups)
5. **Hard reload immediately**: ⌘ + Shift + R (or right-click reload → Empty Cache and Hard Reload)
   - This is critical on first open after launcher: subresource .js + canvas texture gens + 22MB WAV can 304-stale from prior localhost visits, causing "glitchy first load, smooth after refresh".
6. Confirm bottom-left build pill says **LIVE** and the exact version string that matches your current WorldData.js BUILD_INFO.version (e.g. something-grok-...)
7. If planets still look stale after the above:
   - DevTools → Application tab → Clear storage → "Clear site data" for this origin (only affects localhost:8012)
   - Or in console: `window.__clearAtlasTestState()` (clears only the two Atlas test keys then reloads)
8. For audio-heavy worlds (Emerald/Glass/Dark use the 22MB creeper WAV): first entry may still hitch once while decode buffers; subsequent entries in same session are smooth. Preload was lowered to 'metadata' to help.
9. Emerald (and other heavy rooms) environment construction (260+ motes, crystals, shards, 1024px mirror textures, fog veils, Anunnaki structures, etc.) is now **lazy** — only built the first time you actually descend into that world in the current page session. This makes the initial hub load much lighter and attributes the "super laggy on first entry every fresh load" cost to the moment you click the planet (where it belongs). Once built for the session, re-entering is smooth. Reduced instance counts in Emerald build for even smaller first-entry cost. Hard reload still pays once per visit on new load.
8. Click "Click To Begin Signal", drag orbit, test the target planet (Emerald, Dark Static, etc.)
   - If button does nothing (no overlay hide, no 3D start): a parse/runtime error in an imported module prevented the startExperience wiring from running. Hard reload (⌘⇧R) first. To open Console/inspect when you "dont see the option for inspect button": press **⌘ + Option + I** (works in Chrome/Safari/Edge on Mac regardless of context menu). Look for red errors, note the file+line (e.g. StaticRoomTemplate.js), then report the exact text. The loading screen now shows a small keyboard hint.

**What localStorage holds (safe to clear for testing):**
- `void-atlas-world-card-v1` — world info panel position/size
- `void-atlas-lyric-offsets-v1` — per-track lyric timing tweaks (dev convenience)

These are **not** user data. Clearing them only resets the Atlas dev panel + sync prefs for this tester machine.

**Never test with many other heavy tabs / other AI browser sessions** if you see stutter — WebGL + audio can contend.

The code already detects stale builds via the `?build=...` query param and shows "STALE" in the pill. The launcher passes the current version automatically.

---

## Controls

| Key | Action |
|-----|--------|
| Click | Begin the signal / select a world |
| Drag | Rotate the orbit line in the hub |
| Any key | Also begins the signal |
| **M** | Mute / unmute everything |
| **F** | Toggle fullscreen |
| **Esc** | Close active layer / return / exit fullscreen |

No visible UI. The piece is the piece.

---

## File Layout

```
GROK_VOID_ATLAS/
├── index.html             Entry. DOM + importmap + module script.
├── style.css              Overlays, palette, loading screen.
├── main.js                Boot, animation loop, key handlers.
├── scene.js               Three.js scene + silhouette + reactivity hooks.
├── PlanetScene.js         Main Three scene controller + hub + room routing.
├── VoidPlanet.js          Orbiting planet meshes + per-world outer detail extras.
├── StaticRoomTemplate.js  In-world "room" surfaces and interactions per planet.
├── scene-materials.js     Procedural canvas textures (paintVolcanic, paintEmerald, etc) + materials.
├── AudioManager.js        AudioContext, track channels, analyser.
├── WorldData.js           WORLDS + BUILD_INFO + lyrics.
├── tracks/                .mp3 / .wav (note: creeper .wav used by Emerald/Glass/Dark/False)
├── Open Grok Void Atlas.command   One-click launcher (also on Desktop)
├── README.md              This file.
└── ...
```

---

## Audio Architecture

```
                          ┌──────────────────┐
  Drone / Sub / Shimmer ──┤                  │
  Random ticks ───────────┤   compressor     ├──→ masterGain ──→ destination
                          │  (-12dB, 4:1)    │
  Music ─→ musicBus ─→ analyser ─────────────┘
```

- All synth layers (drone, sub, shimmer, ticks) feed the master compressor.
- Music feeds an `AnalyserNode` first, then into the same compressor.
- The analyser exposes `bands.bass / mid / high / level` (0..1) — read every frame by `scene.js`.

## Music Reactivity Mapping

| Source band | Frequency range | Drives |
|---|---|---|
| **Bass** | ~0–470 Hz | planet emissive, crimson key light intensity, camera FOV punch |
| **Mid** | ~470–3800 Hz | orb emissive intensity, orb scale pulse |
| **High** | ~3800–12000 Hz | crimson dust opacity |

Tuning lives at the top of `scene.js` in the `BASE` constants.

---

## Swap the Tracks

Replace either file in `tracks/` with your own MP3, **keep the same filename**.
Or edit the playlist directly in `music.js`:

```js
const TRACKS = [
  'tracks/now-youre-a-king.mp3',
  'tracks/rumble-smuggle.mp3'
];
```

Add as many entries as you want. They'll loop in order with crossfade.

---

## Performance

- Pixel ratio capped at 1.5.
- Render loop pauses when the tab is hidden.
- Grain redraws every 2nd frame.
- AnalyserNode FFT is 512 (light).
- Targets 60 fps on a 2020+ MacBook Air at 1440p.

---

## Tested Environments

- macOS Sonoma — Safari 17+, Chrome, Firefox
- Windows 11 — Chrome, Firefox, Edge
- iOS Safari — works (click required for audio)
- Android Chrome — works

---

## Known Quirks

- **Safari + `file://`** blocks ES modules. Use the local server.
- **First click required** by browser autoplay policy. The loading overlay handles it.
- **Three.js + Google Fonts loaded from CDN** — needs internet on first load. Both are cached after that.
- **Music files**: 64 kbps MP3s at ~3 MB each. Initial load may take 1–3 s depending on connection.

---

## Next Safest Pass (notes only — not built)

- Azure Shoreline should be handled later as a sub-zone / landing-plane system, not as a new outer planet.
- Do not add new worlds/voids/lore in the current Atlas outer-planet parity + usability scope.

*Stable first. Reactive now. Flashy later.*

---

## Visual Research Pass — "Grok research" folder (Desktop, ~June 2026)

Conducted direct visual research by listing and reading (via multimodal image description) dozens of images from `/Users/tstylin22/Desktop/Grok research/` (the primary set of concept art, planet renders, multi-panel orbit diagrams, and labeled world sheets). Also noted related Desktop items (Void planet photos/ are mostly prior screenshots; not primary for this pass).

**Key mappings of researched images → existing worlds & environments (no new planets created):**

- **Crimson Void**: IMG_6323.jpeg, IMG_6324.jpeg, IMG_6325.jpeg, E5FA9AD7-1265-40A4-88D2-854BDEDCF242.jpeg + orbit sheets (6326/6327/6335). Red-hot cracked planet with deep intentional lava vein networks, spiky gothic cathedral/ziggurat tower clusters on broken black rock shelves/cliffs, floating red orbs + debris rings, heavy red stormy sky with lightning, central glowing "heart"/portal structures in ruins, high vertical drama + sparks. Used to push "Crimson-density" further with more readable fracture geography and integrated surface architecture.

- **Emerald Void**: IMG_6330.jpeg (labeled "EMERALD VOID PLANET"), 1C02B7F0-E53A-41EA-87D5-993B4E3FE744.jpeg, 94E81A57-B32B-4043-85C7-FFF614DC1EC3.jpeg (top half), cross-referenced with 0829D512 (mirror basin). Emerald-green landmasses with gold-lit cracks/filaments, crystalline spires + towers growing from "vegetated" fractured continents, large central mirror/reflective basin with bright core glow, floating geometric shards/cubes/platforms in clean rings, green energy arcs/lightning, "celestial alloy" luminous quality, structured (not random) illusion fractures. Directly informed stronger "real structure + gold networks + memory shards + collapse rings + mirror-basins" while keeping distinct from Glass.

- **Glass Mirror / Reflection Core**: 0829D512-97B4-469F-B7D5-21E93DBE8696.jpeg + orbit labels ("GLASS MIRROR"). One dominant large smooth bright reflective "eye"/basin with intense core light, surrounding dark cracked shell with thin blue energy veins, floating clear/blue crystals, high-contrast facets and refractions. Pushed cleaner geometric shard continents, long crystal streaks, bright cores, micro-facets on land.

- **Gold Void (Locked)**: IMG_6329.jpeg (labeled), 40572F2E-1675-40E9-9DDA-3C042E264551.jpeg, 8FC8E0DA-4527-48B8-B32D-1C84A1A2A9AA.jpeg, BE1CC4A0-2D20-458D-8DFB-53D78A898F27.jpeg (Assyrian's World 1.3 variant), 94E81A57 bottom half. Rich gold/amber glowing cracks + energy on dark base, extremely dense symmetrical ancient empire architecture (stepped ziggurats, obelisks, winged statues/griffins, bridges over reflective gold "water"/floors, carved details), floating crystals + orbiting debris, grand central temple with bright aureate core/light, luminous "radiant/collapsing" feel. Used to amp Gold's seal, rings, dust, and surface "city" suggestion + 3D empire elements.

- **Dark Static**: IMG_6331.jpeg (labeled "PURPLE STATIC VOID PLANET" / Dark Static), 6120899D-D2EB-427C-80BF-243B2C791C9E.jpeg. Black-purple planet, intense purple/blue electric lightning/vein crack networks across surface, tall spiky towers, floating rectangular "signal/debris" blocks in orbit, corrupted ionized static energy, digital rot/glitch quality. Informed stronger electric veins, rot clusters, broadcast lines, rectangular glitch elements.

- **Azure's Gate**: 37C9E1AA-3044-4B54-B9DF-B85FC24DF901.jpeg + orbit labels. Dark planet with thick black obsidian shoreline/banded layers, stepped ziggurat structures with gold trim/accents, large glowing blue/cyan portal/ring arcs, golden dust/particles, reflective dark water/blackwater areas. Reinforced shoreline bands, ziggurat count + gold, portal strength, gold dust.

- **System / Broken Orbit Line + Environments / Descent**: IMG_6326.jpeg, IMG_6327.jpeg, IMG_6335.jpeg (multi-panel "BROKEN VOID LINE" concept sheets with labels for all worlds, front/side/overhead/traveler POV/broken orbit angles, "one void broken timeline different tracks", debris hanging off the line, emphasis on unique per-world visual language + "descends through ozone shells"). Validated + inspired hub orbit presentation, floating debris as silhouette element, dramatic core/rim lighting, and room "surface" feeling like landing inside these cinematic ruined planetary empires.

**General motifs extracted for all worlds/environments**:
- Intentional (not random) fracture/vein networks that read as power, blood, or energy conduits.
- Architecture (gothic spires, ziggurats, obelisks, statues) integrated into or erupting from the planetary "skin" — readable even on the small orbit planets and in the 2D sphere textures.
- Strong central "basin/eye/core" reflective or glowing areas per world.
- Floating geometric debris (shards, cubes, rects, orbs) in rings/fields as key part of silhouette and room dressing.
- Dramatic swirling/cloudy skies with energy (red, green, gold, purple, blue).
- High contrast internal glow through cracks + rim lighting.
- Mix of hard geometric (stepped, obelisk, rect debris) + organic fractures.
- Reflective cracked "ground" planes and vertical drama in the full environments.

**Immediate improvements made (targeted, no new worlds/lore, only inside GROK_VOID_ATLAS, respecting prior lazy/perf/brightness work)**:
- Refined procedural sphere textures (scene-materials.js painters) with more specific basin shapes, architectural silhouette marks (dark towers/zigs on land), stronger intentional gold/electric/lava vein lattices, enhanced mirror pools/collapse rings, added hotspots and grain matching the dramatic glows and contrast in the concepts. Added inline comments citing the image themes.
- Added matching 3D elements in StaticRoomTemplate build* (more vertical tower clusters, obelisks/winged-statue like forms for Gold/Crimson/Azure, extra mirror planes and shard clusters for Emerald/Glass, rectangular glitch debris for Dark, denser bridges/shelves for Fractured, more portal/gold dust emphasis for Azure). Kept within existing lazy ensureEnvironmentBuilt + count discipline.
- Orbit planet extras (VoidPlanet) and some lighting/backdrop tweaks (PlanetScene) to better evoke the labeled concept art (rings of geo debris, core glow intensity, surface "city" read on small spheres).
- **3D orbit layers / broken line enhancement (this pass)**: Upgraded createBrokenOrbit in PlanetScene.js to spawn explicit 3D hanging crystal/debris meshes parented to each arc segment (with independent bob + spin animation). Slightly raised arc visibility. This creates real multi-layer 3D "orbit line with dangling elements" directly resembling the prominent hanging debris/crystals in the research orbit sheets (IMG_6326, 6327, 6335). Combined with existing voidRails, debrisField, lightningThreads, near/far stars, and per-planet shells, the hub now has richer layered depth.
- Documented here + version bump for cache-bust. The research images were used as direct visual north star for "resembling" while preserving each world's distinct identity (Emerald illusion-crystalline vs Glass pure mirror, etc.) and the "broken orbit + descent" fantasy.

This pass makes the outer planets and their full environments feel more like they came from the same cinematic concept art bible as the researched images.

Next test ritual: double-click the launcher, hard reload (⌘⇧R), explore the updated worlds (especially Emerald, Gold, Crimson, Dark, Azure for the biggest lifts).

*Research referenced only for improvement of the existing copy in GROK_VOID_ATLAS. No files outside this dir were modified.*

---

## Wrap-Up Status (as of final session)

**Current known state:** 
- Button/overlay: Robust fallbacks in place (inline onclick + early listeners + force-hide). Should advance past loading screen.
- 3D / Planets / Hub: Currently not reliably rendering (user reports only UX overlays visible, no planets, no 3D content). Recent attempts to add 3D orbit layers/hanging debris (to match research images) led to init failures, "spaghetti", and planets disappearing. Reverted to minimal pre-layer state (basic planets, rails, debris, stars, lights). No complex arc hangers.
- Audio (music + ambience): Not playing in reported runs (best-effort in startExperience; may fail silently if tracks or context issues).
- Performance / First load: Lazy rooms and trims from prior passes still in effect.
- **Recommendation:** Always use the launcher + **hard reload (⌘⇧R)** after launch. Check Console (⌘⌥I) for errors on load/click. The build pill shows version for cache verification.

**Research integration (from provided spec + image folder):** 
- Visual motifs (layered terrain, platforms, dramatic lighting, hanging debris on orbits, etc.) were partially applied to textures and rooms.
- Full engineering optimizations (instancing, KTX2, WebGPU compute, gltf pipeline, memory budgets) noted in README but **not implemented** in this pass (would be future work if scope allowed). The provided research spec is a solid blueprint for scaling to more complex galaxies under low-RAM constraints.
- Backed off heavy 3D orbit changes to restore basic functionality.

**Original / Backup:** 
- Per strict constraints, **zero edits** were made outside /Users/tstylin22/GROK_VOID_ATLAS. The backup in Desktop/files/void-planet/ (and related zips/screenshots on Desktop) was only inspected via listing for confirmation — it remains untouched and intact (original files, no modifications from this session).

**Launcher:** Refreshed with current version for ?build= cache-busting. Double-click to test.

**Next steps if resuming:** 
- Hard reload ritual.
- If 3D still missing, the console errors will be key (likely init in PlanetScene or audio).
- The research folder + spec can guide future targeted improvements to rooms (more platforms/terrain) and hub (clean orbit line) without reintroducing load breakage.

This session focused on stabilizing after research experiments while documenting everything. Original backup confirmed safe.

*End of session.*
