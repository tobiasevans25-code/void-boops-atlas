/**
 * Boops3D — instanced rendering of all Boops, cute stylised forms per evolution.
 *
 * LOD: two tiers, partitioned per-frame by camera distance.
 *   ≥ 40u  → FAR: a single colored sphere InstancedMesh (cheap, reads as a dot).
 *   < 40u  → NEAR: one InstancedMesh PER evolution stage (4 total), each a cute
 *            merged-geometry character (blob / sprout / folk / chibi-human).
 * Draw calls ≤ 5 regardless of population.
 *
 * Color: every character part bakes a GRAYSCALE vertex color (body = white,
 * eyes = near-black, limbs = light gray). The per-instance `instanceColor`
 * (the Boop's HSL hue) multiplies the vertex color in the shader, so the whole
 * creature takes the Boop's pastel hue while the eyes stay dark — a coherent,
 * cute monochrome look with a readable face. (Three multiplies
 * material.color × instanceColor × vertexColor.)
 *
 * Faces point at the camera (near tier) so the eyes are always visible.
 *
 * God halo / blessing rings / return-from-abduction glow are additive sprites,
 * unchanged from before.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TILE, HEIGHT_SCALE } from './terrain3d.js';

const _dummy = new THREE.Object3D();
const _col   = new THREE.Color();
const _routineCol = new THREE.Color();

// Evolution-stage scale + how far the body center sits above the feet, so each
// form's feet rest on the ground regardless of how tall it is.
const EVO_SCALE = [0.78, 0.92, 1.06, 1.20];
const EVO_LIFT  = [0.46, 0.52, 0.66, 0.66];

const FAR_DIST   = 40; // camera distance beyond which a Boop renders as a sphere
// Below this, switch from NEAR (single merged geo) to CLOSE (extra detail mesh:
// higher segment counts on the body parts, plus blink + arm-sway animation).
// The "more I zoom, the better the quality" model: three tiers stacked by camD.
const CLOSE_DIST = 12;

// Baked grayscale part colors (tinted by instanceColor at draw time)
const C_BODY = 0xffffff; // takes full hue
const C_EYE  = 0x0a0a14; // near-black → dark eyes under any hue
const C_LIMB = 0xd2d2d2; // slightly shaded limbs
const C_DARK = 0xb8b8b8; // legs / nub

/** Bake a single flat vertex color onto a geometry. */
function paint(geo, hex) {
  const c = new THREE.Color(hex);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i*3] = c.r; arr[i*3+1] = c.g; arr[i*3+2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

function addFakeSubsurface(material, opts) {
  const sssColor = new THREE.Color(opts.sssColor || 0xffd9cc);
  const sssStrength = opts.sssStrength != null ? opts.sssStrength : 0.1;
  const sssPower = opts.sssPower != null ? opts.sssPower : 2.2;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSSSColor = { value: sssColor };
    shader.uniforms.uSSSStrength = { value: sssStrength };
    shader.uniforms.uSSSPower = { value: sssPower };
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <output_fragment>',
      [
        'float sssWrap = 1.0 - clamp(dot(normalize(vViewPosition), normalize(normal)), 0.0, 1.0);',
        'float sssGlow = pow(sssWrap, uSSSPower);',
        'outgoingLight += uSSSColor * (sssGlow * uSSSStrength);',
        '#include <output_fragment>',
      ].join('\n')
    );
  };
  material.customProgramCacheKey = () => [
    'boops-sss',
    sssColor.getHexString(),
    sssStrength.toFixed(3),
    sssPower.toFixed(3),
  ].join('-');
  material.needsUpdate = true;
}

function makeBoopMaterial(opts) {
  const material = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    color: 0xffffff,
    roughness: opts.roughness != null ? opts.roughness : 0.6,
    metalness: 0.0,
    clearcoat: opts.clearcoat != null ? opts.clearcoat : 0.16,
    clearcoatRoughness: opts.clearcoatRoughness != null ? opts.clearcoatRoughness : 0.45,
    sheen: opts.sheen != null ? opts.sheen : 0.28,
    sheenColor: new THREE.Color(opts.sheenColor || 0xffe9df),
    sheenRoughness: opts.sheenRoughness != null ? opts.sheenRoughness : 0.85,
    specularIntensity: opts.specularIntensity != null ? opts.specularIntensity : 0.42,
    specularColor: new THREE.Color(opts.specularColor || 0xffffff),
    envMapIntensity: opts.envMapIntensity != null ? opts.envMapIntensity : 1.05,
  });
  addFakeSubsurface(material, {
    sssColor: opts.sssColor || 0xffd6c8,
    sssStrength: opts.sssStrength != null ? opts.sssStrength : 0.09,
    sssPower: opts.sssPower != null ? opts.sssPower : 2.25,
  });
  return material;
}

/**
 * Build a cute character geometry for one evolution stage. Parts are primitive
 * geometries, positioned, vertex-colored, and merged into one BufferGeometry so
 * the whole stage draws in a single instanced call. Origin ≈ body center;
 * feet sit near y = −EVO_LIFT[evo].
 */
function buildEvoGeo(evo) {
  const parts = [];
  const add = (geo, hex) => parts.push(paint(geo, hex));
  const eye = (x, y, z, r) => {
    const g = new THREE.SphereGeometry(r || 0.08, 8, 6);
    g.translate(x, y, z);
    add(g, C_EYE);
  };
  // Small dark mouth (flattened sphere) — a touch of expressiveness.
  const mouth = (x, y, z, w) => {
    const g = new THREE.SphereGeometry(w || 0.05, 8, 6);
    g.scale(1.3, 0.55, 0.6);
    g.translate(x, y, z);
    add(g, C_EYE);
  };

  if (evo === 0) {
    // Boop — round squashed blob with two big eyes
    const body = new THREE.SphereGeometry(0.5, 18, 14); body.scale(1, 0.9, 1);
    add(body, C_BODY);
    eye(-0.17, 0.12, 0.42, 0.095); eye(0.17, 0.12, 0.42, 0.095);
    mouth(0, -0.06, 0.47, 0.06);

  } else if (evo === 1) {
    // Sprout — blob with little stub legs and a sprout nub on top
    const body = new THREE.SphereGeometry(0.46, 18, 14); body.scale(1, 0.95, 1); body.translate(0, 0.06, 0);
    add(body, C_BODY);
    eye(-0.15, 0.17, 0.4, 0.088); eye(0.15, 0.17, 0.4, 0.088);
    mouth(0, 0.0, 0.45, 0.055);
    const lL = new THREE.CylinderGeometry(0.075, 0.075, 0.2, 6); lL.translate(-0.16, -0.46, 0.03); add(lL, C_LIMB);
    const lR = new THREE.CylinderGeometry(0.075, 0.075, 0.2, 6); lR.translate(0.16, -0.46, 0.03); add(lR, C_LIMB);
    const nub = new THREE.ConeGeometry(0.09, 0.2, 8); nub.translate(0, 0.58, 0); add(nub, C_DARK);

  } else if (evo === 2) {
    // Folk — upright ovoid body, head, stubby arms + legs
    const body = new THREE.SphereGeometry(0.4, 18, 14); body.scale(0.95, 1.3, 0.95); body.translate(0, 0.05, 0);
    add(body, C_BODY);
    const head = new THREE.SphereGeometry(0.27, 18, 14); head.translate(0, 0.66, 0); add(head, C_BODY);
    eye(-0.1, 0.7, 0.23, 0.062); eye(0.1, 0.7, 0.23, 0.062);
    mouth(0, 0.58, 0.25, 0.045);
    const aL = new THREE.CapsuleGeometry(0.06, 0.24, 3, 6); aL.rotateZ(0.32); aL.translate(-0.33, 0.18, 0); add(aL, C_LIMB);
    const aR = new THREE.CapsuleGeometry(0.06, 0.24, 3, 6); aR.rotateZ(-0.32); aR.translate(0.33, 0.18, 0); add(aR, C_LIMB);
    const lL = new THREE.CylinderGeometry(0.08, 0.08, 0.28, 6); lL.translate(-0.14, -0.5, 0); add(lL, C_DARK);
    const lR = new THREE.CylinderGeometry(0.08, 0.08, 0.28, 6); lR.translate(0.14, -0.5, 0); add(lR, C_DARK);

  } else {
    // Human — chibi: big head, rounded torso, slim arms + legs
    const head = new THREE.SphereGeometry(0.3, 18, 14); head.translate(0, 0.74, 0); add(head, C_BODY);
    eye(-0.11, 0.78, 0.26, 0.062); eye(0.11, 0.78, 0.26, 0.062);
    mouth(0, 0.66, 0.28, 0.05);
    const torso = new THREE.CapsuleGeometry(0.22, 0.42, 5, 10); torso.translate(0, 0.24, 0); add(torso, C_BODY);
    const aL = new THREE.CapsuleGeometry(0.07, 0.34, 3, 6); aL.rotateZ(0.28); aL.translate(-0.3, 0.26, 0); add(aL, C_LIMB);
    const aR = new THREE.CapsuleGeometry(0.07, 0.34, 3, 6); aR.rotateZ(-0.28); aR.translate(0.3, 0.26, 0); add(aR, C_LIMB);
    const lL = new THREE.CapsuleGeometry(0.085, 0.34, 3, 6); lL.translate(-0.13, -0.34, 0); add(lL, C_DARK);
    const lR = new THREE.CapsuleGeometry(0.085, 0.34, 3, 6); lR.translate(0.13, -0.34, 0); add(lR, C_DARK);
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach(p => p.dispose());
  return merged;
}

/**
 * CLOSE-tier geometry — higher segment counts + an extra white sparkle in each
 * eye. Same silhouette as NEAR so the swap is invisible to the player; the
 * difference reads as "sharper" rather than "different model." Used only when
 * the camera is within CLOSE_DIST units of the Boop.
 *
 * Cost note: extra triangles are paid once at boot (one merged geometry per
 * evo), then instanced like everything else — no per-frame extra work.
 */
function buildEvoGeoClose(evo) {
  const parts = [];
  const add = (geo, hex) => parts.push(paint(geo, hex));
  // High-res eye with a small white sparkle inset
  const eye = (x, y, z, r) => {
    const g = new THREE.SphereGeometry(r || 0.085, 14, 10);
    g.translate(x, y, z); add(g, C_EYE);
    // Sparkle — a tiny white sphere offset toward the upper-front of each eye
    const s = new THREE.SphereGeometry((r || 0.085) * 0.34, 8, 6);
    s.translate(x - (r || 0.085) * 0.28, y + (r || 0.085) * 0.3, z + (r || 0.085) * 0.55);
    add(s, 0xffffff);
  };
  const mouth = (x, y, z, w) => {
    const g = new THREE.SphereGeometry(w || 0.05, 12, 8);
    g.scale(1.3, 0.55, 0.6); g.translate(x, y, z); add(g, C_EYE);
  };
  if (evo === 0) {
    const body = new THREE.SphereGeometry(0.5, 28, 22); body.scale(1, 0.9, 1);
    add(body, C_BODY);
    eye(-0.17, 0.12, 0.42, 0.095); eye(0.17, 0.12, 0.42, 0.095);
    mouth(0, -0.06, 0.47, 0.06);
  } else if (evo === 1) {
    const body = new THREE.SphereGeometry(0.46, 28, 22); body.scale(1, 0.95, 1); body.translate(0, 0.06, 0);
    add(body, C_BODY);
    eye(-0.15, 0.17, 0.4, 0.088); eye(0.15, 0.17, 0.4, 0.088);
    mouth(0, 0.0, 0.45, 0.055);
    const lL = new THREE.CylinderGeometry(0.075, 0.075, 0.2, 10); lL.translate(-0.16, -0.46, 0.03); add(lL, C_LIMB);
    const lR = new THREE.CylinderGeometry(0.075, 0.075, 0.2, 10); lR.translate(0.16, -0.46, 0.03); add(lR, C_LIMB);
    const nub = new THREE.ConeGeometry(0.09, 0.2, 14); nub.translate(0, 0.58, 0); add(nub, C_DARK);
  } else if (evo === 2) {
    const body = new THREE.SphereGeometry(0.4, 28, 22); body.scale(0.95, 1.3, 0.95); body.translate(0, 0.05, 0);
    add(body, C_BODY);
    const head = new THREE.SphereGeometry(0.27, 28, 22); head.translate(0, 0.66, 0); add(head, C_BODY);
    eye(-0.1, 0.7, 0.23, 0.062); eye(0.1, 0.7, 0.23, 0.062);
    mouth(0, 0.58, 0.25, 0.045);
    const aL = new THREE.CapsuleGeometry(0.06, 0.24, 6, 12); aL.rotateZ(0.32); aL.translate(-0.33, 0.18, 0); add(aL, C_LIMB);
    const aR = new THREE.CapsuleGeometry(0.06, 0.24, 6, 12); aR.rotateZ(-0.32); aR.translate(0.33, 0.18, 0); add(aR, C_LIMB);
    const lL = new THREE.CylinderGeometry(0.08, 0.08, 0.28, 10); lL.translate(-0.14, -0.5, 0); add(lL, C_DARK);
    const lR = new THREE.CylinderGeometry(0.08, 0.08, 0.28, 10); lR.translate(0.14, -0.5, 0); add(lR, C_DARK);
  } else {
    const head = new THREE.SphereGeometry(0.3, 28, 22); head.translate(0, 0.74, 0); add(head, C_BODY);
    eye(-0.11, 0.78, 0.26, 0.062); eye(0.11, 0.78, 0.26, 0.062);
    mouth(0, 0.66, 0.28, 0.05);
    const torso = new THREE.CapsuleGeometry(0.22, 0.42, 8, 18); torso.translate(0, 0.24, 0); add(torso, C_BODY);
    const aL = new THREE.CapsuleGeometry(0.07, 0.34, 6, 12); aL.rotateZ(0.28); aL.translate(-0.3, 0.26, 0); add(aL, C_LIMB);
    const aR = new THREE.CapsuleGeometry(0.07, 0.34, 6, 12); aR.rotateZ(-0.28); aR.translate(0.3, 0.26, 0); add(aR, C_LIMB);
    const lL = new THREE.CapsuleGeometry(0.085, 0.34, 6, 12); lL.translate(-0.13, -0.34, 0); add(lL, C_DARK);
    const lR = new THREE.CapsuleGeometry(0.085, 0.34, 6, 12); lR.translate(0.13, -0.34, 0); add(lR, C_DARK);
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach(p => p.dispose());
  return merged;
}

function makeNearMesh(geo, maxCount, opts = {}) {
  const mat = makeBoopMaterial(opts);
  const mesh = new THREE.InstancedMesh(geo, mat, maxCount);
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  mesh.count = 0;
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(maxCount * 3), 3);
  return mesh;
}

function makeFarMesh(maxCount) {
  const geo = new THREE.SphereGeometry(0.4, 8, 6);
  const mat = makeBoopMaterial({
    roughness: 0.78,
    clearcoat: 0.08,
    clearcoatRoughness: 0.6,
    sheen: 0.16,
    sheenRoughness: 0.92,
    specularIntensity: 0.32,
    envMapIntensity: 0.95,
    sssStrength: 0.04,
    sssPower: 2.0,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, maxCount);
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  mesh.count = 0;
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(maxCount * 3), 3);
  return mesh;
}

/** Additive sprite ring for god aura + return glow. */
function makeAuraSprite(color, size) {
  const geo = new THREE.RingGeometry(size * 0.7, size, 24);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.5, side: THREE.DoubleSide,
    depthWrite: false, blending: THREE.AdditiveBlending,
  });
  return new THREE.Mesh(geo, mat);
}

export class Boops3D {
  constructor(scene, sky, maxPop) {
    this.scene  = scene;
    this.sky    = sky;
    this.maxPop = maxPop;

    // FAR tier: one sphere mesh for all distant Boops
    this.far = makeFarMesh(maxPop);

    // NEAR tier: one cute mesh per evolution stage
    this.nearByEvo = [0, 1, 2, 3].map(evo => makeNearMesh(buildEvoGeo(evo), maxPop, {
      roughness: 0.62,
      clearcoat: 0.16,
      clearcoatRoughness: 0.5,
      sheen: 0.26,
      sheenRoughness: 0.86,
      specularIntensity: 0.45,
      envMapIntensity: 1.0,
      sssStrength: 0.08,
    }));

    // CLOSE tier: same per-evo, but higher-res geometry + sparkle eyes.
    // Capacity is capped — only Boops within CLOSE_DIST of the camera ever land
    // here, and the camera can only physically see a few at once. 32 per evo is
    // generous for "the user looked at a cluster of village people."
    const CLOSE_CAP = 32;
    this.closeByEvo = [0, 1, 2, 3].map(evo => makeNearMesh(buildEvoGeoClose(evo), CLOSE_CAP, {
      roughness: 0.52,
      clearcoat: 0.22,
      clearcoatRoughness: 0.42,
      sheen: 0.34,
      sheenRoughness: 0.78,
      specularIntensity: 0.5,
      envMapIntensity: 1.1,
      sssStrength: 0.12,
      sssPower: 2.4,
    }));

    scene.add(this.far, ...this.nearByEvo, ...this.closeByEvo);

    // God halo ring (additive)
    this.godRing = makeAuraSprite(0xffd060, 1.8);
    this.godRing.visible = false;
    scene.add(this.godRing);

    // Blessing shockwave rings
    this.blessRings = [];
    for (let i = 0; i < 6; i++) {
      const ring = makeAuraSprite(0xffd060, 1);
      ring.visible = false;
      ring._t = 0;
      scene.add(ring);
      this.blessRings.push(ring);
    }

    // Returned-Boop glow rings (cyan)
    this.returnRings = [];
    for (let i = 0; i < 8; i++) {
      const ring = makeAuraSprite(0x80ffe8, 0.9);
      ring.visible = false;
      scene.add(ring);
      this.returnRings.push(ring);
    }

    this._time = 0;
    this._alpha = 0;
  }

  /**
   * Update all instance matrices + colors each frame.
   * Called from engine.js after each render step with interpolation alpha.
   */
  update(boops, terrain, camera, sim, dt) {
    this._time += dt || 0.016;
    const camPos = camera.position;
    const W = terrain.W, H = terrain.H;

    let fi = 0;                 // far instance counter
    const ni = [0, 0, 0, 0];    // near instance counter per evo
    const ci = [0, 0, 0, 0];    // close instance counter per evo (CLOSE_DIST tier)
    let godFound = false;
    let ri = 0;                 // return-ring index

    // CLOSE capacity per mesh — read once, since all four close meshes share it
    const closeCap = this.closeByEvo[0].instanceMatrix.array.length / 16;

    for (let i = 0; i < boops.length; i++) {
      const b = boops[i];
      const evo = b.evo || 0;

      // Interpolated position (same alpha used by 2D render)
      const bx = b.px != null ? b.px + (b.x - b.px) * this._alpha : b.x;
      const by = b.py != null ? b.py + (b.y - b.py) * this._alpha : b.y;

      const elev = terrain.elevAt(bx, by);
      const sc   = EVO_SCALE[evo];
      const wx   = (bx - W / 2) * TILE;
      const wz   = (by - H / 2) * TILE;
      // gentle cute bob
      const bob  = Math.sin(b.bob || 0) * 0.05 * sc;
      const wy   = elev * HEIGHT_SCALE + EVO_LIFT[evo] * sc + bob;
      const mimic = b.hiddenState === "MIMIC_READY";
      const mimicAge = b.hiddenStateAge || 0;
      const mimicFade = mimic
        ? Math.max(0, mimicAge < 0.22 ? 1 : mimicAge < 0.48 ? 1 - (mimicAge - 0.22) / 0.26 : 0.18 - (mimicAge - 0.48) * 0.95)
        : 1;

      const camD = Math.hypot(camPos.x - wx, camPos.y - wy, camPos.z - wz);

      _col.setHSL((b.hue || 200) / 360, (b.sat || 55) / 100, (b.light || 68) / 100);
      if (mimic) {
        _col.setHSL((b.hue || 200) / 360, 0.16, 0.94);
      } else if (b.routineTag === 'watch') {
        _routineCol.setHex(0xdce8ff); _col.lerp(_routineCol, 0.22);
      } else if (b.routineTag === 'comfort') {
        _routineCol.setHex(0xffe0c2); _col.lerp(_routineCol, 0.18);
      } else if (b.routineTag === 'argue') {
        _routineCol.setHex(0xff8f8f); _col.lerp(_routineCol, 0.24);
      } else if (b.routineTag === 'sleep') {
        _routineCol.setHex(0xb8c0d6); _col.lerp(_routineCol, 0.28);
      } else if (b.routineTag === 'repair') {
        _routineCol.setHex(0xc9d7cf); _col.lerp(_routineCol, 0.14);
      }

      _dummy.position.set(wx, wy, wz);
      _dummy.scale.setScalar(sc);

      if (camD >= FAR_DIST) {
        // Far: orientation irrelevant for a sphere
        _dummy.rotation.set(0, 0, 0);
        if (mimic) {
          _dummy.scale.setScalar(sc * Math.max(0.03, mimicFade));
          _dummy.rotation.z = Math.sin(mimicAge * 18) * 0.22;
        }
        _dummy.updateMatrix();
        this.far.setMatrixAt(fi, _dummy.matrix);
        this.far.instanceColor.setXYZ(fi, _col.r, _col.g, _col.b);
        fi++;
      } else if (camD < CLOSE_DIST && ci[evo] < closeCap) {
        // CLOSE: high-detail merged geometry + a stronger breathe animation
        // (so a still Boop visibly inhales/exhales), plus a slight head-bob
        // independent of walking speed. Reads as "alive" at conversational range.
        const yaw    = Math.atan2(camPos.x - wx, camPos.z - wz);
        const moving = Math.min(1, Math.hypot(b.vx || 0, b.vy || 0) / 2.2);
        const waddle = Math.sin(b.bob * 2) * moving * 0.19 + (mimic ? Math.sin(mimicAge * 20) * 0.18 : 0);
        // Idle breathe: sin at ~0.7 Hz, amplitude ≈ 3% — perceptible at <12u
        const breathe = 1 + Math.sin(this._time * 1.6 + (b.bob || 0) * 0.5) * 0.035;
        const squash  = breathe * (1 + Math.sin(b.bob * 2) * moving * 0.05);
        _dummy.rotation.set(0, yaw, waddle);
        if (mimic) {
          _dummy.rotation.z += Math.sin(mimicAge * 22) * 0.25;
          _dummy.scale.set(
            sc * (1.02 + mimicAge * 0.9) * mimicFade,
            sc * (1.6 + mimicAge * 1.8) * mimicFade,
            sc * (0.68 + mimicAge * 0.15) * mimicFade
          );
        } else if (b.routineTag === 'sleep') {
          _dummy.scale.set(sc * 1.18, sc * 0.72, sc * 1.18);
          _dummy.rotation.z += 0.16;
        } else if (b.routineTag === 'watch') {
          _dummy.scale.set(sc * 0.92, sc * 1.14, sc * 0.92);
          _dummy.rotation.z *= 0.25;
        } else if (b.routineTag === 'argue') {
          _dummy.scale.set(sc * (1.04 + moving * 0.08), sc * (0.98 + moving * 0.06), sc);
          _dummy.rotation.z += Math.sin(this._time * 7 + b.id) * 0.07;
        } else {
          _dummy.scale.set(sc * (2 - breathe), sc * squash, sc * (2 - breathe));
        }
        _dummy.updateMatrix();
        const mesh = this.closeByEvo[evo];
        const k = ci[evo]++;
        mesh.setMatrixAt(k, _dummy.matrix);
        mesh.instanceColor.setXYZ(k, _col.r, _col.g, _col.b);
      } else {
        // Near: face the camera so the cute face is always visible, and add a
        // little walking waddle (roll) + bounce scaled by how fast it's moving.
        const yaw = Math.atan2(camPos.x - wx, camPos.z - wz);
        const moving = Math.min(1, Math.hypot(b.vx || 0, b.vy || 0) / 2.2);
        const waddle = Math.sin(b.bob * 2) * moving * 0.17 + (mimic ? Math.sin(mimicAge * 18) * 0.22 : 0);
        _dummy.rotation.set(0, yaw, waddle);
        const squash = 1 + Math.sin(b.bob * 2) * moving * 0.05;
        if (mimic) {
          _dummy.rotation.z += Math.sin(mimicAge * 22) * 0.26;
          _dummy.scale.set(
            sc * (1.04 + mimicAge * 0.8) * mimicFade,
            sc * (1.55 + mimicAge * 1.7) * mimicFade,
            sc * (0.7 + mimicAge * 0.12) * mimicFade
          );
        } else if (b.routineTag === 'sleep') {
          _dummy.scale.set(sc * 1.14, sc * 0.76, sc * 1.14);
          _dummy.rotation.z += 0.12;
        } else if (b.routineTag === 'watch') {
          _dummy.scale.set(sc * 0.94, sc * 1.1, sc * 0.94);
          _dummy.rotation.z *= 0.2;
        } else if (b.routineTag === 'argue') {
          _dummy.scale.set(sc * 1.05, sc * (1 + moving * 0.08), sc);
          _dummy.rotation.z += Math.sin(this._time * 6.5 + b.id) * 0.06;
        } else {
          _dummy.scale.set(sc, sc * squash, sc);
        }
        _dummy.updateMatrix();
        _dummy.scale.setScalar(sc); // restore for any later use
        const mesh = this.nearByEvo[evo];
        const k = ni[evo]++;
        mesh.setMatrixAt(k, _dummy.matrix);
        mesh.instanceColor.setXYZ(k, _col.r, _col.g, _col.b);
      }

      // God halo + light
      if (b.god) {
        godFound = true;
        this.godRing.position.set(wx, wy + 0.1, wz);
        this.godRing.visible = true;
        const pulse = 1 + 0.15 * Math.sin(this._time * 2.2);
        this.godRing.scale.setScalar(pulse * sc * 1.4);
        this.godRing.material.opacity = 0.35 + 0.2 * Math.sin(this._time * 2.2);
        if (this.sky.godLight) {
          this.sky.godLight.position.set(wx, wy + 2.5, wz);
          this.sky.godLight.intensity = 1.8 + 0.6 * Math.sin(this._time * 2.2);
        }
      }

      // Return glow for abduction-returned Boops
      if (b.returned && b.returnGlow > 0 && ri < this.returnRings.length) {
        const ring = this.returnRings[ri++];
        ring.visible = true;
        ring.position.set(wx, wy, wz);
        ring.material.opacity = Math.min(0.7, b.returnGlow / 4);
        ring.scale.setScalar(1.4 * sc);
      }
    }

    if (!godFound) {
      this.godRing.visible = false;
      if (this.sky.godLight) this.sky.godLight.intensity = 0;
    }

    for (let i = ri; i < this.returnRings.length; i++) this.returnRings[i].visible = false;

    // Blessing rings from sim.shockwaves
    let bri = 0;
    for (let i = 0; i < sim.shockwaves.length && bri < this.blessRings.length; i++) {
      const sw = sim.shockwaves[i];
      if (!sw.holy) continue;
      const ring = this.blessRings[bri++];
      ring.visible = true;
      const swx = (sw.x - W / 2) * TILE;
      const swy = terrain.elevAt(sw.x, sw.y) * HEIGHT_SCALE + 0.2;
      const swz = (sw.y - H / 2) * TILE;
      ring.position.set(swx, swy, swz);
      const t = sw.t || 0;
      ring.scale.setScalar(3 + t * 14);
      ring.material.opacity = Math.max(0, 0.7 * (1 - t));
    }
    for (let i = bri; i < this.blessRings.length; i++) this.blessRings[i].visible = false;

    // Commit far tier
    this.far.count = fi;
    this.far.instanceMatrix.needsUpdate = fi > 0;
    this.far.instanceColor.needsUpdate  = fi > 0;

    // Commit near tiers
    for (let e = 0; e < 4; e++) {
      const mesh = this.nearByEvo[e];
      mesh.count = ni[e];
      mesh.instanceMatrix.needsUpdate = ni[e] > 0;
      mesh.instanceColor.needsUpdate  = ni[e] > 0;
    }

    // Commit CLOSE tiers
    for (let e = 0; e < 4; e++) {
      const mesh = this.closeByEvo[e];
      mesh.count = ci[e];
      mesh.instanceMatrix.needsUpdate = ci[e] > 0;
      mesh.instanceColor.needsUpdate  = ci[e] > 0;
    }
  }

  setAlpha(alpha) { this._alpha = alpha; }

  dispose() {
    [this.far, ...this.nearByEvo, ...this.closeByEvo].forEach(m => {
      m.geometry.dispose();
      m.material.dispose();
      this.scene.remove(m);
    });
    this.scene.remove(this.godRing, ...this.blessRings, ...this.returnRings);
  }
}
