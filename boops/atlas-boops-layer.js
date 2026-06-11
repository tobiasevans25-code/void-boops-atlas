/**
 * AtlasBoopsLayer
 * 
 * Non-breaking integration layer for spawning and managing Boops inside Atlas rooms.
 * Uses the horror corruption system.
 * 
 * All code here is additive in the sandbox only.
 * It attaches to an existing room.group without modifying core build methods.
 * 
 * Boops are represented as simple Three groups (body + eyes) for now.
 * Later this can be replaced with real instanced boops3d from boops-core.
 * 
 * Horror focus: different hidden states cause visible model degradation.
 */

import * as THREE from 'three';
import { CorruptedBoop3D, HORROR_STATES } from './horror/CorruptedBoop3D.js';
import { getTraitsForWorld } from './world-traits.js';
import { loadBoopsCore, createRoomWorldStub } from './boops-core-loader.js';

export class AtlasBoopsLayer {
  constructor(room, worldId) {
    this.room = room;
    this.worldId = worldId;
    this.group = new THREE.Group();
    this.group.name = `boops-layer-${worldId}`;
    this.boops = []; // { mesh: Group, state: object, hiddenState: string, hiddenStateAge: number }
    this.manager = null; // future link to full Sim

    // Attach to the room's main group so it moves with the room
    if (room && room.group) {
      room.group.add(this.group);
    }

    const traits = getTraitsForWorld(worldId);
    this.traits = traits;

    // Try to load real Boops core for authentic state machine, hidden states, etc.
    // Falls back to visual-only if not ready.
    this._initRealSim(traits, worldId).then(() => {
      console.log(`[AtlasBoopsLayer] Real Sim attached for ${worldId}`);
    }).catch(() => {
      // fallback visual only is fine
    });

    // Create initial population with some horror variation (visuals always)
    const count = traits.startPopulation || 8;
    const bootBias = (typeof window.__initialHorrorBias === 'number') ? window.__initialHorrorBias : 0;
    for (let i = 0; i < count; i++) {
      const b = this._createBoopInstance(i / count);
      // Apply boot-sequence horror bias (the terminal "reveals" a colony that's already tainted)
      if (bootBias > 0) {
        b.state.hiddenStateAge = Math.max(b.state.hiddenStateAge || 0, bootBias * 70);
        if (bootBias > 0.4 && b.state.hiddenState === 'NORMAL' && Math.random() < 0.6) {
          b.state.hiddenState = (bootBias > 0.6) ? 'DISTORTED' : 'CARRIER';
        }
      }
      this.boops.push(b);
      this.group.add(b.mesh);
    }

    // Spread them in the room space (rough, room is ~13x18 area)
    this._layoutBoops();

    console.log(`[AtlasBoopsLayer] Spawned ${count} test Boops for ${worldId} (horror demo)`);
  }

  _createBoopInstance(seed) {
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(0.35, 12, 10),
      new THREE.MeshPhysicalMaterial({
        color: 0xffe9df,
        roughness: 0.6,
        metalness: 0.0,
        clearcoat: 0.2,
        sheen: 0.3,
      })
    );

    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x111122 });
    const leftEye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 5), eyeMat);
    const rightEye = leftEye.clone();
    leftEye.position.set(-0.15, 0.08, 0.28);
    rightEye.position.set(0.15, 0.08, 0.28);

    const mesh = new THREE.Group();
    mesh.add(body);
    mesh.add(leftEye);
    mesh.add(rightEye);

    // Initial "healthy" look, will be corrupted in update
    mesh.userData = {
      baseColor: new THREE.Color(0xffe9df),
      baseScale: 1,
    };

    const state = {
      id: Date.now() + Math.floor(seed * 10000),
      name: `Specimen-${Math.floor(seed * 100)}`,
      hiddenState: this._pickInitialState(seed),
      hiddenStateAge: seed * 80 + Math.random() * 30,
      energy: 60 + Math.random() * 35,
      mood: 'calm',
    };

    return { mesh, state };
  }

  _pickInitialState(seed) {
    // Bias some toward horror states for demo
    const r = seed + Math.random() * 0.3;
    if (r > 0.85) return 'GLASS_LINKED';
    if (r > 0.7) return 'MIMIC_READY';
    if (r > 0.55) return 'DISTORTED';
    if (r > 0.35) return 'CARRIER';
    if (r > 0.15) return 'WITNESS';
    return 'NORMAL';
  }

  _layoutBoops() {
    const spread = 5.5;
    this.boops.forEach((b, i) => {
      const angle = (i / this.boops.length) * Math.PI * 2 + (Math.random() - 0.5) * 0.6;
      const r = 1.8 + Math.random() * spread;
      b.mesh.position.x = Math.cos(angle) * r;
      b.mesh.position.z = Math.sin(angle) * r * 0.7 - 1.5;
      b.mesh.position.y = 0.4 + Math.sin(i) * 0.2;
      b.mesh.rotation.y = angle + Math.PI;
    });
  }

  setAudioLevels(levels) {
    this.levels = levels || { bass: 0, mid: 0, high: 0, level: 0 };
  }

  update(dt, time) {
    if (!this.boops.length) return;

    const bass = (this.levels && this.levels.bass) || 0;
    const high = (this.levels && this.levels.high) || 0;

    // Slow horror ramp over time while in the room (psychological dread builds)
    this._horrorRamp = (this._horrorRamp || 0) + dt * 0.015; // ~1 minute to +0.9

    // If real sim is ready, step it (real state machine, hidden progression, etc.)
    if (this.realSim && this._realSimReady) {
      try {
        this.realSim.step(dt * (1 + bass * 0.5)); // audio can speed "signal" events
        this._syncFromRealSim();
      } catch (e) {
        // fallback to visual sim if core has issues
      }
    }

    this.boops.forEach((b, idx) => {
      const { mesh, state } = b;
      let intensity = Math.min(1, (state.hiddenStateAge || 0) / 90);
      intensity = Math.min(1, intensity + this._horrorRamp * 0.6);

      // Basic idle bob + horror stillness
      const bobSpeed = Math.max(0.4, 2.2 - intensity * 2.0);
      mesh.position.y = 0.4 + Math.sin(time * bobSpeed + idx) * (0.12 * (1 - intensity * 0.7));

      // Look at camera-ish (simple)
      if (this.room && this.room.group) {
        // rough face to "viewer" direction in room space
        mesh.rotation.y = Math.sin(time * 0.3 + idx * 1.3) * (0.3 * (1 - intensity));
      }

      // Apply corruption visuals (model horror)
      this._applyModelCorruption(mesh, state, intensity, bass, high);

      // Slowly advance hidden state age for demo (in real sim this comes from WB.sim)
      // Ramp + audio makes it feel alive and worsening
      const advance = dt * (0.6 + bass * 0.8 + this._horrorRamp * 0.4);
      if (state.hiddenState !== 'NORMAL') {
        state.hiddenStateAge = (state.hiddenStateAge || 0) + advance;
      }

      // Occasional "uncanny" behavior on high corruption
      if (intensity > 0.65 && Math.random() < 0.008) {
        // sudden freeze or twitch
        mesh.rotation.x = (Math.random() - 0.5) * 0.8 * intensity;
        setTimeout(() => {
          if (mesh) mesh.rotation.x = 0;
        }, 180);
      }
    });
  }

  _applyModelCorruption(mesh, state, intensity, bass, high) {
    if (!mesh || !mesh.children.length) return;

    const body = mesh.children[0];
    if (!body || !body.material) return;

    const mat = body.material;

    // Color shift to sickly / corrupted tones based on state
    const base = mesh.userData.baseColor || new THREE.Color(0xffe9df);
    const target = base.clone();

    if (state.hiddenState === 'GLASS_LINKED' || intensity > 0.8) {
      target.setHex(0xaaccff); // icy glass
      mat.metalness = 0.85;
      mat.roughness = 0.1;
      mat.clearcoat = 1.0;
    } else if (state.hiddenState === 'MIMIC_READY' || intensity > 0.55) {
      target.setHex(0x664433); // desaturated wrong
      mat.metalness = 0.3;
    } else if (intensity > 0.3) {
      target.setHex(0xcc8866); // feverish
    }

    // Lerp color
    mat.color.lerp(target, 0.08);

    // Scale jitter / "melting" for high corruption (vertex horror proxy via scale + position noise)
    const jitter = intensity * 0.035 * (1 + bass * 0.6);
    const s = 1 + (Math.sin(Date.now() * 0.008 + mesh.id) * jitter);
    mesh.scale.setScalar( (mesh.userData.baseScale || 1) * s );

    // Extra "echo" or glass layer for advanced states
    if (intensity > 0.6 && !mesh.userData.echo) {
      const echo = body.clone();
      echo.material = body.material.clone();
      echo.material.transparent = true;
      echo.material.opacity = 0.35;
      echo.material.color.setHex(0xffffff);
      echo.scale.set(1.08, 1.08, 1.08);
      mesh.add(echo);
      mesh.userData.echo = echo;
    }

    if (mesh.userData.echo) {
      const echo = mesh.userData.echo;
      const pulse = Math.sin(Date.now() * 0.003) * 0.5 + 0.5;
      echo.scale.setScalar(1.05 + pulse * intensity * 0.12);
      echo.visible = intensity > 0.55;
    }

    // Glass shell effect (simple plane or scale for now)
    if (state.hiddenState === 'GLASS_LINKED' && !mesh.userData.glass) {
      const glass = new THREE.Mesh(
        new THREE.SphereGeometry(0.42, 8, 6),
        new THREE.MeshPhysicalMaterial({
          color: 0x88aaff,
          metalness: 0.1,
          roughness: 0.05,
          transmission: 0.85,
          thickness: 0.3,
          transparent: true,
          opacity: 0.6,
        })
      );
      mesh.add(glass);
      mesh.userData.glass = glass;
    }

    if (mesh.userData.glass) {
      mesh.userData.glass.visible = state.hiddenState === 'GLASS_LINKED';
      mesh.userData.glass.rotation.y = Date.now() * 0.0004;
    }

    // === STRONGER PSYCHOLOGICAL MODEL HORROR (added for visual impact) ===
    // Slow animation to near-freeze + micro-twitch on high intensity (uncanny stillness)
    const animFreeze = Math.max(0.05, 1 - intensity * 0.92);
    mesh.userData.animFreeze = animFreeze;

    // Sudden "wrong pose" twitch when corruption spikes (bass or age)
    if (intensity > 0.65 && (bass > 0.6 || Math.random() < 0.012)) {
      mesh.rotation.x = (Math.random() - 0.5) * 1.2 * intensity;
      mesh.rotation.z = (Math.random() - 0.5) * 0.8 * intensity;
      setTimeout(() => {
        if (mesh && mesh.rotation) {
          mesh.rotation.x *= 0.2;
          mesh.rotation.z *= 0.2;
        }
      }, 120 + Math.random() * 80);
    }

    // World-specific model corruption details (widens the gap)
    const traits = this.traits || {};
    if (this.worldId.includes('crimson') && intensity > 0.5) {
      // Crimson: spiky "ziggurat" growths on body
      if (!mesh.userData.spikes) {
        const spikeMat = new THREE.MeshBasicMaterial({ color: 0x440000 });
        for (let s = 0; s < 5; s++) {
          const spike = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.35, 3), spikeMat);
          spike.position.set((s-2)*0.18, 0.1 + Math.random()*0.2, 0.1);
          spike.rotation.x = 0.8 + Math.random();
          mesh.add(spike);
        }
        mesh.userData.spikes = true;
      }
    }

    if (this.worldId.includes('glass') && intensity > 0.45) {
      // Glass: faceted / mirror segments that reflect "wrong"
      if (!mesh.userData.facets) {
        const facet = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.38, 0),
          new THREE.MeshBasicMaterial({ color: 0x99ddff, transparent: true, opacity: 0.4, side: THREE.DoubleSide })
        );
        facet.scale.set(1.1, 1.1, 1.1);
        mesh.add(facet);
        mesh.userData.facets = facet;
      }
      if (mesh.userData.facets) {
        mesh.userData.facets.rotation.y = time * (0.4 + intensity * 0.8);
      }
    }

    if (this.worldId.includes('dark-static') && intensity > 0.55) {
      // Static: glitch "blocks" extruding, static flicker
      if (!mesh.userData.glitchBlocks) {
        for (let g = 0; g < 3; g++) {
          const block = new THREE.Mesh(
            new THREE.BoxGeometry(0.12, 0.12, 0.12),
            new THREE.MeshBasicMaterial({ color: 0x330066 })
          );
          block.position.set((g-1)*0.25, 0.2, 0.15);
          mesh.add(block);
        }
        mesh.userData.glitchBlocks = true;
      }
      mesh.children.forEach(c => {
        if (c.geometry && c.geometry.type === 'BoxGeometry') {
          c.visible = Math.random() > intensity * 0.3;
        }
      });
    }
  }

  getHorrorLevel() {
    // Average corruption for room degradation hooks
    let total = 0;
    this.boops.forEach(b => {
      const int = Math.min(1, (b.state.hiddenStateAge || 0) / 90);
      total += int;
    });
    return this.boops.length ? total / this.boops.length : 0;
  }

  // Called from outside when audio updates
  onAudioLevels(levels) {
    this.setAudioLevels(levels);
    if (this.realSim && this.realSim.weather) {
      // Feed Atlas audio into sim "weather" for reactivity (e.g. bass as "storm" accelerating horror)
      this.realSim.weather.calm = (levels.level || 0) * 0.5;
      // High bass can accelerate hidden states in real sim (if we hook update)
      if (levels.bass > 0.7 && this.realSim.boops) {
        this.realSim.boops.forEach(b => {
          if (b.hiddenState !== 'NORMAL') b.hiddenStateAge += 0.2;
        });
      }
    }
  }

  async _initRealSim(traits, worldId) {
    const WB = await loadBoopsCore();
    if (!WB || !WB.Sim) return;

    const stubWorld = createRoomWorldStub(13, 18);
    this.realSim = new WB.Sim();
    this.realSim.setWorld(stubWorld);

    const seed = `void-${worldId}-${Date.now()}`;
    this.realSim.init(seed, traits.startPopulation || 8);

    // Seed horror states from visuals/boot bias
    this.boops.forEach((b, i) => {
      const realB = this.realSim.boops[i];
      if (realB) {
        realB.hiddenState = b.state.hiddenState;
        realB.hiddenStateAge = b.state.hiddenStateAge || 0;
      }
    });

    this._realSimReady = true;
  }

  _syncFromRealSim() {
    if (!this.realSim || !this._realSimReady) return;

    // Drive visual Boops from real sim data (positions, states, horror)
    this.realSim.boops.forEach((realB, i) => {
      if (!this.boops[i]) return;
      const vis = this.boops[i];
      // Map sim 2D pos to room 3D (simple scale)
      vis.mesh.position.x = (realB.x - 6.5) * 0.8;
      vis.mesh.position.z = (realB.y - 9) * 0.6 - 1.5;
      vis.state.hiddenState = realB.hiddenState;
      vis.state.hiddenStateAge = realB.hiddenStateAge || 0;
      vis.state.energy = realB.energy;
      // etc. for more state
    });
  }
}

/* === SAFE TEST HELPERS (console only, non-breaking) ===
 * After the terminal boot + enter a room:
 *   window.__forceHorrorRamp(0.8)   // push corruption hard
 *   window.__listBoopsLayers()      // see current horror levels
 */
if (typeof window !== 'undefined') {
  window.__forceHorrorRamp = function (amount = 0.7) {
    // This will affect any active AtlasBoopsLayer instances
    const layers = (window.__VoidBoops && window.__VoidBoops.layers) ? window.__VoidBoops.layers : null;
    if (layers && layers.size > 0) {
      layers.forEach(l => {
        if (l._horrorRamp !== undefined) l._horrorRamp = Math.max(l._horrorRamp || 0, amount);
        if (l.boops) l.boops.forEach(b => { b.state.hiddenStateAge = Math.max(b.state.hiddenStateAge || 0, amount * 110); });
      });
      console.log('[void-boops] Forced horror ramp ≈', amount);
    } else {
      console.log('[void-boops] Enter a room after the terminal boot first.');
    }
  };

  window.__listBoopsLayers = function () {
    const layers = (window.__VoidBoops && window.__VoidBoops.layers) ? window.__VoidBoops.layers : null;
    if (layers && layers.size > 0) {
      const info = [];
      layers.forEach((l, id) => info.push({ world: id, horror: l.getHorrorLevel ? l.getHorrorLevel().toFixed(2) : 'n/a', count: l.boops ? l.boops.length : 0 }));
      console.table(info);
    } else {
      console.log('No active Boops horror layers yet (boot + descend into a room).');
    }
  };
}
