/**
 * CorruptedBoop3D — psychological horror layer on top of the cute boops3d models.
 *
 * Goal: The base "cute" Boop (blob → chibi human) is the healthy state.
 * As hiddenStateAge and bad hidden states increase, the geometry and animation
 * become viscerally wrong in a slow, uncanny way.
 *
 * This does NOT replace boops3d.js. It wraps / extends the instanced meshes
 * with additional passes and shader uniforms driven by the sim's hidden state data.
 *
 * Horror techniques (model-wise):
 * - Vertex displacement noise that scales with hiddenStateAge (jitter, stretch, "melting").
 * - "Echo" / mimic secondary instance that lags or mirrors movement.
 * - Glass refraction shell + inner frozen figure for GLASS_LINKED.
 * - Extreme animation slowdown + pose freeze for high denial / stillness horror.
 * - Rewind tear artifacts (mesh plays short reversed segments).
 * - World-specific corruption details (spikes on Crimson, facets on Glass, glitch blocks on Static).
 *
 * All changes are additive in this sandbox. The original cute look remains for healthy Boops.
 */

import * as THREE from 'three';

// We will later import the normal boops3d factories and wrap them.
// For now this is the interface + a basic corruption modifier.

export const HORROR_STATES = {
  NORMAL: 0,
  WITNESS: 1,
  CARRIER: 2,
  DISTORTED: 3,
  MIMIC_READY: 4,
  DENIED: 5,
  GLASS_LINKED: 6,
};

export class CorruptedBoop3D {
  constructor({ baseBoops3D, scene, worldId = 'default' }) {
    this.base = baseBoops3D; // the normal instanced renderer from boops-core/world3d/boops3d.js
    this.scene = scene;
    this.worldId = worldId;

    this.corruptionUniforms = new Map(); // per-Boob id or per-instanced mesh group

    // Future: extra instanced meshes for echo, glass shell, etc.
    this.echoMesh = null;
    this.glassShellMesh = null;
  }

  // Called every frame with the live Boop data from the Sim
  // b = { id, hiddenState, hiddenStateAge, state, ... }
  applyCorruption(b, instanceIndex, mesh) {
    if (!b || !b.hiddenState || b.hiddenState === 'NORMAL') {
      // healthy — no or minimal corruption
      this._resetInstance(mesh, instanceIndex);
      return;
    }

    const age = b.hiddenStateAge || 0;
    const stateLevel = this._getStateLevel(b.hiddenState);

    // Base corruption intensity (0 healthy → 1 full breach)
    const intensity = Math.min(1, (age / 120) * stateLevel); // ~2 minutes to full at max speed

    // 1. Vertex jitter / displacement (melting, wrong proportions)
    if (mesh.geometry && mesh.geometry.attributes.position) {
      // In real integration we would use a custom shader or modify the position attribute
      // on a per-Boob basis via an additional "corruption" attribute or morph target.
      // For stub: we log the intent so we can wire the real displacement later.
      if (intensity > 0.15 && Math.random() < 0.02) {
        // placeholder for actual vertex work
      }
    }

    // 2. Animation slowdown / freeze (the "too still" uncanny effect)
    const animSpeed = Math.max(0.05, 1 - intensity * 0.95); // can go almost completely still
    // Apply to the bob / walk / face animation in the base renderer

    // 3. Mimic / echo behavior for MIMIC_READY+
    if (stateLevel >= 4) {
      // In real code: enable a second instanced draw with slight offset + delayed animation
    }

    // 4. Glass shell + inner frozen self for GLASS_LINKED
    if (b.hiddenState === 'GLASS_LINKED' || stateLevel >= 6) {
      // Enable refractive shell material + a motionless inner copy
    }

    // 5. World-specific flavor (example)
    if (this.worldId.includes('crimson') && intensity > 0.4) {
      // grow small spiky protrusions or altar ridges on the body
    }
    if (this.worldId.includes('glass') && intensity > 0.3) {
      // increase faceting / perfect mirror segments
    }
  }

  _getStateLevel(state) {
    return HORROR_STATES[state] || 0;
  }

  _resetInstance(mesh, idx) {
    // restore normal animation speed, clear displacement, hide echo/glass layers
  }

  update(dt, audioLevels, boopsData /* array of live Boop objects from Sim */) {
    // Drive global horror parameters (e.g. overall room "denial" level from gaslight)
    // Then for each Boop call applyCorruption(...)
  }

  // Called when we need to add/remove Boops from the horror overlay layers
  syncPopulation(boops) {
    // maintain extra instanced buffers for echo, glass, etc.
  }
}

// Helper to be used when we have the real boops3d meshes
export function createCorruptionMaterial(baseMaterial, intensity = 0) {
  // Returns a material (or onBeforeCompile modifier) that adds glitch, refraction, etc.
  return baseMaterial;
}
