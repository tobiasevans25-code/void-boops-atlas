# Analog Terminal Boot Sequence — Integration Notes

Implemented directly from the provided blueprint in the `void-boops-atlas` sandbox.

## Files
- `terminal-boot.css` — Full CRT aesthetic (amber phosphor, heavy scanlines, chromatic aberration, flicker, null-stutter).
- `terminal-boot.js` — Complete phased execution:
  - Phase 1: BIOS scroll + LLC_IDENTITY ASCII block (STATIIC signal symbol).
  - Phase 2: Real-time typing dialogue between [CREATION_DIR] and [NULL_VOID].
  - Phase 3: Exact Statiic Wipe (smear via class + white horizontal power-loss line + brutal synthesized crash).
  - Phase 4: 1.5s dead silence/black, then `element.remove()` (single frame deletion), hardware surge thump, reveal of the 3D canvas + existing Atlas "begin" flow.
- `index.html` updated to load `terminal-boot.css` and `terminal-boot.js` early.
- Audio is synthesized via Web Audio (CRT hum, mechanical clunks, keystrokes with stutter on NULL_VOID lines, the exact "power cord ripped from amplifier" wipe crash, deep hardware thump on reveal). No external assets required.

## Psychological Horror Purpose
This sequence is the **entry ritual** that establishes the containment/observer/gaslight frame before the player ever sees the 3D.

The terminal is the lying "Observation System" (echoing the existing `gaslight.js` / Containment Monitor).

It argues about the Boops' existence, then violently aborts ("Statiic Wipe"), and forces the reveal of the "cute" Boop colony already happily living inside the beautiful but sealed Void/Glass enclosure.

The contrast is deliberate psychological horror:
- The terminal feels old, analog, bureaucratic, and wrong.
- The 3D snaps in looking pristine and charming (the "BOOP_COLONY_SIM_001" the terminal warned about).
- Later (via CorruptedBoop3D + room degradation) the enclosure will visibly rot as the hidden states advance.

## How to Trigger / Test
- Open the sandbox via the new launcher (`Open Void Boops Atlas.command` on port 8013).
- The terminal runs automatically on load.
- After the wipe the normal Atlas loading overlay / "Click To Begin Signal" will appear (or be auto-advanced). The 3D canvas is underneath the entire time.
- Console: `window.__rebootAnalogTerminal()` to replay.
- `window.startStatiicBoot()` also available.

## Future Ties (Horror Roadmap)
- Make the post-wipe "cute" Boops immediately show a small test population using the world-traits (e.g. inside a Crimson room or as orbiting "specimens").  ← DONE (atlas-boops-layer now spawns on room entry, seeded by terminal bias).
- Drive the gaslight/containment text that appears later in the 3D from the same [NULL_VOID] voice.
- Use the terminal's "BYPASSING SAFETY CHECKS" and "OBSERVER PRESENCE" lines as the framing for the player's god-tools and the hidden-state horror.
- When rooms corrupt, the terminal can be "re-accessed" as a diegetic object inside the room (a physical monitor that now lies even harder).

**Current connection (this pass):** The terminal now sets `window.__initialHorrorBias`. The Boops layer picks it up on first creation so the "reveal" after the Statiic Wipe already shows specimens that are psychologically off (elevated hiddenStateAge + forced bad states). While you stay in the room, horror slowly ramps (time + audio bass), driving model distortion (jitter, freezes, twitches, world-specific spikes/facets/glitch blocks) and room degradation (cracks wrong-scroll + intensify, water desaturates, dust "watches").

Console helpers (after boot + descend):
  window.__forceHorrorRamp(0.8)
  window.__listBoopsLayers()

This is the perfect psychological on-ramp for the merged Void Boops Atlas experience.
