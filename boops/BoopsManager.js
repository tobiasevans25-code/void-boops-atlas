/**
 * Void Boops Atlas — BoopsManager
 *
 * This is the bridge layer between the GROK_VOID_ATLAS systems and the
 * Boops simulation core (located in ../boops-core/).
 *
 * Responsibilities (to be expanded):
 * - Own a WB.Sim instance (or multiple, one per world)
 * - Feed Atlas audio bands (bass/mid/high/level) into the sim for reactivity
 * - Manage per-world Boop populations with world-specific tuning
 * - Provide 3D layers that live inside StaticRoomTemplate groups
 * - Expose hooks for player interaction (click a Boop in a room → Talk, god actions)
 *
 * This file is new work in the sandbox only.
 */

import { WORLD_BOOP_TRAITS } from './world-traits.js'; // will define per-world personality/culture

// We will later import/adapt from boops-core
// For now this is a stub so we can start wiring without breaking the Atlas.

export class BoopsManager {
  constructor({ audioManager, planetScene }) {
    this.audioManager = audioManager;
    this.planetScene = planetScene;

    this.sims = new Map();           // worldId -> Sim
    this.roomLayers = new Map();     // worldId -> BoopsRoomLayer (3D)
    this.populations = new Map();    // worldId -> number of active Boops

    // Placeholder for when we bring in the real sim
    this._simReady = false;

    console.log('[BoopsManager] Initialized (stub). Real sim wiring coming next.');
  }

  // Called from PlanetScene or main when audio levels update
  setAudioLevels(levels) {
    // TODO: pass to active sim(s) so bass drives flee/energy, high drives stargaze/mood, etc.
    this.levels = levels;
  }

  // Called when player enters a world/room
  onEnterWorld(worldId) {
    if (!this.sims.has(worldId)) {
      this._createSimForWorld(worldId);
    }
    // TODO: show/enable the 3D Boop layer for this room
  }

  onExitWorld(worldId) {
    // pause or reduce activity for that world's sim to save perf
  }

  update(dt, time) {
    // Main tick — will drive the fixed-timestep Boops sim + sync 3D
    if (!this._simReady) return;

    // Example future call:
    // for (const [worldId, sim] of this.sims) {
    //   sim.step(dt);
    //   this.roomLayers.get(worldId)?.syncFromSim(sim);
    // }
  }

  _createSimForWorld(worldId) {
    const traits = WORLD_BOOP_TRAITS[worldId] || WORLD_BOOP_TRAITS.default;

    // TODO: actually instantiate from boops-core/js/sim.js
    // For now just record intent
    this.sims.set(worldId, { worldId, traits, fake: true });
    this.populations.set(worldId, traits.startPopulation || 12);

    console.log(`[BoopsManager] Prepared population for ${worldId}`, traits);
  }

  // Future: player god actions
  blessWorld(worldId, strength = 1) {}
  abductFromWorld(worldId) {}
  triggerEvent(worldId, eventName) {}

  getDebugInfo() {
    return {
      sims: Array.from(this.sims.keys()),
      populations: Object.fromEntries(this.populations),
      ready: this._simReady,
    };
  }
}
