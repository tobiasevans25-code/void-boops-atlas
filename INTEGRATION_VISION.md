# Void Boops Atlas — Integration Vision (Going All Out)

This sandbox exists to **widen the creative gap** between the two parent systems.

## Core Idea
Boops are no longer just creatures in a floating island.
They become **living inhabitants of the different Void worlds**.

Each planetary "void" (Crimson, Emerald, Glass, Gold, Dark Static, Azure, etc.) imprints on its Boop population, creating distinct cultures, aesthetics, behaviors, and corruption paths.

The player (as the distant watcher/god) descends into these rooms and interacts with the Boops who are actively shaping — and being shaped by — the signal.

## Key Evolved Concepts (the "gap")

### 1. World-Specific Boop Populations & Morphs
- **Crimson Boops**: Hotter colors, more aggressive wander patterns, higher chance of "witness/carrier" hidden states. They build small ziggurat shrines when they gather.
- **Emerald Boops**: Slower, growth-oriented. They plant "signal flowers" that affect room visuals over time. Higher skill in "farming" equivalent jobs.
- **Glass Boops**: Highly reflective, more "still" behaviors, stargaze-like states become mirror-gazing. Memories can "fracture" and duplicate.
- **Dark Static / Glitch Boops**: Corrupted aesthetics, mimic tendencies (leveraging the existing MIMIC_READY hidden state), random "rewind" flickers.
- **Gold / Locked Boops**: Rare, high-status, strong god-touched bias. Their presence can "seal" or "bless" parts of a room.

These aren't just palette swaps — the sim parameters (persona weights, hidden state progression speed, job preferences, memory decay) become per-world.

### 2. Audio-Reactive Living Ecosystem
The existing AudioManager bands (bass/mid/high) from the Atlas drive:
- Boop energy, mood shifts, and state transitions in real time.
- "Signal events" (mass stargazing during high shimmer, flee during bass spikes, collective gathering during sustained mid).
- Visual feedback: Boop bob/walk animation intensity, friend-glow strength, and even small environmental changes (more flowers during calm sections).

### 3. Cross-World "Signal Economy" & Memory
- Boops can carry resources or "echoes" (memories) when the player moves between worlds via the hub.
- A Crimson miner Boop that returns with ore might "infect" an Emerald room with red crystal growth if not managed.
- Player god-tools (rain, meteors, abduct, bless) now affect entire room environments, not just a flat 2D map. A meteor in a Glass room could shatter mirrors and create a wave of "DISTORTED" Boops.

### 4. The Horror / Gaslight Layer Becomes Central Lore
The existing hidden states (WITNESS → CARRIER → DISTORTED → MIMIC_READY → GLASS_LINKED) map beautifully onto the Void signal theme.
- The Containment Monitor (gaslight.js) can evolve into a "Signal Integrity" panel visible in the Atlas UI.
- Rooms can slowly "corrupt" visually as more Boops enter bad hidden states.
- Player choices (talking to certain Boops, performing abductions, or ignoring the watcher) accelerate or slow the horror progression per world.

### 5. Player as Evolving God-Watcher
- Talking to Boops reuses and expands the existing dialogue/memory system, but now the Boops remember which "world" events happened ("I saw the gate open in the Azure room...").
- The god-touched Boop in each room can become a "local signal anchor".
- Long-term play: Boops evolve from blobs all the way to chibi-human forms that build tiny versions of the room's architecture (ziggurats, crystal spires, glitch towers).

## Technical Integration Targets (in this sandbox only)
- `boops-core/` stays as the clean source of truth for the simulation.
- New `boops/` folder will contain the Atlas-specific adapters:
  - `BoopsManager.js` — owns the Sim, spawns per-world populations, wires audio bands.
  - `BoopsRoomLayer.js` — per-room 3D population using (adapted) boops3d.js instancing inside the room's THREE.Group.
  - Hooks into `StaticRoomTemplate` (update loop, buildWorldEnvironment) and `PlanetScene` (enter/exit world, audio level passing).
- The old fixed-timestep sim runs alongside the Atlas's rAF loop (accumulator pattern already exists in both systems).
- Reuse as much as possible: dialogue.js for Talk, events.js for god powers, gaslight for the integrity system.

## "Widen the Gap" Success Criteria
The final thing should feel like neither pure Boops nor pure Void Atlas, but a third thing:
- A living, audio-reactive, multi-world civilization of signal-touched creatures.
- The player is both distant sky-god and intimate room-visitor.
- Horror and beauty are inseparable (a beautiful emerald room slowly filling with too-still glass-linked Boops).

This sandbox is where we go all out on that third thing.

---
Status: Vision document. Implementation will be incremental and checkpointed.
Next: Create the first BoopsManager + get a small test population rendering inside one room.
