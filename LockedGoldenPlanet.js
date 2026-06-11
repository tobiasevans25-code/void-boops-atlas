import * as THREE from 'three';
import { createRadialTexture, createFresnelAtmosphereMaterial } from './scene-materials.js';

export class LockedGoldenPlanet {
  constructor(world) {
    this.world = world;
    this.group = new THREE.Group();
    this.targetHover = 0;
    this.hover = 0;

    // Gold orb — emissive-dominant with procedural seal texture.
    // The texture (mid-bright base, darker poles, faint seal rings) multiplies the
    // emissive output so the sphere form is visible; emissiveIntensity is set high
    // enough that seal-ring areas (~0.88 tex value) just cross the bloom threshold
    // while the base (~0.78) stays crisp gold without blooming.
    const sealTex = createGoldSealTexture();
    this.material = new THREE.MeshStandardMaterial({
      color: 0x1e1006,
      roughness: 0.90,
      metalness: 0.06,
      // Warm gold, lightly desaturated blue so bright areas trend amber not white
      emissive: 0xffc847,
      emissiveMap:       sealTex,   // varies brightness → reveals sphere form
      emissiveIntensity: 1.0,       // driven by update(); tex multiplies to ~0.78–0.88×
      bumpMap:           sealTex,
      bumpScale:         0.022
    });

    this.mesh = new THREE.Mesh(
      new THREE.SphereGeometry(world.size, 64, 64),
      this.material
    );
    this.mesh.userData.planet = this;

    // Invisible hit sphere for raycasting
    this.hitSphere = new THREE.Mesh(
      new THREE.SphereGeometry(world.size * 2.35, 8, 8),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.hitSphere.userData.planet = this;

    // — Layered atmospheric glow — outermost to innermost —

    // Tier 1: outer divine field (~4× planet radius) — barely-there presence
    this.divineField = new THREE.Mesh(
      new THREE.SphereGeometry(world.size * 4.0, 16, 16),
      new THREE.MeshBasicMaterial({
        color: 0xffd36a,
        transparent: true,
        opacity: 0.002,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );

    // Tier 2: mid glow — soft but contained
    this.outerGlow = new THREE.Mesh(
      new THREE.SphereGeometry(world.size * 2.4, 24, 24),
      new THREE.MeshBasicMaterial({
        color: 0xffc740,
        transparent: true,
        opacity: 0.005,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );

    // Tier 3: tight inner aura with radial texture — warm gold radiance
    this.aura = new THREE.Mesh(
      new THREE.SphereGeometry(world.size * 1.50, 32, 32),
      new THREE.MeshBasicMaterial({
        map: createRadialTexture('rgba(255,216,112,0.92)', 'rgba(255,186,28,0)'),
        transparent: true,
        opacity: 0.09,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );

    // Fresnel corona — gold atmospheric limb
    this.coronaMaterial = createFresnelAtmosphereMaterial({ accent: '#ffd36a' });
    this.coronaMaterial.uniforms.power.value  = 3.2;
    this.coronaMaterial.uniforms.intensity.value = 0.45;
    this.coronaAtmo = new THREE.Mesh(
      new THREE.SphereGeometry(world.size * 1.16, 32, 32),
      this.coronaMaterial
    );

    // Billboard halo sprite — contained golden radiance (≈2× planet apparent size on screen)
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: createRadialTexture('rgba(255,206,76,0.88)', 'rgba(255,140,0,0)', 512),
      transparent: true,
      opacity: 0.045,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    this.halo.scale.setScalar(world.size * 2.2);

    // — Orbital rings — 3 rings at different tilts —

    // Primary inner sigil ring
    this.sigils = new THREE.Mesh(
      new THREE.TorusGeometry(world.size * 1.68, 0.034, 16, 140),
      new THREE.MeshBasicMaterial({
        color: 0xffe39d,
        transparent: true,
        opacity: 0.50,
        blending: THREE.AdditiveBlending
      })
    );
    this.sigils.rotation.x = Math.PI / 2.5;

    // Second ring — tilted perpendicular, slightly larger
    this.sigils2 = new THREE.Mesh(
      new THREE.TorusGeometry(world.size * 2.1, 0.022, 16, 120),
      new THREE.MeshBasicMaterial({
        color: 0xffd36a,
        transparent: true,
        opacity: 0.30,
        blending: THREE.AdditiveBlending
      })
    );
    this.sigils2.rotation.x = Math.PI / 2;
    this.sigils2.rotation.z = Math.PI / 3;

    // Outer ring — near-equatorial, very faint
    this.sigils3 = new THREE.Mesh(
      new THREE.TorusGeometry(world.size * 2.8, 0.016, 16, 120),
      new THREE.MeshBasicMaterial({
        color: 0xffefb4,
        transparent: true,
        opacity: 0.18,
        blending: THREE.AdditiveBlending
      })
    );
    this.sigils3.rotation.x = Math.PI / 2.1;
    this.sigils3.rotation.y = Math.PI / 5;

    // Extra standing-out: 4th faint outer halo ring + gold dust seal particles for richer locked divine feel
    this.sigils4 = new THREE.Mesh(
      new THREE.TorusGeometry(world.size * 3.4, 0.012, 14, 100),
      new THREE.MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending })
    );
    this.sigils4.rotation.x = Math.PI / 1.9;

    // Small orbiting seal dust (gold motes around the locked orb)
    const dustCount = 24;
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      const a = (i / dustCount) * Math.PI * 2 + Math.random() * 0.3;
      const r = world.size * (1.9 + Math.random() * 0.6);
      dustPos[i*3] = Math.cos(a) * r;
      dustPos[i*3+1] = (Math.random()-0.5) * world.size * 0.6;
      dustPos[i*3+2] = Math.sin(a) * r * 0.7;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    this.goldDust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
      color: 0xffe39d, size: 0.035, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false
    }));

    this.revelationFragments = createRevelationFragments(world);

    // Build the group — back to front
    this.group.add(this.divineField);
    this.group.add(this.halo);
    this.group.add(this.outerGlow);
    this.group.add(this.aura);
    this.group.add(this.sigils4);
    this.group.add(this.sigils3);
    this.group.add(this.sigils2);
    this.group.add(this.sigils);
    this.group.add(this.coronaAtmo);
    this.group.add(this.revelationFragments);
    this.group.add(this.goldDust);
    this.group.add(this.mesh);
    this.group.add(this.hitSphere);
  }

  setHovered(flag) {
    this.targetHover = flag ? 1 : 0;
  }

  update(time, level) {
    this.hover += (this.targetHover - this.hover) * 0.15;
    this.mesh.rotation.y += 0.0014;
    // Each ring rotates at a different speed/axis
    this.sigils.rotation.z  += 0.0026;
    this.sigils.rotation.x   = Math.PI / 2.5 + Math.sin(time * 0.18) * 0.05;
    this.sigils2.rotation.z -= 0.0018;
    this.sigils2.rotation.x += 0.0007;
    this.sigils3.rotation.z  += 0.0010;
    this.sigils3.rotation.y -= 0.0005;
    this.sigils4.rotation.z  += 0.0006;
    this.sigils4.rotation.x += 0.0003;

    // Animate gold dust orbit slowly
    if (this.goldDust) {
      this.goldDust.rotation.y = time * 0.08;
      this.goldDust.rotation.x = Math.sin(time * 0.04) * 0.08;
    }
    if (this.revelationFragments) {
      this.revelationFragments.rotation.y = time * 0.055;
      this.revelationFragments.rotation.x = Math.sin(time * 0.06) * 0.11;
      this.revelationFragments.material.opacity = 0.43 + this.hover * 0.12 + level * 0.06;
      this.revelationFragments.material.emissiveIntensity = 0.24 + this.hover * 0.18 + level * 0.1;
    }

    // Calibrated for the restrained bloom (threshold 0.54): the seal-texture surface
    // sits just below the bloom line so it reads as a GOLD sphere with poles + rings,
    // while the additive aura/halo carry the radiant glow. Hover/audio push brighter.
    const glow = 1.0 + this.hover * 0.25 + level * 0.15;
    this.material.emissiveIntensity = glow;
    // Fresnel limb — more dramatic so the corona is visible even at idle
    this.coronaMaterial.uniforms.intensity.value = 0.26 + this.hover * 0.22 + level * 0.08;

    const breathe = 1 + Math.sin(time * 0.55) * 0.026 + this.hover * 0.06;
    this.group.scale.setScalar(breathe);

    this.aura.material.opacity        = 0.08 + this.hover * 0.12 + level * 0.04;
    this.outerGlow.material.opacity   = 0.004 + this.hover * 0.008 + level * 0.003;
    this.divineField.material.opacity  = 0.001 + this.hover * 0.003 + level * 0.001;
    this.halo.material.opacity         = 0.028 + this.hover * 0.050 + level * 0.016;
    if (this.sigils4) this.sigils4.material.opacity = 0.07 + this.hover * 0.04 + level * 0.02;
  }
}

function createRevelationFragments(world) {
  const count = 34;
  const fragments = new THREE.InstancedMesh(
    new THREE.BoxGeometry(world.size * 0.18, world.size * 0.052, world.size * 0.48),
    new THREE.MeshStandardMaterial({
      color: 0x1b1205,
      emissive: 0xffd36a,
      emissiveIntensity: 0.24,
      roughness: 0.42,
      metalness: 0.82,
      transparent: true,
      opacity: 0.45
    }),
    count
  );
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + Math.random() * 0.16;
    const r = world.size * (2.2 + Math.random() * 0.95);
    dummy.position.set(
      Math.cos(a) * r,
      (Math.random() - 0.5) * world.size * 1.1,
      Math.sin(a) * r * 0.68
    );
    dummy.rotation.set(
      Math.random() * Math.PI,
      a + Math.PI / 2,
      (Math.random() - 0.5) * 1.4
    );
    const s = 0.55 + Math.random() * 1.55;
    dummy.scale.set(s, 0.65 + Math.random() * 0.75, 0.55 + Math.random() * 1.8);
    dummy.updateMatrix();
    fragments.setMatrixAt(i, dummy.matrix);
  }
  fragments.instanceMatrix.needsUpdate = true;
  return fragments;
}

// ── Procedural gold seal texture ───────────────────────────────────────────────
// Mid-bright base so emissiveMap keeps gold vivid.  Polar darkening + seal rings
// reveal the sphere's 3-D form without any extra lighting passes.
function createGoldSealTexture(size = 512) {
  const canvas = document.createElement('canvas');
  canvas.width  = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size / 2, cy = size / 2;

  // Mid-bright warm base (~0.74 linear after sRGB)
  ctx.fillStyle = '#c8b898';
  ctx.fillRect(0, 0, size, size);

  // Ancient heat pockets — sealed energy bleeding through (deterministic positions)
  for (let i = 0; i < 12; i++) {
    const x = (Math.sin(i * 1.73) * 0.5 + 0.5) * size;
    const y = (Math.cos(i * 2.19) * 0.5 + 0.5) * size;
    const r = (0.07 + (i % 4) * 0.025) * size;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0,   'rgba(255,230,160,0.22)');
    g.addColorStop(0.5, 'rgba(255,200,100,0.08)');
    g.addColorStop(1,   'rgba(255,170,40,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  // Concentric binding seal rings — bright enough to exceed bloom threshold,
  // creating visible golden sparkle traces on the planet surface.
  [0.14, 0.27, 0.40, 0.48].forEach((r, i) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r * size, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255,250,220,${0.68 - i * 0.08})`;
    ctx.lineWidth = i === 1 ? 5 : 2.5;
    ctx.stroke();
  });
  // Secondary faint echo rings for depth
  [0.21, 0.34].forEach((r) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r * size, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,235,170,0.18)';
    ctx.lineWidth = 1;
    ctx.stroke();
  });

  // Equatorial brightening — suggests trapped orbital energy
  const eq = ctx.createLinearGradient(0, size * 0.40, 0, size * 0.60);
  eq.addColorStop(0,   'rgba(255,228,158,0)');
  eq.addColorStop(0.5, 'rgba(255,228,158,0.14)');
  eq.addColorStop(1,   'rgba(255,228,158,0)');
  ctx.fillStyle = eq;
  ctx.fillRect(0, 0, size, size);

  // Additional standing-out seal details: ancient glyphs + radial lock veins (Crimson-like fine detail)
  ctx.strokeStyle = 'rgba(255,245,200,0.35)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(ang) * size * 0.46, cy + Math.sin(ang) * size * 0.46);
    ctx.stroke();
  }
  // Small lock glyphs at cardinal points
  [0, 1.57, 3.14, 4.71].forEach((ang) => {
    const gx = cx + Math.cos(ang) * size * 0.32;
    const gy = cy + Math.sin(ang) * size * 0.32;
    ctx.fillStyle = 'rgba(255,250,210,0.28)';
    ctx.fillRect(gx-3, gy-3, 6, 6);
  });

  // Research-inspired empire density (8FC8/BE1C/4057 Gold concepts): more radial lock veins + cardinal "winged obelisk" marks + extra gold inlay
  ctx.strokeStyle = 'rgba(255,235,160,0.42)';
  ctx.lineWidth = 1.8;
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(ang) * size * 0.48, cy + Math.sin(ang) * size * 0.48);
    ctx.stroke();
  }
  // cardinal "statue/obelisk" dark+gold marks
  [0, 1.57, 3.14, 4.71].forEach((ang, idx) => {
    const gx = cx + Math.cos(ang) * size * 0.38;
    const gy = cy + Math.sin(ang) * size * 0.38;
    ctx.fillStyle = 'rgba(40,25,5,0.55)';
    ctx.fillRect(gx-2, gy-8, 4, 16); // obelisk
    ctx.fillStyle = 'rgba(255,230,140,0.35)';
    ctx.fillRect(gx-1, gy-7, 2, 3); // cap highlight
  });

  // Polar darkening — the key cue that reads as a 3-D sphere
  [[0, 0.30], [size, 0.25]].forEach(([py, r]) => {
    const g = ctx.createRadialGradient(cx, py, 0, cx, py, r * size);
    g.addColorStop(0, 'rgba(0,0,0,0.74)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  });

  // Fine grain
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let p = 0; p < d.length; p += 4) {
    const n = (Math.random() - 0.5) * 18;
    d[p]     = Math.min(255, Math.max(0, d[p]     + n));
    d[p + 1] = Math.min(255, Math.max(0, d[p + 1] + n));
    d[p + 2] = Math.min(255, Math.max(0, d[p + 2] + n));
  }
  ctx.putImageData(img, 0, 0);

  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
