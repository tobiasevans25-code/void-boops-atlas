/**
 * Sky3D — sun directional light, hemisphere ambient, exponential fog,
 * and a gradient background that shifts through a full day/night palette.
 *
 * Sun orbit: circular arc in the YZ plane (tilted 15° off-axis for variety),
 * radius 180 units. Highest at noon (timeOfDay=0.5), below horizon at night.
 * Shadow map: 2048² PCFSoft, orthographic frustum covers the full island.
 *
 * Light attenuation:
 *   point lights (fireflies, blessing) use decay=2 (physically-based inverse-
 *   square law, see Three.js PointLight docs / PBRT-v4 §12.1).
 *
 * Fog: THREE.FogExp2 (exponential) — denser at night, lighter at noon.
 *   Equation: factor = e^(-density * distance²)  (OpenGL red book, §6.4)
 */

import * as THREE from 'three';

// Key sky colors for each time of day
const SKY = {
  night: new THREE.Color(0x050812),
  dawn:  new THREE.Color(0xd4601a),
  day:   new THREE.Color(0x6ca8e0),
  dusk:  new THREE.Color(0xc04420),
  eve:   new THREE.Color(0x1a1040),
};

const SUN_COLOR = {
  night: new THREE.Color(0x080820),
  dawn:  new THREE.Color(0xff9944),
  day:   new THREE.Color(0xfff4e0),
  dusk:  new THREE.Color(0xff6622),
  eve:   new THREE.Color(0x202060),
};

function lerp3(ca, cb, t) {
  return ca.clone().lerp(cb, Math.max(0, Math.min(1, t)));
}

function skyColorAt(tod) {
  // tod in [0, 1]: 0/1=midnight, 0.25=dawn, 0.5=noon, 0.75=dusk
  if (tod < 0.05)  return lerp3(SKY.night, SKY.dawn, tod / 0.05);
  if (tod < 0.15)  return lerp3(SKY.dawn,  SKY.day,  (tod-0.05)/0.10);
  if (tod < 0.65)  return SKY.day.clone();
  if (tod < 0.75)  return lerp3(SKY.day,  SKY.dusk,  (tod-0.65)/0.10);
  if (tod < 0.85)  return lerp3(SKY.dusk,  SKY.eve,  (tod-0.75)/0.10);
  if (tod < 0.95)  return lerp3(SKY.eve,  SKY.night, (tod-0.85)/0.10);
  return SKY.night.clone();
}

function sunColorAt(tod) {
  if (tod < 0.05)  return SUN_COLOR.night.clone();
  if (tod < 0.15)  return lerp3(SUN_COLOR.dawn, SUN_COLOR.day, (tod-0.05)/0.10);
  if (tod < 0.65)  return SUN_COLOR.day.clone();
  if (tod < 0.75)  return lerp3(SUN_COLOR.day,  SUN_COLOR.dusk, (tod-0.65)/0.10);
  if (tod < 0.85)  return SUN_COLOR.dusk.clone();
  return SUN_COLOR.night.clone();
}

// ── Procedural textures (generated once, no external assets) ──────────────────

/** Radial gradient sprite texture from [offset, cssColor] stops. */
function makeRadialTexture(stops, size) {
  size = size || 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(size/2, size/2, 0, size/2, size/2, size/2);
  for (const [off, col] of stops) g.addColorStop(off, col);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A pale, cratered moon disc on a transparent background. */
function makeMoonTexture(size) {
  size = size || 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  const cx = size/2, cy = size/2, R = size/2 - 2;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI*2);
  ctx.clip();

  // Base disc, softly lit from the upper-left
  const g = ctx.createRadialGradient(cx - R*0.3, cy - R*0.3, R*0.1, cx, cy, R*1.05);
  g.addColorStop(0,   '#f6f4ec');
  g.addColorStop(0.65,'#dcdacf');
  g.addColorStop(1,   '#b6b4a8');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // Craters — soft darker discs
  const craters = [
    [0.36,0.30,0.11],[0.62,0.46,0.15],[0.47,0.66,0.085],
    [0.30,0.58,0.06],[0.71,0.71,0.05],[0.55,0.21,0.055],[0.40,0.44,0.045],
  ];
  for (const [fx, fy, fr] of craters) {
    const ccx = fx*size, ccy = fy*size, cr = fr*size;
    const cg = ctx.createRadialGradient(ccx, ccy, 0, ccx, ccy, cr);
    cg.addColorStop(0,   'rgba(140,138,128,0.55)');
    cg.addColorStop(0.7, 'rgba(165,163,153,0.22)');
    cg.addColorStop(1,   'rgba(190,188,178,0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(ccx, ccy, cr, 0, Math.PI*2);
    ctx.fill();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Uniform-on-sphere star positions with subtle color variety. */
function makeStarfield(count, radius) {
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    // Uniform sphere sampling (Marsaglia, 1972)
    const u = Math.random(), v = Math.random();
    const theta = 2 * Math.PI * u;
    const phi   = Math.acos(2 * v - 1);
    const r = radius * (0.92 + Math.random() * 0.08);
    pos[i*3+0] = r * Math.sin(phi) * Math.cos(theta);
    pos[i*3+1] = r * Math.cos(phi);
    pos[i*3+2] = r * Math.sin(phi) * Math.sin(theta);

    // Mostly white; a few warm and cool stars
    const t = Math.random();
    if      (t < 0.12) c.setHSL(0.08, 0.55, 0.82); // warm amber
    else if (t < 0.26) c.setHSL(0.60, 0.45, 0.85); // cool blue
    else               c.setHSL(0.00, 0.00, 0.72 + Math.random()*0.28);
    col[i*3+0] = c.r; col[i*3+1] = c.g; col[i*3+2] = c.b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color',    new THREE.BufferAttribute(col, 3));
  return geo;
}

export class Sky3D {
  constructor(scene, renderer) {
    this.scene    = scene;
    this.renderer = renderer;

    // Directional sun with shadow map
    this.sun = new THREE.DirectionalLight(0xfff4e0, 1.5);
    this.sun.castShadow = true;
    const sc = this.sun.shadow.camera;
    sc.near = 1; sc.far = 400;
    sc.left = -80; sc.right = 80;
    sc.top = 70; sc.bottom = -70;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.normalBias = 0.02;
    this.sun.shadow.bias = -0.001;
    this.sun.shadow.type = THREE.PCFSoftShadowMap;
    scene.add(this.sun);
    scene.add(this.sun.target); // target stays at origin

    // Hemisphere ambient: sky color (top) + ground bounce (bottom)
    this.ambient = new THREE.HemisphereLight(0x9ec4f0, 0x5a6c38, 1.1);
    scene.add(this.ambient);

    // Subtle fill from opposite side of sun (prevents pure-black shadows)
    this.fill = new THREE.DirectionalLight(0x4060a0, 0.25);
    this.fill.position.set(-1, 0.5, -1).normalize().multiplyScalar(120);
    scene.add(this.fill);

    // Exponential fog: denser at night. density=0.005 is a good base.
    scene.fog = new THREE.FogExp2(0x050812, 0.006);

    // Moon (dim point light, sky-opposite of sun)
    this.moon = new THREE.PointLight(0x4466aa, 0.5, 300, 2);
    scene.add(this.moon);

    // Directional moonlight — the actual night key light (cool blue, no shadow
    // to save the budget; the sun owns the shadow map).
    this.moonLight = new THREE.DirectionalLight(0x8ea4d8, 0);
    scene.add(this.moonLight, this.moonLight.target);

    // God blessing aura — point light parked offscreen until needed
    this.godLight = new THREE.PointLight(0xffd060, 0, 20, 2);
    scene.add(this.godLight);

    // ── Visible sun: bright core sprite + warm additive glow ──
    const sunCoreTex = makeRadialTexture([
      [0, 'rgba(255,255,255,1)'], [0.28, 'rgba(255,250,228,0.95)'],
      [0.6, 'rgba(255,236,190,0.4)'], [1, 'rgba(255,222,160,0)'],
    ], 128);
    const sunGlowTex = makeRadialTexture([
      [0, 'rgba(255,240,200,0.85)'], [0.4, 'rgba(255,208,140,0.32)'],
      [1, 'rgba(255,178,100,0)'],
    ], 128);
    this.sunCore = new THREE.Sprite(new THREE.SpriteMaterial({
      map: sunCoreTex, color: 0xfff4d0, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, fog: false,
    }));
    this.sunCore.scale.setScalar(34);
    this.sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: sunGlowTex, color: 0xffdca0, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, fog: false,
    }));
    this.sunGlow.scale.setScalar(90);
    this.sunGroup = new THREE.Group();
    this.sunGroup.add(this.sunGlow, this.sunCore);
    scene.add(this.sunGroup);

    // ── Visible moon: cratered disc + soft cool halo ──
    const moonTex     = makeMoonTexture(256);
    const moonGlowTex = makeRadialTexture([
      [0, 'rgba(200,215,255,0.55)'], [0.5, 'rgba(170,190,240,0.16)'],
      [1, 'rgba(150,170,220,0)'],
    ], 128);
    this.moonSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: moonTex, transparent: true, depthWrite: false, depthTest: true, fog: false,
    }));
    this.moonSprite.scale.setScalar(28);
    this.moonGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: moonGlowTex, color: 0xbcd0ff, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, fog: false,
    }));
    this.moonGlow.scale.setScalar(58);
    this.moonGroup = new THREE.Group();
    this.moonGroup.add(this.moonGlow, this.moonSprite);
    scene.add(this.moonGroup);

    // ── Starfield: 1500 points on a sphere, fades in at night ──
    const starTex = makeRadialTexture([
      [0, 'rgba(255,255,255,1)'], [0.4, 'rgba(255,255,255,0.55)'], [1, 'rgba(255,255,255,0)'],
    ], 64);
    this._starMat = new THREE.PointsMaterial({
      size: 2.6, map: starTex, vertexColors: true, transparent: true, opacity: 0,
      depthWrite: false, depthTest: true, fog: false, sizeAttenuation: false,
      blending: THREE.AdditiveBlending,
    });
    this.starField = new THREE.Points(makeStarfield(1500, 440), this._starMat);
    this.starField.renderOrder = -1; // draw behind world geometry
    scene.add(this.starField);

    // ── Drifting clouds: clusters of soft white spheres, low-poly style ──
    this._cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 });
    this.clouds = [];
    for (let i = 0; i < 9; i++) {
      const g = new THREE.Group();
      const lobes = 3 + (i % 3);
      for (let j = 0; j < lobes; j++) {
        const s = new THREE.Mesh(new THREE.SphereGeometry(2.0 + ((i + j) % 3) * 0.9, 7, 6), this._cloudMat);
        s.position.set((j - lobes/2) * 2.4, ((i + j) % 2) * 0.8, ((i * j) % 3 - 1) * 1.6);
        s.scale.y = 0.55;
        g.add(s);
      }
      g.position.set((i / 9 - 0.5) * 200, 30 + (i % 4) * 5, ((i * 37) % 120) - 60);
      g.scale.setScalar(1.3 + (i % 3) * 0.6);
      scene.add(g);
      this.clouds.push({ group: g, sp: 1.3 + (i % 4) * 0.5 });
    }

    this._prevTod = -1;
  }

  update(sim, camera) {
    const tod = sim.timeOfDay;
    const daylight = sim.daylight; // [0,1], 0=midnight, 1=noon

    // Sky background
    const sky = skyColorAt(tod);
    this.scene.background = sky;
    this.scene.fog.color.copy(sky);

    // Fog density: denser at night for atmosphere
    this.scene.fog.density = 0.0045 + (1 - daylight) * 0.0045;

    // Sun position: circles the world in the XY plane (tilted slightly into Z)
    // At noon (tod=0.5), sun is highest (+Y). At midnight it's below horizon.
    // Full orbit: angle = 2π * tod, offset -π/2 so noon = peak.
    const sunAngle = tod * Math.PI * 2 - Math.PI / 2;
    const R = 180;
    this.sun.position.set(
      Math.cos(sunAngle) * R * 0.4,  // slight X variation
      Math.sin(sunAngle) * R,         // main height arc
      Math.cos(sunAngle) * R * 0.15  // slight Z tilt (aesthetic)
    );
    this.sun.intensity = Math.max(0, daylight * 1.8);
    this.sun.color.copy(sunColorAt(tod));

    // Moon is opposite the sun (point light is negligible at range; kept for glow)
    this.moon.position.set(-this.sun.position.x * 0.6, -this.sun.position.y * 0.5, -this.sun.position.z * 0.6);
    this.moon.intensity = Math.max(0, (1 - daylight) * 0.4);

    // Directional MOONLIGHT — the real night key light, from the moon's direction.
    // A point light at 100+ units with decay=2 contributes ~nothing, so we use a
    // directional light instead so Boops stay readable after dark.
    this.moonLight.position.copy(this.sun.position).multiplyScalar(-1);
    this.moonLight.intensity = Math.max(0, 1 - daylight) * 0.7;

    // Ambient hemisphere. By DAY it follows the sky color; at NIGHT it must NOT
    // collapse to the near-black night sky (that's what made Boops invisible) —
    // instead it floors to a soft moonlit blue so everything stays legible.
    const dayHemi   = skyColorAt(tod).multiplyScalar(0.9);
    const nightHemi = new THREE.Color(0x2c3858); // moonlit blue floor
    this.ambient.color.copy(nightHemi).lerp(dayHemi, daylight);
    this.ambient.groundColor.copy(new THREE.Color(0x222a3c)).lerp(new THREE.Color(0x3a4a28), daylight);
    this.ambient.intensity = 0.6 + daylight * 0.55;

    // God light position updated by boops3d; just update intensity here
    // (boops3d sets position each frame)

    // ── Celestial bodies follow the camera (skybox-style, never clipped) ──
    if (camera) {
      const camPos = camera.position;
      const sunDir = this.sun.position.clone().normalize();
      const CD = 420; // distance from camera to the sky bodies

      // Sun — visible while above horizon; warm tint, larger redder glow low down
      this.sunGroup.position.copy(camPos).addScaledVector(sunDir, CD);
      const sunVis = Math.max(0, Math.min(1, (sunDir.y + 0.06) / 0.18));
      const sunTint = sunColorAt(tod);
      this.sunCore.material.color.copy(sunTint).lerp(new THREE.Color(0xffffff), 0.45);
      this.sunCore.material.opacity = sunVis;
      this.sunGlow.material.color.copy(sunTint);
      this.sunGlow.material.opacity = sunVis * 0.75;
      const horizonGlow = 1 - Math.min(1, Math.abs(sunDir.y) / 0.4);
      this.sunGlow.scale.setScalar(78 + horizonGlow * 64);
      this.sunGroup.visible = sunVis > 0.001;

      // Moon — opposite the sun; visible at night
      const moonDir = sunDir.clone().negate();
      this.moonGroup.position.copy(camPos).addScaledVector(moonDir, CD);
      const moonVis = Math.max(0, Math.min(1, (moonDir.y + 0.06) / 0.18));
      this.moonSprite.material.opacity = moonVis;
      this.moonGlow.material.opacity = moonVis * 0.5;
      this.moonGroup.visible = moonVis > 0.001;

      // Stars — centered on camera, fade in only once the sky is dark
      // (full at daylight≈0.15, gone by daylight≈0.55)
      this.starField.position.copy(camPos);
      this._starMat.opacity = Math.max(0, Math.min(1, (0.55 - daylight) / 0.4));
    }

    // Clouds drift slowly across the world and dim at night.
    this._cloudMat.opacity = 0.35 + daylight * 0.55;
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      c.group.position.x += c.sp * 0.016;
      if (c.group.position.x > 110) c.group.position.x = -110;
    }

    this._prevTod = tod;
  }

  dispose() {
    this.scene.remove(this.sun, this.ambient, this.fill, this.moon, this.moonLight,
                      this.godLight, this.sunGroup, this.moonGroup, this.starField);
    this.clouds.forEach(c => this.scene.remove(c.group));
    this._cloudMat.dispose();
    this.sun.shadow.map && this.sun.shadow.map.dispose();
    this.starField.geometry.dispose();
    this._starMat.dispose();
    this.scene.fog = null;
  }
}
