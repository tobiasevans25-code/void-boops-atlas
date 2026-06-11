import * as THREE from 'three';
import { createFresnelAtmosphereMaterial, createPlanetMaterial } from './scene-materials.js';

export class VoidPlanet {
  constructor(world) {
    this.world = world;
    this.group = new THREE.Group();
    this.material = createPlanetMaterial(world);
    // Preserve the per-world base emissive (molten worlds glow hotter than dead ones)
    this.baseEI = this.material.emissiveIntensity;
    // Fresnel atmosphere — brightens at the limb like a real planetary atmosphere
    this.atmosphereMaterial = createFresnelAtmosphereMaterial(world);
    this.targetHover = 0;
    this.hover = 0;
    this.selected = false;

    this.mesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(world.size, 5),
      this.material
    );
    this.mesh.userData.planet = this;
    // Each planet has a unique axial tilt — makes them feel like real distinct bodies
    this.mesh.rotation.z = Math.sin(world.orbitOffset * 2.8) * 0.42 + 0.14;

    // Tight fresnel rim — sits just above the surface
    this.atmosphere = new THREE.Mesh(
      new THREE.SphereGeometry(world.size * 1.10, 32, 32),
      this.atmosphereMaterial
    );

    // Outer corona — large, very faint additive glow extends into space
    this.coronaMaterial = new THREE.MeshBasicMaterial({
      color: new THREE.Color(world.accent),
      transparent: true,
      opacity: 0.058,  // brighter initial for visibility
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.corona = new THREE.Mesh(
      new THREE.SphereGeometry(world.size * 1.85, 24, 24),
      this.coronaMaterial
    );

    this.ring = new THREE.Mesh(
      new THREE.TorusGeometry(world.size * 1.42, 0.022, 16, 100),
      new THREE.MeshBasicMaterial({
        color: world.accent,
        transparent: true,
        opacity: 0.42,  // brighter initial ring
        blending: THREE.AdditiveBlending
      })
    );
    this.ring.rotation.x = Math.PI / 2.8;
    this.ring.rotation.y = world.orbitOffset;

    // Invisible hit sphere — larger than the planet for easier clicking
    this.hitSphere = new THREE.Mesh(
      new THREE.SphereGeometry(world.size * 2.35, 8, 8),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.hitSphere.userData.planet = this;

    this.group.add(this.corona);      // outermost layer
    this.group.add(this.atmosphere);  // fresnel rim
    this.group.add(this.ring);
    this.group.add(this.mesh);
    this.group.add(this.hitSphere);

    // ── Per-world outer detail extras (orbit/map view richness) ──────────────
    // This is the reusable extension point for future planets:
    // add a new `if (id === 'new-world') { ... create extra meshes/rings/points ... }`
    // push objects with {mesh, rotSpeed?, flicker?, pulse?, ...} to detailExtras.
    // Animation is handled generically in update().
    // Keeps surface identity in the paint* functions + PBR in createPlanetMaterial.
    this.detailExtras = [];
    this._extrasCreated = false;
    this.orbitDebris = null;
    // Do NOT create heavy per-planet orbit extras in ctor — delays until first update tick (after renderer + first frame).
    // This reduces "first load stutter / too many objects at once" before assets settle.
  }

  _createOrbitDetailExtras(world) {
    const id = world.id;
    const accent = new THREE.Color(world.accent);
    const color = new THREE.Color(world.color);
    this._createResearchDebrisArc(world, accent, color);

    if (id === 'emerald-void') {
      // Broken memory shard clusters + faint Anunnaki gold filaments around the planet
      const shardMat = new THREE.MeshStandardMaterial({
        color: 0x0a2a20,
        roughness: 0.15,
        metalness: 0.92,
        emissive: accent,
        emissiveIntensity: 0.25,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide
      });
      for (let i = 0; i < 4; i++) {
        const w = 0.035 + Math.random() * 0.055;
        const h = 0.018 + Math.random() * 0.03;
        const shard = new THREE.Mesh(new THREE.PlaneGeometry(w, h), shardMat.clone());
        const r = world.size * (1.15 + Math.random() * 0.35);
        const a = Math.random() * Math.PI * 2;
        const b = (Math.random() - 0.5) * 0.8;
        shard.position.set(Math.cos(a) * r, Math.sin(b) * r * 0.4, Math.sin(a) * r * 0.7);
        shard.rotation.set(Math.random() * 2, Math.random() * 3, Math.random() * 2);
        this.group.add(shard);
        this.detailExtras.push({ mesh: shard, rotSpeed: 0.0008 + Math.random() * 0.0012, orbitSpeed: 0.0003 + Math.random() * 0.0006, phase: Math.random() * 9 });
      }
      // Research-inspired extra floating geo shards (Emerald concepts show dense cube/shard rings around the green planet)
      for (let i = 0; i < 3; i++) {
        const geo = new THREE.Mesh(
          new THREE.BoxGeometry(0.04 + Math.random()*0.03, 0.03, 0.05 + Math.random()*0.02),
          shardMat.clone()
        );
        const r = world.size * (1.4 + Math.random() * 0.25);
        const a = Math.random() * Math.PI * 2;
        geo.position.set(Math.cos(a) * r, (Math.random()-0.5) * 0.6, Math.sin(a) * r * 0.5);
        geo.rotation.set(Math.random()*3, Math.random()*3, Math.random()*3);
        this.group.add(geo);
        this.detailExtras.push({ mesh: geo, rotSpeed: 0.001 + Math.random()*0.001, orbitSpeed: 0.0004 + Math.random()*0.0003 });
      }
      // subtle second gold "echo" ring (Anunnaki)
      const echoRing = new THREE.Mesh(
        new THREE.TorusGeometry(world.size * 1.58, 0.008, 12, 80),
        new THREE.MeshBasicMaterial({ color: '#c9a24a', transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending })
      );
      echoRing.rotation.x = Math.PI / 2.4;
      echoRing.rotation.y = world.orbitOffset + 1.2;
      this.group.add(echoRing);
      this.detailExtras.push({ mesh: echoRing, rotSpeed: 0.0004 });
    }

    if (id === 'dark-static') {
      // Unstable glitch fragment swarm (small emissive specks in corrupted aura)
      const fragMat = new THREE.MeshBasicMaterial({
        color: '#a090ff',
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending
      });
      for (let i = 0; i < 7; i++) {
        const frag = new THREE.Mesh(new THREE.SphereGeometry(0.012 + Math.random() * 0.018, 6, 6), fragMat.clone());
        const r = world.size * (1.25 + Math.random() * 0.55);
        const a = Math.random() * Math.PI * 2;
        frag.position.set(Math.cos(a) * r, (Math.random() - 0.5) * r * 0.5, Math.sin(a) * r * 0.65);
        this.group.add(frag);
        this.detailExtras.push({
          mesh: frag,
          rotSpeed: 0.001 + Math.random() * 0.003,
          flicker: true,
          baseOp: 0.35 + Math.random() * 0.35,
          phase: Math.random() * 20
        });
      }
      // heavier corrupted outer corona (slow pulse aura)
      const stormCorona = new THREE.Mesh(
        new THREE.SphereGeometry(world.size * 2.15, 18, 18),
        new THREE.MeshBasicMaterial({ color: '#5c4a9e', transparent: true, opacity: 0.035, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      this.group.add(stormCorona);
      this.detailExtras.push({ mesh: stormCorona, pulse: true, baseOp: 0.028 });
    }

    if (id === 'glass-void') {
      // Extra fractured mirror rings + floating shard plates (sharp crystalline)
      const glassMat = new THREE.MeshStandardMaterial({
        color: 0x120a22,
        roughness: 0.08,
        metalness: 0.96,
        emissive: accent,
        emissiveIntensity: 0.35,
        transparent: true,
        opacity: 0.7,
        side: THREE.DoubleSide
      });
      for (let i = 0; i < 3; i++) {
        const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.07 + Math.random() * 0.06, 0.025), glassMat.clone());
        const r = world.size * (1.22 + Math.random() * 0.28);
        const a = Math.random() * Math.PI * 2 + i;
        plate.position.set(Math.cos(a) * r, (Math.random() - 0.5) * 0.3 * r, Math.sin(a) * r * 0.6);
        plate.rotation.set(Math.random() * 1.6, Math.random() * 4, Math.random() * 1.2);
        this.group.add(plate);
        this.detailExtras.push({ mesh: plate, rotSpeed: 0.0006 + Math.random() * 0.001 });
      }
      // second thin high bright fracture ring
      const glassRing = new THREE.Mesh(
        new THREE.TorusGeometry(world.size * 1.31, 0.007, 10, 90),
        new THREE.MeshBasicMaterial({ color: '#e0ccff', transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending })
      );
      glassRing.rotation.x = Math.PI / 2.1;
      glassRing.rotation.y = world.orbitOffset * 1.3;
      this.group.add(glassRing);
      this.detailExtras.push({ mesh: glassRing, rotSpeed: 0.0009 });
    }

    if (id === 'azure-gate') {
      // Blue-gold gate halo + gold dust ring (threshold energy)
      const gateHalo = new THREE.Mesh(
        new THREE.TorusGeometry(world.size * 1.48, 0.018, 18, 110),
        new THREE.MeshBasicMaterial({ color: '#9fd4ff', transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending })
      );
      gateHalo.rotation.x = Math.PI / 3.1;
      gateHalo.rotation.y = world.orbitOffset + 0.6;
      this.group.add(gateHalo);
      this.detailExtras.push({ mesh: gateHalo, rotSpeed: 0.0005, pulse: true, baseOp: 0.18 });

      // sparse gold dust "particles" (tiny emissive orbs)
      const dustMat = new THREE.MeshBasicMaterial({ color: '#d8b36a', transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending });
      for (let i = 0; i < 7; i++) {
        const d = new THREE.Mesh(new THREE.SphereGeometry(0.008, 5, 5), dustMat.clone());
        const r = world.size * (1.55 + Math.random() * 0.4);
        const a = Math.random() * Math.PI * 2;
        d.position.set(Math.cos(a) * r, (Math.random() - 0.5) * r * 0.3, Math.sin(a) * r * 0.55);
        this.group.add(d);
        this.detailExtras.push({ mesh: d, rotSpeed: 0.0007 + Math.random() * 0.0008, orbitR: r, phase: Math.random() * 9 });
      }
    }
  }

  _createResearchDebrisArc(world, accent, color) {
    const count = world.id === 'fractured-void' ? 28 : world.id === 'azure-gate' ? 22 : 18;
    const debris = new THREE.InstancedMesh(
      new THREE.BoxGeometry(world.size * 0.16, world.size * 0.045, world.size * 0.42),
      new THREE.MeshStandardMaterial({
        color: color.clone().multiplyScalar(0.24),
        emissive: accent.clone().multiplyScalar(0.35),
        emissiveIntensity: 0.2,
        roughness: 0.46,
        metalness: 0.62,
        transparent: true,
        opacity: 0.72
      }),
      count
    );
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.18;
      const r = world.size * (1.82 + Math.random() * 0.85);
      dummy.position.set(
        Math.cos(a) * r,
        (Math.random() - 0.5) * world.size * 0.92,
        Math.sin(a) * r * 0.58
      );
      dummy.rotation.set(
        Math.random() * Math.PI,
        a + Math.PI / 2,
        (Math.random() - 0.5) * 1.2
      );
      const s = 0.45 + Math.random() * 1.25;
      dummy.scale.set(s, 0.65 + Math.random() * 0.8, 0.55 + Math.random() * 1.6);
      dummy.updateMatrix();
      debris.setMatrixAt(i, dummy.matrix);
    }
    debris.instanceMatrix.needsUpdate = true;
    this.group.add(debris);
    this.orbitDebris = debris;
    this.detailExtras.push({ mesh: debris, rotSpeed: 0.00055 + world.orbitSpeed * 0.0012 });
  }

  setHovered(flag) {
    this.targetHover = flag ? 1 : 0;
  }

  setSelected(flag) {
    this.selected = flag;
  }

  update(time, level) {
    this.hover += (this.targetHover - this.hover) * 0.12;
    const orbitAngle = time * this.world.orbitSpeed + this.world.orbitOffset;
    this.group.position.set(
      Math.cos(orbitAngle) * this.world.orbitRadius,
      Math.sin(time * 0.45 + this.world.orbitOffset) * 0.45,
      Math.sin(orbitAngle) * this.world.orbitRadius * 0.72
    );

    const spin = 0.0035 + level * 0.012;
    this.mesh.rotation.y += spin;
    this.mesh.rotation.x += 0.0018;
    this.ring.rotation.z += 0.0018;

    const hoverScale = 1 + this.hover * 0.13 + (this.selected ? 0.08 : 0);
    const pulse = 1 + Math.sin(time * 1.7 + this.world.orbitOffset) * 0.03 + level * 0.05;
    this.group.scale.setScalar(hoverScale * pulse);

    this.material.emissiveIntensity = this.baseEI + this.hover * 0.75 + level * 0.4;
    this.atmosphereMaterial.uniforms.intensity.value = 0.62 + this.hover * 0.90 + level * 0.38;  // brighter limb
    this.coronaMaterial.opacity = 0.045 + this.hover * 0.065 + level * 0.038;  // brighter outer glow
    this.ring.material.opacity = 0.28 + this.hover * 0.30;  // brighter ring for visibility

    // Lazy-create orbit detail extras on first update (after initial render frame + scene settle).
    // Avoids creating many objects (shards, frags, rings, dust) during module load / first paint.
    if (!this._extrasCreated) {
      this._createOrbitDetailExtras(this.world);
      this._extrasCreated = true;
    }

    // Animate per-world outer detail extras
    if (this.detailExtras && this.detailExtras.length) {
      for (let i = 0; i < this.detailExtras.length; i++) {
        const ex = this.detailExtras[i];
        const m = ex.mesh;
        if (!m) continue;
        if (ex.rotSpeed) m.rotation.y = (m.rotation.y || 0) + ex.rotSpeed;
        if (ex.rotSpeed && m.rotation) m.rotation.x += ex.rotSpeed * 0.6;

        if (ex.flicker) {
          const f = Math.sin(time * 4.2 + ex.phase) * 0.5 + 0.5;
          m.material.opacity = ex.baseOp * (0.4 + f * 0.9 + level * 0.2);
        }
        if (ex.pulse && m.material) {
          const p = Math.sin(time * 1.3 + (ex.phase || 0)) * 0.5 + 0.5;
          m.material.opacity = (ex.baseOp || 0.03) * (0.6 + p * 0.8 + level * 0.3);
        }
        if (ex.orbitR && m.position) {
          // slow gold dust orbit for azure
          const ang = time * (ex.rotSpeed || 0.0006) + ex.phase;
          m.position.x = Math.cos(ang) * ex.orbitR;
          m.position.z = Math.sin(ang) * ex.orbitR * 0.6;
        }
      }
    }
  }
}
