/**
 * VFX3D — visual effects layer:
 *   • Sim particles (spark, rain, meteor, bird, petal) rendered as sprites
 *   • Alien UFO mesh with tractor beam
 *   • Screen-space speech bubbles (HTML divs projected from 3D positions)
 *   • Weather overlays (rain streaks, aurora glow in postprocess or additive plane)
 *
 * Particle pool: pre-allocated SphereGeometry + MeshBasicMaterial per "slot".
 * Max 700 particles (matching sim's MAX_PARTICLES). Inactive slots are hidden.
 *
 * UFO: TorusGeometry (hull) + CylinderGeometry (dome top) + SpotLight (beam)
 *   assembled as a Group. Position driven by sim.weather.ufoX/ufoY (tile coords).
 *
 * Speech bubbles: div elements in a #bubbleContainer overlay.
 *   Each frame: hide all, then re-project active sim.bubbles to screen coords
 *   using camera.project(). Skip if behind camera (z > 1 after project).
 */

import * as THREE from 'three';
import { TILE, HEIGHT_SCALE } from './terrain3d.js';

// ── Particle pool ──────────────────────────────────────────────────────────

const MAX_PARTICLES = 700;

const SPARK_MAT = new THREE.MeshBasicMaterial({
  color: 0xffdd88, transparent: true, depthWrite: false,
  blending: THREE.AdditiveBlending,
});
const RAIN_MAT  = new THREE.LineBasicMaterial({ color: 0x88b0e0, transparent: true });
const PETAL_MAT = new THREE.MeshBasicMaterial({
  color: 0xe8a0d0, transparent: true, depthWrite: false,
  blending: THREE.AdditiveBlending,
});
const BIRD_MAT  = new THREE.MeshBasicMaterial({ color: 0x888888, transparent: true });
const FALLBACK_MAT = SPARK_MAT;

const SPHERE_GEO_SM  = new THREE.SphereGeometry(0.08, 4, 3);
const SPHERE_GEO_MED = new THREE.SphereGeometry(0.16, 4, 3);

// Rain line geometry (reused for all rain particles)
function makeRainLine() {
  const pts = [new THREE.Vector3(0,0,0), new THREE.Vector3(0,-0.7,0)];
  return new THREE.BufferGeometry().setFromPoints(pts);
}

function makeMimicTexture() {
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 256;
  const ctx = cv.getContext('2d');

  const glow = ctx.createRadialGradient(64, 88, 4, 64, 88, 92);
  glow.addColorStop(0, 'rgba(255,255,255,0.9)');
  glow.addColorStop(0.45, 'rgba(255,255,255,0.35)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 128, 256);

  ctx.fillStyle = 'rgba(0,0,0,0.96)';
  ctx.beginPath();
  ctx.ellipse(64, 72, 28, 36, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(46, 102, 36, 92);
  ctx.beginPath();
  ctx.moveTo(46, 112);
  ctx.quadraticCurveTo(24, 148, 28, 188);
  ctx.quadraticCurveTo(32, 216, 46, 220);
  ctx.lineTo(52, 220);
  ctx.quadraticCurveTo(44, 188, 48, 154);
  ctx.quadraticCurveTo(54, 128, 60, 108);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(82, 112);
  ctx.quadraticCurveTo(104, 144, 101, 182);
  ctx.quadraticCurveTo(98, 210, 84, 220);
  ctx.lineTo(78, 220);
  ctx.quadraticCurveTo(84, 188, 80, 154);
  ctx.quadraticCurveTo(74, 128, 68, 108);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(72, 126);
  ctx.quadraticCurveTo(100, 92, 112, 60);
  ctx.lineTo(104, 56);
  ctx.quadraticCurveTo(90, 82, 68, 114);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(58, 188, 10, 42);
  ctx.fillRect(78, 188, 10, 42);
  ctx.strokeStyle = 'rgba(255,255,255,0.82)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(74, 124);
  ctx.quadraticCurveTo(106, 130, 114, 98);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ── UFO ────────────────────────────────────────────────────────────────────

function buildUFO() {
  const group = new THREE.Group();

  // Main disc hull — flattened torus
  const hullGeo = new THREE.TorusGeometry(1.1, 0.42, 8, 24);
  const hullMat = new THREE.MeshPhongMaterial({
    color: 0x8899aa, specular: 0xbbccdd, shininess: 80,
    emissive: 0x111820,
  });
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.rotation.x = Math.PI / 2;
  hull.scale.y = 0.42; // flatten the disc
  group.add(hull);

  // Dome on top — hemisphere
  const domeGeo = new THREE.SphereGeometry(0.72, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const domeMat = new THREE.MeshPhongMaterial({
    color: 0x44aaff, transparent: true, opacity: 0.55,
    specular: 0xffffff, shininess: 140, side: THREE.DoubleSide,
  });
  const dome = new THREE.Mesh(domeGeo, domeMat);
  dome.position.y = 0.18;
  group.add(dome);

  // Rim lights — 8 small glowing spheres around the disc perimeter
  const rimGeo = new THREE.SphereGeometry(0.09, 5, 4);
  const rimColors = [0xff2020, 0x20ff40, 0x4040ff, 0xffee00, 0xff2020, 0x20ff40, 0x4040ff, 0xffee00];
  for (let i = 0; i < 8; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: rimColors[i], transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending,
    });
    const light = new THREE.Mesh(rimGeo, mat);
    const angle = (i / 8) * Math.PI * 2;
    light.position.set(Math.cos(angle) * 1.1, -0.05, Math.sin(angle) * 1.1);
    light._phase = (i / 8) * Math.PI * 2;
    group.add(light);
  }
  group._rimLights = group.children.slice(2); // skip hull + dome

  // Undercarriage point light
  const uLight = new THREE.PointLight(0x80ffe0, 0, 12, 2);
  uLight.position.y = -0.6;
  group.add(uLight);
  group._uLight = uLight;

  // Tractor beam — ConeGeometry pointing downward
  const beamGeo = new THREE.ConeGeometry(0.5, 6, 20, 1, true);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0x80ffcc, transparent: true, opacity: 0.18, side: THREE.DoubleSide,
    depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.y = -3.2;
  beam.rotation.x = Math.PI; // cone opens downward
  group.add(beam);
  group._beam = beam;
  group._beamMat = beamMat;

  // Beam scan-rings — three flat torii inside the beam volume that descend
  // from the UFO toward the ground, looping every ~1.4s. Reads as the beam
  // sweeping space (classic abduction feel) without any shader work.
  group._scanRings = [];
  for (let i = 0; i < 3; i++) {
    const ringGeo = new THREE.TorusGeometry(0.35, 0.028, 6, 24);
    ringGeo.rotateX(Math.PI / 2); // lie flat
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xb0ffe6, transparent: true, opacity: 0.55,
      depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.visible = false;
    ring._phase = i / 3; // staggered so the three rings never overlap
    group.add(ring);
    group._scanRings.push({ ring, mat: ringMat });
  }

  group.visible = false;
  return group;
}

// ── VFX3D class ────────────────────────────────────────────────────────────

export class VFX3D {
  constructor(scene, camera, container) {
    this.scene     = scene;
    this.camera    = camera;
    this.container = container; // DOM element for speech bubbles
    this._time     = 0;

    // Particle pool
    this._pool = [];
    const geo = SPHERE_GEO_SM;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const mesh = new THREE.Mesh(geo, SPARK_MAT.clone());
      mesh.visible = false;
      mesh.castShadow = false;
      scene.add(mesh);
      this._pool.push(mesh);
    }

    // UFO
    this.ufo = buildUFO();
    scene.add(this.ufo);

    // Aurora overlay plane (additive, horizontal, only visible during aurora)
    const auroraGeo = new THREE.PlaneGeometry(300, 300);
    auroraGeo.rotateX(-Math.PI / 2);
    this._auroraMat = new THREE.MeshBasicMaterial({
      color: 0x4488cc, transparent: true, opacity: 0, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    this._auroraPlane = new THREE.Mesh(auroraGeo, this._auroraMat);
    this._auroraPlane.position.y = 30;
    scene.add(this._auroraPlane);

    // Speech bubble DOM overlay
    this._bubbleContainer = document.createElement('div');
    this._bubbleContainer.id = 'bubbles3d';
    this._bubbleContainer.style.cssText =
      'position:fixed;inset:0;pointer-events:none;overflow:hidden;';
    document.body.appendChild(this._bubbleContainer);
    this._bubbleEls = [];

    this._glassOverlay = document.createElement('div');
    this._glassOverlay.id = 'glassOverlay3d';
    this._glassOverlay.style.cssText =
      'position:fixed;inset:0;pointer-events:none;opacity:0;' +
      'background:' +
      'radial-gradient(circle at 50% 50%, rgba(255,255,255,0) 0%, rgba(210,230,255,0) 68%, rgba(210,230,255,0.08) 100%),' +
      'linear-gradient(120deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.08) 50%, rgba(255,255,255,0) 100%);' +
      'mix-blend-mode:screen;transition:opacity 0.12s linear;';
    this._glassOverlay.innerHTML =
      '<div style="position:absolute;inset:0;background:' +
      'radial-gradient(circle at 50% 50%, rgba(255,255,255,0) 0%, rgba(255,255,255,0) 70%, rgba(196,220,255,0.13) 100%);"></div>';
    document.body.appendChild(this._glassOverlay);

    // Short-lived mimic silhouette sprites. Cheap, screen-readable, and far
    // easier to understand at 60 fps than per-instance mesh surgery.
    this._mimicSprites = [];
    const mimicTex = makeMimicTexture();
    this._mimicTex = mimicTex;
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.SpriteMaterial({
        map: mimicTex,
        color: 0xf6fbff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        depthTest: true,
        blending: THREE.NormalBlending,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      scene.add(sprite);
      this._mimicSprites.push(sprite);
    }
  }

  _getOrCreateBubbleEl(i) {
    while (this._bubbleEls.length <= i) {
      const el = document.createElement('div');
      el.className = 'speech-bubble-3d';
      el.style.cssText =
        'position:absolute;transform:translate(-50%,-100%);' +
        'background:rgba(14,18,28,0.9);color:#e6ebf2;' +
        'padding:3px 8px;border-radius:8px;font-size:12px;white-space:nowrap;' +
        'pointer-events:none;opacity:0;transition:opacity 0.15s;';
      this._bubbleContainer.appendChild(el);
      this._bubbleEls.push(el);
    }
    return this._bubbleEls[i];
  }

  update(sim, terrain, dt) {
    this._time += dt;
    const W = terrain.W, H = terrain.H;

    // ── Particles ──────────────────────────────────────────────────────────
    let pi = 0;
    for (let i = 0; i < sim.particles.length && pi < this._pool.length; i++) {
      const p   = sim.particles[i];
      const pm  = this._pool[pi++];
      const a   = Math.max(0, p.life / p.maxLife);
      const px  = (p.x - W / 2) * TILE;
      const pz  = (p.y - H / 2) * TILE;
      const py  = terrain.elevAt(p.x, p.y) * HEIGHT_SCALE +
                  (p.kind === 'rain' ? 8 : p.kind === 'bird' ? 6 : 1.0);

      pm.visible = true;
      pm.position.set(px, py, pz);

      if (p.kind === 'rain') {
        pm.scale.setScalar(0.5);
        pm.material.color.setHex(0x88b0e0);
        pm.material.opacity = a * 0.55;
      } else if (p.kind === 'meteor') {
        pm.scale.setScalar(p.size * 0.2 + 0.1);
        pm.material.color.setHex(0xffcc44);
        pm.material.opacity = a;
      } else if (p.kind === 'petal') {
        pm.scale.setScalar(0.12);
        pm.material.color.setHSL(0.9 + (p.x % 0.1), 0.8, 0.75);
        pm.material.opacity = a * 0.85;
        pm.position.y += 2; // drift higher
      } else if (p.kind === 'bird') {
        pm.scale.setScalar(0.18);
        pm.material.color.setHex(0x888888);
        pm.material.opacity = a * 0.7;
        pm.position.y = 8 + Math.sin(this._time * 3 + i) * 0.5;
      } else if (p.kind === 'void') {
        pm.scale.setScalar((p.size || 2) * 0.08);
        pm.material.color.setHex(0xb51d35);
        pm.material.opacity = a * 0.9;
        pm.position.y += 3 + Math.sin(this._time * 2.5 + i) * 0.7;
      } else {
        // spark
        pm.scale.setScalar((p.size || 2) * 0.06);
        pm.material.color.setHSL(0.1 + (p.x * 0.07 % 0.15), 0.9, 0.75);
        pm.material.opacity = a;
      }
    }
    // Hide unused pool slots
    for (let i = pi; i < this._pool.length; i++) this._pool[i].visible = false;

    // ── Mimic event silhouettes ───────────────────────────────────────────
    let mi = 0;
    for (let i = 0; i < sim.boops.length && mi < this._mimicSprites.length; i++) {
      const b = sim.boops[i];
      if (!b || b.hiddenState !== 'MIMIC_READY') continue;
      const age = b.hiddenStateAge || 0;
      const fade = age < 0.22 ? 1 : age < 0.48 ? 1 - (age - 0.22) / 0.26 : Math.max(0, 0.18 - (age - 0.48) * 0.95);
      if (fade <= 0) continue;

      const sprite = this._mimicSprites[mi++];
      const wx = (b.x - W / 2) * TILE;
      const wz = (b.y - H / 2) * TILE;
      const wy = terrain.elevAt(b.x, b.y) * HEIGHT_SCALE + 1.4 + Math.sin(age * 18) * 0.08;
      const stretch = 1.1 + age * 1.7;

      sprite.visible = true;
      sprite.position.set(wx, wy, wz);
      sprite.scale.set(2.4 * stretch, 5.4 * stretch, 1);
      sprite.material.opacity = fade * 0.95;
      sprite.material.rotation = Math.sin(age * 16) * 0.1;
    }
    for (let i = mi; i < this._mimicSprites.length; i++) this._mimicSprites[i].visible = false;

    // ── UFO ────────────────────────────────────────────────────────────────
    const uw = sim.weather;
    if (uw.ufo > 0.01) {
      const ufoTx = uw.ufoX || sim.world.w / 2;
      const ufoTy = uw.ufoY || sim.world.h / 2;
      const elev  = terrain.elevAt(ufoTx, ufoTy);
      const ux = (ufoTx - W / 2) * TILE;
      const uy = elev * HEIGHT_SCALE + 8 + (ufoTy - (uw.ufoY || ufoTy)) * TILE * 0; // base height
      const uz = (ufoTy - H / 2) * TILE;

      this.ufo.visible = true;
      this.ufo.position.set(ux, uy, uz);
      this.ufo.rotation.y = this._time * 0.6; // slow spin

      // Animate rim lights
      for (let i = 0; i < this.ufo._rimLights.length; i++) {
        const rl = this.ufo._rimLights[i];
        if (rl.material) {
          rl.material.opacity = 0.6 + 0.4 * Math.sin(this._time * 4 + rl._phase);
        }
      }

      // Undercarriage light
      this.ufo._uLight.intensity = uw.ufo * 1.5;

      // Tractor beam
      const beamActive = (uw.beam || 0) > 0.01;
      this.ufo._beam.visible = beamActive;
      if (beamActive) {
        this.ufo._beamMat.opacity = 0.12 + 0.08 * Math.sin(this._time * 6);
        this.ufo._beamMat.color.setHSL(0.45, 1, 0.6 + 0.1 * Math.sin(this._time * 8));

        // Scan-rings drop along the beam length: y in [-6, 0] over a 1.4s loop
        // (the beam cone sits at local y=-3.2, height 6, so the cone bottom is
        // at y=-6.2 in UFO local space). Radius opens linearly with descent —
        // matches the cone's widening from r≈0 at apex to r=0.5 at base.
        const T = 1.4;
        const phase = (this._time % T) / T;
        for (let s = 0; s < this.ufo._scanRings.length; s++) {
          const sr = this.ufo._scanRings[s].ring;
          const sm = this.ufo._scanRings[s].mat;
          const p  = (phase + sr._phase) % 1; // 0 = apex, 1 = bottom
          const y  = -0.2 - p * 6.0;
          const r  = 0.04 + p * 0.5;
          sr.position.set(0, y, 0);
          sr.scale.setScalar(r / 0.35); // torus base radius is 0.35
          sm.opacity = 0.6 * (1 - p) * (uw.beam || 1);
          sr.visible = true;
        }
      } else {
        for (const s of this.ufo._scanRings) s.ring.visible = false;
      }
    } else {
      this.ufo.visible = false;
    }

    // ── Aurora ─────────────────────────────────────────────────────────────
    this._auroraMat.opacity = uw.aurora * 0.12;

    // ── Speech bubbles ─────────────────────────────────────────────────────
    const bubbles = sim.bubbles;
    const _v = new THREE.Vector3();
    let bi = 0;

    for (let i = 0; i < bubbles.length; i++) {
      const bub = bubbles[i];
      if (!bub.b || bub.b.dead) continue;

      const b = bub.b;
      const bx = (b.x - W / 2) * TILE;
      const bz = (b.y - H / 2) * TILE;
      const by = terrain.elevAt(b.x, b.y) * HEIGHT_SCALE + 2.2;

      _v.set(bx, by, bz).project(this.camera);
      if (_v.z > 1) continue; // behind camera

      const sx = ( _v.x + 1) / 2 * window.innerWidth;
      const sy = (-_v.y + 1) / 2 * window.innerHeight;

      const a = bub.t < 0.2 ? bub.t / 0.2
              : bub.t > bub.life - 0.4 ? (bub.life - bub.t) / 0.4 : 1;

      const el = this._getOrCreateBubbleEl(bi++);
      el.textContent = bub.text;
      el.style.left    = sx + 'px';
      el.style.top     = sy + 'px';
      el.style.opacity = Math.max(0, Math.min(1, a)).toFixed(2);
    }

    // Hide unused bubble elements
    for (let i = bi; i < this._bubbleEls.length; i++) {
      this._bubbleEls[i].style.opacity = '0';
    }

    // ── Glass finale overlay ───────────────────────────────────────────────
    const crack = sim.glassCrack || 0;
    const pulse = sim.glassPulse || 0;
    if (crack > 0.01) {
      this._glassOverlay.style.opacity = Math.min(0.52, crack * 0.24 + pulse * 0.08).toFixed(2);
      this._glassOverlay.style.transform = pulse > 0.02
        ? `translate(${Math.sin(this._time * 2.6) * 0.45}px, ${Math.cos(this._time * 2.1) * 0.45}px)`
        : 'translate(0,0)';
    } else {
      this._glassOverlay.style.opacity = '0';
      this._glassOverlay.style.transform = 'translate(0,0)';
    }
  }

  dispose() {
    this._pool.forEach(m => { this.scene.remove(m); m.material.dispose(); });
    this.scene.remove(this.ufo, this._auroraPlane);
    this._bubbleContainer.remove();
    this._mimicSprites.forEach(m => { this.scene.remove(m); m.material.dispose(); });
    if (this._mimicTex) this._mimicTex.dispose();
    this._glassOverlay.remove();
  }
}
