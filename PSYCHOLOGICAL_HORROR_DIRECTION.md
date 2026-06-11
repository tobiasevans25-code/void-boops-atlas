# Psychological Horror Direction — Visuals & Models (Priority)

The current experiences (both the beautiful cinematic Void Atlas rooms and the cute pastel Boops) are too *pretty*. They read as atmospheric, mysterious, or even comforting. The user wants **psychological horror** at the model and visual level — the kind that makes you feel wrong when looking at it for too long.

## Core Principle
Horror comes from **the cute thing becoming wrong**, and the "beautiful" room slowly revealing that it was always a cage / a memory / a lie.

The existing Boops hidden state machine (NORMAL → WITNESS → CARRIER → DISTORTED → MIMIC_READY → DENIED → GLASS_LINKED) + gaslight lying monitor is the perfect substrate. We amplify it visually and in 3D geometry.

## Model-Level Horror (Boops 3D)
Current boops3d.js is explicitly "cute stylised" (soft blobs → chibi humans, clearcoat, sheen, subsurface, big readable eyes, pastel hues, faces that turn to camera).

We corrupt this foundation instead of replacing it:

### Per Hidden State Visual Escalation (on the same base meshes)
- **WITNESS / early CARRIER**: Subtle vertex jitter on limbs. Eyes slightly too wide or misaligned. Color desaturates a little. Animation has micro-pauses.
- **DISTORTED**: Noticeable geometry stretch / squash on body. Extra "echo" vertices that lag behind (like a bad motion trail). One eye starts drifting. The "cute" face occasionally glitches to a flat plane for a frame.
- **MIMIC_READY**: The model has a second, slightly offset "mimic" copy that is visible only on certain frames or when audio bass spikes. The main Boop becomes too still between movements (uncanny valley freeze). When it "mimics" it copies the player's recent camera movement or another Boop's pose exactly.
- **DENIED**: The monitor lies in the world itself — a calm pastel Boop can suddenly have its mesh "redacted" (parts turn flat gray or get a "record missing" overlay texture). Gaslight text can leak into the 3D as floating faded UI fragments that the Boop doesn't react to.
- **GLASS_LINKED**: The strongest. A refractive glass shell over the body (or replacing skin). Inside the glass you can see a perfect, motionless "true" version of the Boop staring back. The outer shell moves, but the inner one doesn't. Reflections show the wrong thing (the watcher instead of the room, or previous frames). When they move, the glass cracks audibly in the audio but the visual crack heals too perfectly.

### Additional Model Horror Techniques
- **Stillness as terror**: In high hiddenStateAge or high gaslight denial, animation playback rate drops toward 0 while the body keeps a "trying to look normal" pose. The contrast with healthy bouncy Boops in the same room is the horror.
- **Rewind artifacts**: When rewindRedact is active, the mesh plays a short reversed animation (limbs snapping backward, eyes rolling the wrong way). Mesh can have temporary "tear" geometry.
- **World imprint on corruption**: A corrupted Crimson Boop grows small ziggurat ridges or altar-like protrusions. A Glass one becomes faceted like the room's crystals. A Static one has rectangular glitch "blocks" extruding from the body.
- **LOD horror**: At distance they look almost normal (cute dot). Up close the wrongness is obvious. The "more you look, the worse it gets" is deliberate.

We keep the original cute meshes as the "before" state and layer corruption on top (vertex displacement, second instanced "echo" mesh, separate glass material pass, custom shader for refraction + inner frozen figure).

## Room-Level Visual Degradation
The Atlas rooms are currently gorgeous (detailed ziggurats, perfect mirror basins, intentional cracks as aesthetic, rich lighting).

Horror version:
- % of Boops in bad hidden states (or average hiddenStateAge in the room) directly drives material and mesh parameters.
  - More cracks appear and animate wrong (they "heal" in the gaslight lie, or spread from Boop positions).
  - Horizon silhouettes (already in scene-materials) start including "too many" or "wrongly proportioned" figures that match the Boop population.
  - Mirror surfaces in Glass rooms start showing delayed or wrong Boops (mimics standing where no Boop is).
  - Dust / motes become humanoid silhouettes that are perfectly still until you look away.
  - Lighting becomes "too even" or has impossible shadow directions when denial stage is high.
  - Architecture develops "impossible" details (an extra door that wasn't there, a spire that is slightly the wrong height every time you glance).

The gaslight/containment monitor can become a physical object in the room (a glowing panel on the wall or floating in the center) that the Boops occasionally glance at. The text on it is the lying version; the visual state of the room tells the truth.

## Psychological (not just gross) Focus
- Uncanny valley over body horror.
- The lie is more disturbing than the truth (a room that looks pristine while the models are clearly wrong, or a monitor calmly saying "everything is perfect" while a mimic Boop is frozen mid-movement staring at you).
- The player is implicated: every time you use god tools or talk to Boops, you may accelerate the states. The monitor will blame "user error".
- Memory and signal: corrupted Boops carry "wrong memories" that leak into the room description or the lyrics sidebar.

## Implementation Order (in this sandbox)
1. Extend boops3d with a corruption layer (vertex noise controlled by hiddenStateAge + state).
2. Add a second "mimic/glass" instanced pass for advanced states.
3. Hook room corruption into StaticRoomTemplate (pass population horror % into the worldFx and material offsets).
4. Make the gaslight output also drive 3D elements (a physical monitor mesh whose screen shows the lying text, cracks that respond to the denial stage).
5. Per-world flavor on the corruption (defined in world-traits + horror traits).

This is the missing piece the user is feeling. The "cute colony" + "beautiful void rooms" is the setup. The horror is in watching them both become wrong together, while something calm keeps insisting they are fine.

Keep the contrast. The more beautiful the base room and the more appealing the healthy Boops look, the more the corrupted versions land as psychological horror.
