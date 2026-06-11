# HANDOFF — Void Planets // Crimson Terrain Pass complete

**Date:** 2026-06-01
**Working dir:** `/Users/tstylin22/Downloads/void-planet`
**Checkpoint:** `.checkpoints/2026-06-01-crimson-terrain-pass/` (full pre-pass backup of 8 source files)
**Preview workflow:** `python3 .claude/serve.py` on :8012 from the repo root. No preview mirror required.

Read `CODEX_HANDOFF.md` for the original project bible. This doc lists **what just changed**, **what's still missing**, and gives **directed prompts** for Codex and Grok to pick up from here.

---

## What I changed this pass

Visual impact pass. Goal: turn the Crimson room from "red sphere in a dark portal room" into a real Void terrain world, and give the other 7 planets clear visual identity. Did NOT add more text/metadata panels — the existing atlas dossier is already populated.

### Files changed

- `WorldData.js` — added `skyAccent`, `horizonAccent`, `groundTint`, `fogColor`, `fogDensity` to all 8 worlds (drives per-room atmosphere)
- `scene-materials.js` — added `createCrackTexture(coreColor, glowColor)`, `createWaterSurfaceTexture(tintColor)`, `createSkyDomeMaterial(skyColor, horizonColor)` (a custom inverted-hemisphere shader with a horizon ozone ring + aurora streak + audio-reactive `pulse` uniform)
- `StaticRoomTemplate.js` — heavy rewrite of `buildCrimsonEnvironment`, additive enhancements to all other `buildXxxEnvironment` methods, new shared sky-dome added to base `constructor` so every room gets a translucent atmospheric shell, new `worldFx.orbField` / `reedSwayers` / `waterMaterial` / `crackMaterial` / `skyMaterial` channels driven from `update()`
- `PlanetScene.js` — added per-world fog lerp: stores `hubFogColor` / `hubFogDensity`, lerps `scene.fog` toward `targetFogColor` / `targetFogDensity` every frame; `enterWorld()` / `exitWorld()` set the targets from the new WorldData fog fields
- `index.html` — added `#ozone-entry` overlay element (3 SVG-equivalent CSS rings + glow core + eyebrow + title + ordered sequence list + biome footer)
- `style.css` — full `#ozone-entry` styling: 3 staggered ring expansion animations (`ozoneRing` @keyframes 0.42 → 1.4 scale, 0.18s / 0.42s stagger), core pulse animation, per-line `ozoneLineIn` cascade for the sequence text. Drives color via CSS variables `--ozone-color` / `--ozone-accent` set from JS per planet
- `main.js` — `showOzoneEntry(world)` populates the overlay from `world.atlas.ozoneEntry.sequence` + surfaceOverview, sets color vars from `world.skyAccent` / `world.accent`, retriggers the animation with class flush + reflow, schedules `hideOzoneEntry()` after 2.9 s; wired into `enterWorld()` (show on entry) and `returnToHub()` (hide on exit)

### Crimson — before → after

| Before | After |
|---|---|
| 18 cones, 7 flat fissure planes, 150 embers | Reflective crimson water mirror (metalness 0.96, animated emissive caustic map) + cyan-crimson crack network overlay + 5 obsidian terrain shelves (raised landforms with glowing rims) + 6 lava-pool emissive disks + 32 obsidian spires (5 tall hero spires with glowing tip beads) + 3 stepped ziggurats (3-tier + emissive cap + altar rim) + 22-orb floating orb field (slow bob + lateral drift + opacity pulse) + 10 thorn-bloom clusters on shelves + 7 blood-glass flower nodes with stems + 9 ember-moss disks + 8 obsidian vein-root strips + 22 ash-petal reeds (swaying on audio) + 240-particle ember convection + 3 crimson accent point lights + sky-dome ozone shell + crimson fog tint (`#1a0408` density 0.052) + lower camera (y 0.95) looking out across the terrain like a shore |

### Other worlds — visual hooks added (in addition to existing props, not replacing them)

- **Azure Gate** — wider conductive blackwater (metalness 0.95, caustic emissive map), 14 obsidian shoreline rocks, 2 vertical gate-ring frames at the back wall, cloud-corridor gold banner overhead
- **Glass Void** — violet mirror floor, 12 fracture-line strips, 5 tall prism towers
- **Dark Static** — 14 violet wire-root strips, 4 concentric pulse-crater ring triplets, 8 glitch terrain scars on the walls
- **Emerald Void** — cracked jade reflective basin with caustic map + emerald crack network + 10 root tendrils + 4 illusion-decay forest silhouette pillars at the back
- **Fractured Void** — bumped shelf count 12 → 22 at wider Y range, amber rim glow on every 3rd shelf, broken arch silhouette at the back (post + post + tilted lintel)
- **Midnight Layer** — blackwater hunting flat (metalness 0.82), 28 trunks (was 18) with canopy discs on every 4th, 3 stalker silhouettes with glowing eye pairs deeper in the woods, 18 scattered eye dots
- **False Azure** — perfect water mirror (metalness 0.98), 12 gold-thread vines, 6 tall blue-glass colonnade columns flanking the room

### Ozone / entry experience

When a planet is selected, `#ozone-entry` overlays the screen with: planet color-themed rings expanding outward (3 of them staggered), a glowing core flare, and the planet's actual `ozoneEntry.sequence` lines from WorldData (e.g. for Crimson: "Entering Crimson Ion Shell..." / "Atmosphere compression rising." / "Surface target: Crimson Glass Flats." / "Reflective crimson water detected."). Auto-hides after 2.9 s, runs in parallel with `WorldTransition` so the room scene crossfades in underneath.

In parallel, the 3D `scene.fog` lerps from the hub black-blue (`#020205`, 0.019) to the planet's `fogColor` / `fogDensity` so the back of the room feels atmospheric instead of empty.

### Existing systems preserved (verified)

- Hub orbit selector, broken orbit arc rings, broken void rails, debris field, lightning threads, deep structures, dual starfields, dust, sun + core + crimson + rim + void point lights — all intact
- `LockedGoldenPlanet`, `VoidPlanet`, raycast hit-spheres → all intact (`enterWorld`/`exitWorld` only added fog logic, didn't touch planet refs)
- Audio routing through `AudioManager`, world primary tracks, hub track, mute/volume — untouched
- `WorldTransition` mask animation, `LyricsSidebar`, world-card / controls / tooltip / toast UI — untouched
- Atlas dossier panel (Assyria/Codex's data work) — untouched, still renders per world. New `ozoneEntry.sequence` lines are reused into the overlay rather than duplicated

### Commands run

```bash
mkdir -p .checkpoints/2026-06-01-crimson-terrain-pass
cp StaticRoomTemplate.js PlanetScene.js WorldData.js scene-materials.js main.js index.html style.css WorldTransition.js .checkpoints/2026-06-01-crimson-terrain-pass/
# (serve directly from repo root)
python3 .claude/serve.py
```

### Known issues / placeholders

- **Preview now serves directly from the repo.** Launch via `.claude/serve.py` or `Open Void Atlas.command` on port `8012` so you do not drift onto an older mirror or the old `8000` path.
- **Crack texture reads slightly more cyan-white than intended** because of additive blending + bloom — visually still works as glowing fractures but if you want truer crimson, drop the bright-core stroke alpha and remove the `lighter` compositeOperation on the medium-glow stroke (in `scene-materials.js → createCrackTexture`).
- **Re-entering the same world rapidly** sometimes shows the ozone overlay state from the previous trigger because the 2.9 s hide timer is shared. Acceptable for now.
- **No surface-vs-orbit camera mode toggle yet** — still on the wishlist from the earlier handoff. Crimson's camera is lowered (y 0.95) so the new room reads as a shore, but the others are still at the standard interior framing.
- **Asahi/Linux/Windows browser QA not done** — only verified in the Claude Preview Chromium-like headless target.

### Screenshots Tobias should capture next (Safari/Chrome, full resolution)

1. **Orbit hub** — clean, no UI
2. **Crimson entry** — capture during the 2.9 s ozone overlay window (the rings + title + sequence lines)
3. **Crimson terrain mid-room** — UI hidden, with the orbs + ziggurats + spires + crack network visible
4. **Azure mid-room** — gate rings, cloud banner, blackwater
5. **Glass mid-room** — prism towers + violet mirror floor + shimmer bands
6. **Emerald mid-room** — jade crack network + decay forest silhouettes
7. **Midnight mid-room** — trunks + stalker silhouettes with eye pairs
8. **Return to hub** — should see fog crossfade back

---

# Codex follow-up directions

Pick the highest-impact gap. **Suggested order**:

1. **Per-world camera modes** (orbit, side-depth, surface, traveler POV). Crimson already has a lowered shore camera; extend the same approach by adding `cameraPosition` / `lookTarget` overrides for each world's room constructor and a key binding (e.g. `1-4`) on `main.js` that swaps a small set of presets via `THREE.Vector3.lerp` toward the new target.
2. **In-world video architecture for Crimson "how it's going"**. The metadata is already in `WorldData.js` (Crimson `states.after`). Currently the lyric/state line is text-only. Treat this like a portable Three.js plane in the room scene (not a modal): create a `VideoTexture` on a tall narrow board placed slightly off-axis behind the portal core, play the source from `tracks/` or a side-loaded mp4, fade it in on a state toggle.
3. **Real lyric timestamps** — `makeLyrics()` in `WorldData.js` still uses placeholder times. Per-world line-up needs to come from Tobias for each track.
4. **Tighten crack texture** — see "Known issues" above. Either tune `createCrackTexture` or generate per-world variants (Emerald already uses a different palette, Azure could use a blue-gold variant).
5. **More flora variety per world** — Crimson is the template. Azure should get kelp/reed beds in the shallows, Glass should get prism stalks/mirror-petal growths, Emerald should get jade thorn bulbs/fungus towers. The `worldFx.reedSwayers` channel is already wired so swaying is one-line per element.
6. **Don't undo the visual upgrade**. Keep the ozone overlay, fog lerp, sky dome, water mirrors, and crack network in place — those are load-bearing for the new look. If you refactor `StaticRoomTemplate`, preserve the `worldFx.*` arrays since the `update()` loop reads them.

**Do not** mass-rename, mass-refactor, or "clean up" `StaticRoomTemplate.js` this pass. It grew large because the visuals are now real. Surgical edits only.

---

# Grok terminal follow-up directions

Pure visual polish — fast, scoped, no architecture changes. Each task is one or two files.

1. **Animate the crack network**: in `StaticRoomTemplate.js` `update()`, scroll `worldFx.crackMaterial.map.offset` slowly (`0.01 * dt`) so the cracks subtly breathe like lava under glass.
2. **Bloom calibration per world**: in `PlanetScene.js` the bloom strength is global. Try `this.bloomPass.strength = 0.18 + level * 0.18 + bass * 0.10 + (selectedWorld?.id === 'crimson-void' ? 0.08 : 0)` so Crimson runs slightly hotter than the others.
3. **Audio-reactive reed sway amplitude**: already partially wired via `level` multiplier in the reed sway code, but the bass channel would feel more natural — swap `level` for `bass` in `update()` reed loop.
4. **Sky dome aurora intensity**: in `scene-materials.js → createSkyDomeMaterial`, the aurora term is `* 0.18`. Try `* 0.28` for Crimson and `* 0.12` for Midnight by passing a `auroraStrength` uniform per world.
5. **Ziggurat altar light pulse**: the altar rims on Crimson ziggurats are in the `worldFx.pulseMats` array, all with similar phase. Pull them into a dedicated `ziggurat.altars` list and pulse them in sequence (offset by 0.6 s each) so they read as a three-altar ritual cycle.
6. **Camera micro-dolly in rooms**: copy the hub-camera drift pattern from `PlanetScene.update()` (compound sine on x/y) and apply at half amplitude inside rooms. Use `hubWeight` inverse → `roomWeight = smooth(modeBlend)`.
7. **Tighten the orb field**: the orbs in Crimson are all `additive blending` with `opacity` pulse. Add slight HSL shift on a 12 s cycle so they don't all read as the same color.
8. **Mobile reflow** — check that the new `#ozone-entry` overlay sits correctly on iPhone-narrow viewports. The text is `clamp()` already; the rings are `vmin`-based. Should be OK but worth eyeballing in DevTools at 390 × 844.

**Constraints for Grok:**
- One-file edits preferred. Don't reach into `WorldData.js` unless you're adding a new field used by exactly one of the above.
- Re-run preview directly from the repo with `python3 .claude/serve.py` if you need a fresh local check.
- Don't touch the `worldFx.*` array shapes — `update()` iterates them in a hot loop.
- Don't introduce new Three.js dependencies. Stay on `0.160.0` from the importmap.

---

## TL;DR for whoever picks this up

Crimson is the new visual baseline. The atlas now has a sky, an entry experience, and a terrain world that proves the Void Planet system can hold a real Static Season planet. Build on it.

---

## Round 2 — Reference-quality push (2026-06-01, same session)

After the first pass, Tobias shared a reference image of 8 prerendered concept-art planet panels and asked to push the look closer. Round 2 changes (no further checkpoint — round 1 backup at `.checkpoints/2026-06-01-crimson-terrain-pass/` is still the rollback point):

### Audio
- `WorldData.js`: Midnight `playbackRate` 0.74 → **0.66** (slower drag for the predator vibe), False Azure 1.02 → **1.04** (more uncanny-perfect), Fractured gets a new `playbackRateWarble: { amount: 0.06, source: 'bass' }` config
- `AudioManager.js`: new `tickWarble(levels)` reads the active world's optional warble config and modulates the primary audio element's `playbackRate` ±amount around its base, gated by the chosen frequency channel
- `main.js`: render loop now passes levels to both `scene.setLevels()` and `audio.tickWarble()`

### Visual quality push
- `scene-materials.js → createSkyDomeMaterial`: doubled the ozone-ring intensity, added a sharp inner ring + hot-white core spike, added a secondary upper-aurora wisp, added subtle horizon scanline banding, steepened the sky→horizon gradient curve. Result: the ozone shell now reads as a luminous planetary atmosphere band instead of a dim wash.
- `scene-materials.js → paintVolcanic`: 12 → **22** crack nodes, each connects to nearest 3 instead of 2, added a 4th brighter lava-core stroke layer, added 40 sub-crack branches off the main network, lava pools 5-stop gradient (hot center → red glow → dark edge), 28 → **56** hotspot glows. Surface now reads as a continent-spanning fissure web like the reference Crimson.
- `scene-materials.js → paintDeadRock`: full rewrite. No longer a dead grey rock — now a **violet lightning-storm** painter (matches the reference's purple electric Dark Static): 14 violet wire-vein arcs with paired dark-spine + glow + bright-core + hot-white strokes, branching sparks per arc, 10 pulse-burst nodes, violet-tinted CRT scanlines and grain.
- `scene-materials.js → paintEmerald`: added a paired 16-node green vein network (mirroring volcanic painter), aurora pool nodes at each junction, 30 toxic aurora hotspots. Dramatic jade vein web now visible instead of soft glow blobs.
- `scene-materials.js → paintCrystal`: 9 → **18** bright cluster nodes, added 24 sharp prism-spike highlights, 14 → 22 denser fracture veins, brighter cluster cores.
- `scene-materials.js → createHorizonSilhouetteTexture(world, w, h)`: **new export**. Paints a wide 2048×512 sky-gradient strip with per-world skyline silhouette baked in. Dispatches on `world.id`:
  - crimson → jagged ziggurat skyline + spires + altar pinpricks + hot horizon glow
  - azure-gate → submerged city skyline with lit windows + central gate arch + gold shoreline band
  - glass-void → tall sharp prism towers with violet glow stripes + bright tips
  - dark-static → lightning ridge silhouette + violet electric arcs + pulse-burst craters
  - emerald-void → rolling jade hills + dead-tree gnarly silhouettes + horizon aurora
  - fractured-void → floating broken shelves at varied heights with amber rims + ruin pillars
  - midnight-layer → dense moonless woods with canopy ellipses + far hills + distant eye pairs
  - false-azure → floating skyglass platforms + gold-thread vines + distant towers + cloud band
- `StaticRoomTemplate.js`: every room now renders a **horizon backdrop mesh** at z=-10.95 just inside the back wall (wide 26×6.5 plane textured with `createHorizonSilhouetteTexture(world)`) plus a faint mirrored reflection of the same strip onto the floor at y=-1.55. The room shell no longer reads as a flat back wall — every world now opens onto a distant terrain skyline. **This is the single biggest visual lift** toward the reference look.
- `StaticRoomTemplate.js`: room key/hall/floor lights cranked (key 10→14, hall 6→8, floor 2.5→3.4), added a new `horizonLight` at z=-10.4 driven by `skyAccent` to ensure the new silhouette backdrop catches light. Lighting flicker bumped to match.
- `StaticRoomTemplate.js` density bumps: Glass prism towers 5 → **11** (each with a bright emissive tip bead), Dark Static wire-roots 14 → **26**, pulse craters 4 → **7**, glitch scars 8 → **16**, Midnight trunks 28 → **46**, stalker silhouettes 3 → **5**, scattered eye dots 18 → **30**.

### Result
All 8 rooms verified in preview. Crimson now reads as a terrain world with a ziggurat city silhouette behind it. Azure reads as a submerged city threshold with a literal gate-arch silhouette and gold shoreline. Glass reads as a violet crystal forest. Dark Static reads as a violet electric storm world (NOT a grey dead rock — this is the biggest identity fix). Emerald is a saturated green decay-forest basin. Midnight is a dense moonless woods with eye-pair silhouettes. All ozone shells are now punchy and visible with a defined horizon ring.

### Round 2 known issues
- The horizon backdrop is a flat plane. A subtle inward curve (or thin cylindrical section) would feel more planetary but adds geometry cost — fine to leave flat for now.
- The horizon silhouette doesn't react to audio (it's a baked texture). Could be made reactive by sampling level into a CSS-like emissive overlay later, but the static silhouette + the sky-dome pulse already cover the dynamic range.
- Ceiling area in the room still reads as the dark `BackSide` shell above the sky band — not a problem for landscape framing but vertical phones might see it. Not addressed this round.

---

# GROK TERMINAL HANDOFF — FINAL

**Repo:** `/Users/tstylin22/Downloads/void-planet`
**Preview:** `python3 .claude/serve.py` on `:8012` from the repo root, or use `Open Void Atlas.command`.
**Stack:** vanilla HTML + CSS + ES modules, Three.js 0.160.0 from unpkg importmap. No build step, no npm.
**Pre-pass backup:** `.checkpoints/2026-06-01-crimson-terrain-pass/` (8 files). If you break something, this is the rollback point.

Two passes already shipped this session — see "What I changed this pass" and "Round 2" sections above for the full visual vocabulary. **Do not undo:** the per-world fog lerp, ozone sky dome shader, horizon silhouette backdrop, crack-network overlay on Crimson/Emerald, the `worldFx.*` array shapes in `StaticRoomTemplate.js`, the `tickWarble` audio path, or the `playbackRate` variation across worlds (Midnight 0.66 is intentional).

## Tasks — ranked by impact, all one or two files each

### 1. Animate the horizon backdrop with subtle parallax — **highest leverage**
The horizon silhouette is currently a static baked texture. Give it micro-motion so it feels alive.
- In `StaticRoomTemplate.js` constructor where `horizonMesh` is created, store the texture: `this.worldFx.horizonTex = horizonTex`.
- In `update(time, level)`, scroll: `if (this.worldFx.horizonTex) { this.worldFx.horizonTex.offset.x = Math.sin(time * 0.03) * 0.008; }` plus enable `horizonTex.wrapS = THREE.RepeatWrapping;` at creation. Subtle — should read as breathing, not panning.

### 2. Animate the crack network on Crimson + Emerald
- In `StaticRoomTemplate.js` `update()`, after the `crackMaterial` opacity block, scroll its map UV slowly: `if (this.worldFx.crackMaterial?.map) { const m = this.worldFx.crackMaterial.map; m.wrapS = m.wrapT = THREE.RepeatWrapping; m.offset.x = time * 0.006; m.offset.y = Math.sin(time * 0.2) * 0.003; m.needsUpdate = false; }`. Reads as lava breathing under glass.

### 3. Per-world bloom strength tweak
Crimson should run hotter; Midnight cooler. In `PlanetScene.js update()` replace:
```js
this.bloomPass.strength = 0.18 + level * 0.18 + bass * 0.10;
```
with:
```js
let bloomBoost = 0;
if (this.selectedWorld) {
  bloomBoost = { 'crimson-void': 0.08, 'dark-static': 0.06, 'false-azure': 0.04, 'midnight-layer': -0.05 }[this.selectedWorld.id] || 0;
}
this.bloomPass.strength = 0.18 + level * 0.18 + bass * 0.10 + bloomBoost;
```

### 4. Bass-reactive reed sway
In `StaticRoomTemplate.js update()` reed loop, swap `level` for `bass`:
```js
r.mesh.rotation.z = r.baseTilt + Math.sin(time * r.speed + r.phase) * r.amp * (1 + bass * 1.2);
```
Need to thread `bass` into `update()` — change signature to `update(time, level, bass)` and pass `bass` from `PlanetScene.js` (`currentRoom.update(time, level, bass)`).

### 5. Ziggurat altar pulse cycle
The 3 Crimson ziggurat altar rims currently pulse with random phases — pull them into a dedicated array and offset by 0.6s each:
- In `buildCrimsonEnvironment`, after pushing each `altar` pulse, also push: `this.worldFx.crimsonAltars = this.worldFx.crimsonAltars || []; this.worldFx.crimsonAltars.push({ mat: altar.material, base: 0.4 });` and index for the offset.
- In `update()`, drive them in sequence: `for (let i = 0; i < (this.worldFx.crimsonAltars?.length || 0); i++) { const a = this.worldFx.crimsonAltars[i]; a.mat.opacity = a.base + Math.sin(time * 1.4 - i * 1.0) * 0.25 + level * 0.15; }`. Reads as a three-altar ritual cycle.

### 6. Orb field HSL shift on Crimson
The 22 orbs all glow the same red. Cycle a slow hue shift across the field.
- In `StaticRoomTemplate.js update()` orb loop, add: `const hueShift = (Math.sin(time * 0.08 + i * 0.4) * 0.04); o.mesh.material.color.setHSL(0.97 + hueShift, 0.78, 0.45);` (after the opacity line). Mix of crimson and slightly more orange/magenta orbs.

### 7. Room camera micro-dolly
Copy the hub-camera drift pattern. In `PlanetScene.update()` after the existing hub-weight drift block, add a room-weight version:
```js
const roomWeight = smooth(this.modeBlend);
this.camera.position.x += (Math.sin(time * 0.07) * 0.08 + Math.sin(time * 0.18) * 0.04) * roomWeight;
this.camera.position.y += (Math.cos(time * 0.06) * 0.05) * roomWeight;
```

### 8. Sky dome aurora — per-world intensity uniform
Currently `createSkyDomeMaterial(skyColor, horizonColor)` bakes the aurora multiplier. Make it tunable.
- Add a third param: `createSkyDomeMaterial(skyColor, horizonColor, auroraStrength = 1.0)`.
- Add the uniform: `auroraStrength: { value: auroraStrength }` and in the fragment shader multiply both aurora terms by `auroraStrength`.
- Pass per-world strength from `StaticRoomTemplate.js`: `createSkyDomeMaterial(world.skyAccent, world.horizonAccent, world.auroraStrength ?? 1.0)`.
- Add `auroraStrength: 1.4` to Crimson, `0.7` to Midnight, `1.6` to Emerald in `WorldData.js`.

### 9. Mobile reflow on the ozone overlay
The `#ozone-entry` overlay uses `vmin` for ring sizes which should hold up on phones but eyeball at 390×844 in DevTools. If the rings collide with the sequence text on narrow viewports, drop the ring size to `30vmin` via a `@media (max-width: 480px)` block in `style.css`.

### 10. Tighten cracks toward true crimson
The crimson crack overlay reads slightly cyan-white under additive bloom because of the `lighter` composite in `createCrackTexture`. In `scene-materials.js`, replace `ctx.globalCompositeOperation = 'lighter';` with `ctx.globalCompositeOperation = 'source-over';` for the medium-glow stroke (keep `lighter` for the wide glow). Crisper, redder fissures.

## Constraints

- **One-file or two-file edits preferred.** Don't refactor `StaticRoomTemplate.js` for size — it grew because the visuals are real.
- **Preview directly from the repo:** `python3 .claude/serve.py` on `8012`.
- **Don't touch `worldFx.*` array shapes** — `update()` iterates them hot.
- **Don't introduce new Three.js dependencies.** Stay on `0.160.0` from the importmap.
- **Don't normalize playback rates** — the variation is load-bearing aesthetic.
- **Don't break the per-world fog lerp.** Verify `enterWorld` / `exitWorld` still set `targetFogColor` / `targetFogDensity` correctly after any change.
- **Verify in preview before claiming done.** Headless preview pauses the rAF loop because `document.hidden = true`. Workaround documented in `project_void_planets.md` memory and in the preview workflow notes above (expose `window.__scene`, force `modeBlend = 1`, call `update()` in a loop).

## TL;DR for Grok

10 surgical visual polish tasks, ranked. Pick top-down. Most have explicit code snippets — just paste and verify. Goal: tighten what's already there, don't rebuild. Crimson + the horizon-backdrop system is the proven baseline; everything else should orbit that vocabulary.
