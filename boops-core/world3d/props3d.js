/**
 * Props3D — instanced static world props: trees (trunks + canopies),
 * settlement nests, and night fireflies.
 *
 * Trees: two InstancedMesh objects — trunk (CylinderGeometry) and canopy
 * (SphereGeometry). Only rebuilds when world.treeCount changes by ≥1.
 * Stage-2 trees get a larger canopy; stage-1 saplings are smaller.
 *
 * Nests: box geometry per stage (3 stages → 3 color variants).
 * Rebuilt when world.nestCount changes.
 *
 * Fireflies: N PointLight + N sprite meshes that drift in screen space at
 * night. Capped at 14 lights (GPU budget). Each firefly follows a slow
 * sinusoidal path above the terrain.
 * PointLight decay=2 → physical inverse-square attenuation (Three.js docs §PointLight).
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TILE, HEIGHT_SCALE } from './terrain3d.js';

const _dummy = new THREE.Object3D();

const FIREFLY_COUNT = 14;

/**
 * Patch a Three.js material so its vertex shader adds a small wind-sway to the
 * top of each geometry it draws. Driven by a shared uTime uniform we push from
 * Props3D.update(). Sway falls off toward the base via smoothstep on position.y
 * so trunks/canopies/bushes don't slide off their ground anchor.
 *
 * Per-instance phase via `gl_InstanceID` (GLSL ES 3.00 / Three.js r155+ default)
 * de-syncs neighbours so a forest reads as wind, not a metronome.
 *
 * Math note (Δ amplitude):
 *   The horizontal displacement A·sin(ωt + φ) is bounded by ±A. For canopies
 *   we use A=0.08 (≈19% of the 0.42-radius sphere); for trunks A=0.05; for
 *   bushes A=0.04. Empirically this reads as breeze without "rubber tree."
 */
function addWindSway(material, opts) {
  const heightMin = opts.heightMin, heightMax = opts.heightMax;
  const amp = opts.amp, freq = opts.freq;
  const timeUniform = opts.timeUniform;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = timeUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>',
        '#include <common>\nuniform float uWindTime;')
      .replace('#include <begin_vertex>',
        '#include <begin_vertex>\n' +
        '#ifdef USE_INSTANCING\n' +
        '  float _phase = float(gl_InstanceID) * 0.4173;\n' +
        '#else\n' +
        '  float _phase = 0.0;\n' +
        '#endif\n' +
        '  float _h = smoothstep(' + heightMin.toFixed(3) + ', ' +
                                     heightMax.toFixed(3) + ', position.y);\n' +
        '  transformed.x += sin(uWindTime * ' + (freq * 1.0).toFixed(3) +
                          ' + _phase) * ' + amp.toFixed(3) + ' * _h;\n' +
        '  transformed.z += cos(uWindTime * ' + (freq * 0.85).toFixed(3) +
                          ' + _phase * 1.3) * ' + (amp * 0.78).toFixed(3) +
                          ' * _h;\n');
  };
  // Force a recompile if Three.js has cached a prior program for this material.
  material.needsUpdate = true;
}

const FIREFLY_COLORS = [0x80ff90, 0xa0ffb0, 0xc0ffe0, 0xb0ffd0];

// Bake a flat vertex color onto a geometry (so one instanced material can carry
// multi-colored buildings).
function paintGeo(geo, hex) {
  const c = new THREE.Color(hex);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i*3] = c.r; arr[i*3+1] = c.g; arr[i*3+2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

// A little house per settlement stage: thatch hut -> plaster house -> stone hall.
// Walls + a 4-sided pyramid roof + door (+ window/chimney on bigger stages),
// merged into one geometry. Base sits at y=0.
function buildHouseGeo(stage) {
  const D = [
    null,
    { w: 0.58, h: 0.46, roof: 0.30, wall: 0xc9a978, roofC: 0x6e4a2e, door: 0x3a2a1c },
    { w: 0.78, h: 0.62, roof: 0.42, wall: 0xe2d4b2, roofC: 0xb15a3c, door: 0x46301e },
    { w: 0.98, h: 0.82, roof: 0.54, wall: 0xc3baa4, roofC: 0x7a4636, door: 0x352519 },
  ][stage];
  const parts = [];
  const add = (g, hex) => parts.push(paintGeo(g, hex));

  const walls = new THREE.BoxGeometry(D.w, D.h, D.w); walls.translate(0, D.h/2, 0); add(walls, D.wall);
  // 4-sided pyramid roof with a slight eave overhang
  const roof = new THREE.ConeGeometry(D.w * 0.80, D.roof, 4); roof.rotateY(Math.PI/4);
  roof.translate(0, D.h + D.roof/2, 0); add(roof, D.roofC);
  const door = new THREE.BoxGeometry(D.w*0.28, D.h*0.55, 0.06); door.translate(0, D.h*0.275, D.w/2 + 0.01); add(door, D.door);
  if (stage >= 2) {
    const win = new THREE.BoxGeometry(D.w*0.2, D.h*0.22, 0.06); win.translate(D.w*0.26, D.h*0.55, D.w/2 + 0.01); add(win, 0x9fd2e0);
  }
  if (stage >= 3) {
    const chim = new THREE.BoxGeometry(0.12, 0.34, 0.12); chim.translate(D.w*0.3, D.h + D.roof*0.6, -D.w*0.2); add(chim, 0x6a5a4a);
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach(p => p.dispose());
  return merged;
}

export class Props3D {
  constructor(scene, world, terrain) {
    this.scene   = scene;
    this.world   = world;
    this.terrain = terrain;

    // Tree meshes — Phong for better ambient+specular response
    this._trunkMat  = new THREE.MeshPhongMaterial({ color: 0x7a5538, specular: 0x111111, shininess: 8 });
    this._canopyMat = new THREE.MeshPhongMaterial({ color: 0x4a9958, specular: 0x112211, shininess: 12,
                                                    emissive: 0x0a1a08 });
    this._trunkMesh  = null;
    this._canopyMesh = null;

    // Shared wind-time uniform. One JS object, referenced by every material's
    // patched shader; we mutate .value each frame so all foliage sways in sync.
    this._windTimeU = { value: 0 };
    // Canopies (sphere R≈0.42 centered): sway upper half strongly.
    addWindSway(this._canopyMat, { heightMin: -0.1, heightMax: 0.42, amp: 0.08, freq: 0.9,  timeUniform: this._windTimeU });
    // Trunks (cylinder, top at +0.275): sway crown gently, base stays put.
    addWindSway(this._trunkMat,  { heightMin: -0.275, heightMax: 0.275, amp: 0.05, freq: 0.9, timeUniform: this._windTimeU });

    // Settlement buildings (houses) — one shared material, one geometry per stage
    this._houseMat   = new THREE.MeshLambertMaterial({ vertexColors: true });
    this._houseGeos  = [buildHouseGeo(1), buildHouseGeo(2), buildHouseGeo(3)];
    this._nestMeshes = null;

    // Chimney smoke — a pool of soft puffs that rise from house roofs and fade.
    this._housePositions = []; // {x, y(apex), z} collected when buildings rebuild
    this._smokeMat  = new THREE.MeshLambertMaterial({ color: 0xdee1e6, transparent: true, opacity: 0.5, depthWrite: false });
    this._smokeMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 6, 5), this._smokeMat, 48);
    this._smokeMesh.castShadow = false;
    this._smokeMesh.count = 48;
    this.scene.add(this._smokeMesh);
    this._puffs = [];
    for (let i = 0; i < 48; i++) this._puffs.push({ active: false, x: 0, y: 0, z: 0, life: 0, maxLife: 1, size: 1, drift: 0 });

    // House roof apex heights per stage (walls + roof), for smoke origin
    this._houseApex = [0, 0.76, 1.04, 1.36];

    // Ground detail: scattered rocks + bushes (static per seed) and 3D flowers.
    // These use per-instance color (setColorAt) — NOT baked vertex colors — so
    // vertexColors must stay false or they'd multiply to black.
    this._rockMat   = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this._bushMat   = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this._flowerMat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x222018, emissiveIntensity: 0.35 });
    // Bushes sway too — radius 0.3, scaled y=0.7 so position.y ∈ [-0.21, 0.21].
    addWindSway(this._bushMat,   { heightMin: -0.05, heightMax: 0.21,  amp: 0.04, freq: 1.1,  timeUniform: this._windTimeU });
    // Mature flower blooms wobble subtly with the wind too (looks like grass swaying).
    addWindSway(this._flowerMat, { heightMin: -0.05, heightMax: 0.08,  amp: 0.03, freq: 1.3,  timeUniform: this._windTimeU });
    this._rockMesh   = null;
    this._bushMesh   = null;
    this._flowerMesh = null;
    this._lastSeed   = null;
    this._flowerCd   = 0;

    // Fireflies
    this._fireflies = [];
    this._buildFireflies();

    // Butterflies — daytime counterpart to fireflies. Pure sprite (no light
    // contribution) so they're free vs the firefly point-light budget.
    this._butterflies = [];
    this._buildButterflies();
    this._buildCinematicBox();

    this._lastTreeCount = -1;
    this._lastNestCount = -1;
    this._time = 0;
  }

  _buildCinematicBox() {
    const W = this.world.w, H = this.world.h;
    const halfX = (W / 2) * TILE;
    const halfZ = (H / 2) * TILE;
    const group = new THREE.Group();
    group.name = 'cinematic-observation-box';

    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xd7f4ff,
      transparent: true,
      opacity: 0.13,
      roughness: 0.2,
      metalness: 0,
      transmission: 0.18,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x111923, roughness: 0.72, metalness: 0.28 });
    const pathMat = new THREE.MeshStandardMaterial({ color: 0xd6d0b8, roughness: 0.86, metalness: 0.0, transparent: true, opacity: 0.58 });
    const platformMat = new THREE.MeshStandardMaterial({ color: 0x8e9da1, roughness: 0.7, metalness: 0.08, transparent: true, opacity: 0.34 });

    const addBox = (geo, mat, x, y, z) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      group.add(mesh);
      return mesh;
    };

    addBox(new THREE.BoxGeometry(0.18, 10, halfZ * 1.34), glassMat, -halfX * 0.64, 5.0, 0);
    addBox(new THREE.BoxGeometry(0.18, 10, halfZ * 1.34), glassMat,  halfX * 0.64, 5.0, 0);
    addBox(new THREE.BoxGeometry(halfX * 1.28, 10, 0.18), glassMat, 0, 5.0, -halfZ * 0.68);
    addBox(new THREE.BoxGeometry(halfX * 1.28, 10, 0.18), glassMat, 0, 5.0,  halfZ * 0.68);

    addBox(new THREE.BoxGeometry(18, 0.08, 13), platformMat, 0, 0.34, 0);
    addBox(new THREE.BoxGeometry(42, 0.05, 1.25), pathMat, 0, 0.38, 0);
    addBox(new THREE.BoxGeometry(1.25, 0.05, 31), pathMat, 0, 0.39, 0);

    const zoneGeo = new THREE.TorusGeometry(2.8, 0.055, 8, 42);
    const zoneColors = [0x9fe7c8, 0xffd36f, 0x9fb6ff];
    const zonePos = [[-9, 0.48, -5.5], [9, 0.48, -4.5], [0, 0.48, 7]];
    for (let i = 0; i < zonePos.length; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: zoneColors[i], transparent: true, opacity: 0.42 });
      const ring = new THREE.Mesh(zoneGeo, mat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(zonePos[i][0], zonePos[i][1], zonePos[i][2]);
      group.add(ring);
    }

    for (let r = 0; r < 4; r++) {
      const rail = addBox(new THREE.BoxGeometry(halfX * 0.42, 0.16, 0.2), railMat, (r - 1.5) * 16, 1.1 + r * 0.04, halfZ * 0.78 + r * 0.9);
      rail.rotation.x = -0.05;
    }

    group.traverse((obj) => {
      obj.renderOrder = 1;
    });
    this._cinematicBox = group;
    this.scene.add(group);
  }

  // Static ground scatter — rocks on rock/sand/snow, bushes on grass/forest.
  // Built once per world (keyed on seed) using a deterministic per-tile hash.
  _buildScatter() {
    const w = this.world, W = w.w, H = w.h;
    if (this._rockMesh) { this.scene.remove(this._rockMesh, this._bushMesh); this._rockMesh.geometry.dispose(); this._bushMesh.geometry.dispose(); }

    const hash = (x, y, s) => {
      let h = (Math.imul(x + s, 92837111) ^ Math.imul(y - s, 689287499)) >>> 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    };
    const rocks = [], bushes = [];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const bm = w.biome[i];
        if (bm === WB.BIOME.ROCK || bm === WB.BIOME.SNOW || bm === WB.BIOME.SAND) {
          if (hash(x, y, 1) < 0.07) rocks.push(i);
        } else if ((bm === WB.BIOME.GRASS || bm === WB.BIOME.FOREST) && w.tree[i] === 0) {
          if (hash(x, y, 2) < 0.05) bushes.push(i);
        }
      }
    }
    const CAP = 600;
    const rockGeo = new THREE.IcosahedronGeometry(0.26, 0);
    const bushGeo = new THREE.SphereGeometry(0.3, 6, 5); bushGeo.scale(1, 0.7, 1);
    this._rockMesh = new THREE.InstancedMesh(rockGeo, this._rockMat, Math.min(CAP, Math.max(1, rocks.length)));
    this._bushMesh = new THREE.InstancedMesh(bushGeo, this._bushMat, Math.min(CAP, Math.max(1, bushes.length)));
    this._rockMesh.castShadow = this._bushMesh.castShadow = true;
    const col = new THREE.Color(); // setColorAt lazily allocates instanceColor

    let ri = 0;
    for (const i of rocks) {
      if (ri >= CAP) break;
      const x = i % W, y = (i / W) | 0;
      const h = hash(x, y, 3);
      _dummy.position.set((x - W/2)*TILE, w.elev[i]*HEIGHT_SCALE + 0.05, (y - H/2)*TILE);
      _dummy.rotation.set(h*3, h*6, h*2);
      _dummy.scale.setScalar(0.5 + h * 0.9);
      _dummy.updateMatrix();
      this._rockMesh.setMatrixAt(ri, _dummy.matrix);
      const g = 0.5 + h * 0.18; col.setRGB(g, g + 0.02, g + 0.06);
      this._rockMesh.setColorAt(ri, col);
      ri++;
    }
    let bi = 0;
    for (const i of bushes) {
      if (bi >= CAP) break;
      const x = i % W, y = (i / W) | 0;
      const h = hash(x, y, 4);
      _dummy.position.set((x - W/2)*TILE, w.elev[i]*HEIGHT_SCALE + 0.12, (y - H/2)*TILE);
      _dummy.rotation.set(0, h * 6, 0);
      _dummy.scale.set(0.7 + h*0.6, 0.6 + h*0.5, 0.7 + h*0.6);
      _dummy.updateMatrix();
      this._bushMesh.setMatrixAt(bi, _dummy.matrix);
      col.setHSL(0.32, 0.4, 0.32 + h * 0.12);
      this._bushMesh.setColorAt(bi, col);
      bi++;
    }
    this._rockMesh.count = ri; this._bushMesh.count = bi;
    this._rockMesh.instanceMatrix.needsUpdate = this._bushMesh.instanceMatrix.needsUpdate = true;
    if (this._rockMesh.instanceColor) this._rockMesh.instanceColor.needsUpdate = true;
    if (this._bushMesh.instanceColor) this._bushMesh.instanceColor.needsUpdate = true;
    this.scene.add(this._rockMesh, this._bushMesh);
  }

  // Mature flowers as little 3D blooms (colored), throttled rebuild from foodList.
  _buildFlowers() {
    const w = this.world, W = w.w, H = w.h;
    const list = w.foodList || [];
    const CAP = 500;
    const n = Math.min(CAP, list.length);
    if (this._flowerMesh && this._flowerMesh.geometry) { this.scene.remove(this._flowerMesh); this._flowerMesh.geometry.dispose(); }
    const geo = new THREE.SphereGeometry(0.13, 6, 5); geo.scale(1, 0.55, 1);
    this._flowerMesh = new THREE.InstancedMesh(geo, this._flowerMat, Math.max(1, n));
    this._flowerMesh.castShadow = false;
    const HUES = [0.92, 0.13, 0.0, 0.78, 0.55]; // pink, yellow, white-ish, lavender, blue
    const col = new THREE.Color();
    let fi = 0;
    for (let k = 0; k < list.length && fi < CAP; k++) {
      const i = list[k];
      if (w.flower[i] !== 4) continue;
      const x = i % W, y = (i / W) | 0;
      _dummy.position.set((x - W/2)*TILE, w.elev[i]*HEIGHT_SCALE + 0.16, (y - H/2)*TILE);
      _dummy.rotation.set(0, (x*7 + y*13) % 6, 0);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      this._flowerMesh.setMatrixAt(fi, _dummy.matrix);
      const hsel = HUES[(x * 3 + y) % HUES.length];
      if (hsel === 0.0) col.setHSL(0, 0, 0.9); else col.setHSL(hsel, 0.7, 0.7);
      this._flowerMesh.setColorAt(fi, col);
      fi++;
    }
    this._flowerMesh.count = fi;
    this._flowerMesh.instanceMatrix.needsUpdate = true;
    if (this._flowerMesh.instanceColor) this._flowerMesh.instanceColor.needsUpdate = true;
    this.scene.add(this._flowerMesh);
  }

  _buildButterflies() {
    const COUNT = 10;
    // Pastel wings — pink, lavender, lemon, mint, peach.
    const HUES = [0xff90c0, 0xc090ff, 0xffe080, 0x90ffc0, 0xffb090];
    const wingGeo = new THREE.PlaneGeometry(0.42, 0.32);
    for (let i = 0; i < COUNT; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: HUES[i % HUES.length],
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const wing = new THREE.Mesh(wingGeo, mat);
      wing.visible = false;
      this.scene.add(wing);
      this._butterflies.push({
        wing, mat,
        // Figure-8 path: two phase offsets per axis, slightly mismatched
        // frequencies → Lissajous-like flight that never repeats too obviously.
        ox: (Math.random() - 0.5) * 80,
        oz: (Math.random() - 0.5) * 60,
        oy: 1.6 + Math.random() * 1.4,
        px: Math.random() * Math.PI * 2,
        py: Math.random() * Math.PI * 2,
        pz: Math.random() * Math.PI * 2,
        sp: 0.45 + Math.random() * 0.4,
      });
    }
  }

  _buildFireflies() {
    const spriteMat = new THREE.MeshBasicMaterial({
      color: 0x90ffb0,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const spriteGeo = new THREE.SphereGeometry(0.08, 4, 3);

    for (let i = 0; i < FIREFLY_COUNT; i++) {
      const light = new THREE.PointLight(
        FIREFLY_COLORS[i % FIREFLY_COLORS.length],
        0, // start off; set in update when night
        6,
        2  // decay=2 → inverse-square (physically correct)
      );
      const sprite = new THREE.Mesh(spriteGeo, spriteMat.clone());
      sprite.visible = false;
      this.scene.add(light, sprite);
      this._fireflies.push({
        light, sprite,
        ox: (Math.random() - 0.5) * 60,  // base position offsets
        oz: (Math.random() - 0.5) * 40,
        oy: 2 + Math.random() * 3,
        px: Math.random() * Math.PI * 2, // phase offset for each axis
        py: Math.random() * Math.PI * 2,
        pz: Math.random() * Math.PI * 2,
        sp: 0.2 + Math.random() * 0.4,   // drift speed
      });
    }
  }

  _buildTrees() {
    const w = this.world;
    const W = w.w, H = w.h;
    const maxT = Math.max(1, w.treeCount || 1);

    // Dispose old
    if (this._trunkMesh)  { this.scene.remove(this._trunkMesh, this._canopyMesh); this._trunkMesh.geometry.dispose(); this._canopyMesh.geometry.dispose(); }

    const trunkGeo  = new THREE.CylinderGeometry(0.06, 0.09, 0.55, 5);
    const canopyGeo = new THREE.SphereGeometry(0.42, 6, 5);

    this._trunkMesh  = new THREE.InstancedMesh(trunkGeo,  this._trunkMat,  maxT);
    this._canopyMesh = new THREE.InstancedMesh(canopyGeo, this._canopyMat, maxT);
    this._trunkMesh.castShadow = this._canopyMesh.castShadow = true;
    this._trunkMesh.receiveShadow = this._canopyMesh.receiveShadow = false;
    // Pre-allocate per-instance color buffer for canopy biome tinting
    this._canopyMesh.instanceColor = new THREE.InstancedBufferAttribute(
      new Float32Array(maxT * 3), 3
    );

    let ti = 0;
    for (let wy = 0; wy < H; wy++) {
      for (let wx = 0; wx < W; wx++) {
        const idx = wy * W + wx;
        const stage = w.tree[idx];
        if (!stage) continue;
        const elev = w.elev[idx];
        const x3 = (wx - W / 2) * TILE;
        const y3 = elev * HEIGHT_SCALE;
        const z3 = (wy - H / 2) * TILE;
        const sc  = stage === 2 ? 1.0 : 0.55;

        _dummy.position.set(x3, y3 + 0.27 * sc, z3);
        _dummy.scale.set(sc, sc, sc);
        _dummy.rotation.y = (wx * 7 + wy * 13) % (Math.PI * 2); // pseudorandom rotation
        _dummy.updateMatrix();
        this._trunkMesh.setMatrixAt(ti, _dummy.matrix);

        _dummy.position.set(x3, y3 + 0.72 * sc, z3);
        _dummy.scale.setScalar(sc);
        _dummy.updateMatrix();
        this._canopyMesh.setMatrixAt(ti, _dummy.matrix);

        // Forest biome gets darker canopy
        const isBm = w.biome[idx] === WB.BIOME.FOREST;
        this._canopyMesh.setColorAt(ti, new THREE.Color(isBm ? 0x27583a : 0x356b41));

        ti++;
        if (ti >= maxT) break;
      }
      if (ti >= maxT) break;
    }

    this._trunkMesh.count  = this._canopyMesh.count  = ti;
    this._trunkMesh.instanceMatrix.needsUpdate  = true;
    this._canopyMesh.instanceMatrix.needsUpdate = true;
    if (this._canopyMesh.instanceColor) this._canopyMesh.instanceColor.needsUpdate = true;

    this.scene.add(this._trunkMesh, this._canopyMesh);
  }

  _buildNests() {
    const w = this.world;
    const W = w.w, H = w.h;
    const maxN = Math.max(1, w.nestCount || 1);

    // Geometries are shared/persistent — just remove the old meshes from the scene.
    if (this._nestMeshes) this._nestMeshes.forEach(m => this.scene.remove(m));

    this._nestMeshes = [0, 1, 2].map(si => {
      const m = new THREE.InstancedMesh(this._houseGeos[si], this._houseMat, maxN);
      m.castShadow = true;
      m.receiveShadow = false;
      m.count = 0;
      this.scene.add(m);
      return m;
    });

    const stageIdx = [0, 0, 0];
    this._housePositions.length = 0;

    for (let wy = 0; wy < H; wy++) {
      for (let wx = 0; wx < W; wx++) {
        const idx = wy * W + wx;
        const stage = w.nest[idx];
        if (!stage) continue;
        const si = stage - 1;
        const elev = w.elev[idx];
        // pseudo-random yaw + slight scale variation so a cluster reads as a village
        const hash = ((wx * 73856093) ^ (wy * 19349663)) >>> 0;
        const yaw = (hash % 628) / 100;
        const sv  = 0.92 + ((hash >> 8) % 100) / 100 * 0.18;
        const x3 = (wx - W / 2) * TILE, z3 = (wy - H / 2) * TILE, y3 = elev * HEIGHT_SCALE;
        _dummy.position.set(x3, y3, z3);
        _dummy.rotation.set(0, yaw, 0);
        _dummy.scale.set(sv, sv, sv);
        _dummy.updateMatrix();
        const ni = stageIdx[si]++;
        if (ni < maxN) this._nestMeshes[si].setMatrixAt(ni, _dummy.matrix);
        // remember the roof apex as a smoke origin (cap the list)
        if (this._housePositions.length < 200) {
          this._housePositions.push({ x: x3, y: y3 + this._houseApex[stage] * sv, z: z3 });
        }
      }
    }

    this._nestMeshes.forEach((m, i) => {
      m.count = stageIdx[i];
      m.instanceMatrix.needsUpdate = true;
    });
  }

  update(sim, dt) {
    this._time += dt || 0.016;
    // Drive the shared wind uniform — all foliage materials read this in their
    // vertex shaders. Single uniform = single uniform upload per frame for the
    // whole forest, regardless of instance count.
    this._windTimeU.value = this._time;
    const w = this.world;

    // Lazy rebuild trees + nests
    if (w.treeCount !== this._lastTreeCount) {
      this._buildTrees();
      this._lastTreeCount = w.treeCount;
    }
    if (w.nestCount !== this._lastNestCount) {
      this._buildNests();
      this._lastNestCount = w.nestCount;
    }
    // Static scatter rebuilds only on a new world (seed change)
    if (w.seed !== this._lastSeed) {
      this._buildScatter();
      this._lastSeed = w.seed;
      this._flowerCd = 0; // refresh flowers for the new world too
    }
    // Flowers refresh on a throttle (they grow/get eaten constantly)
    this._flowerCd -= dt || 0.016;
    if (this._flowerCd <= 0) {
      this._buildFlowers();
      this._flowerCd = 1.5;
    }

    // Fireflies: drift slowly above terrain, activate at night
    const night = 1 - sim.daylight;
    const W2 = this.terrain.W / 2, H2 = this.terrain.H / 2;
    for (let i = 0; i < this._fireflies.length; i++) {
      const ff = this._fireflies[i];
      const t  = this._time * ff.sp;
      const fx = ff.ox + Math.sin(t * 0.71 + ff.px) * 8;
      const fy = ff.oy + Math.sin(t * 0.53 + ff.py) * 1.5;
      const fz = ff.oz + Math.cos(t * 0.61 + ff.pz) * 6;
      const elev = this.terrain.elevAt(fx + W2, fz + H2);
      const groundY = elev * HEIGHT_SCALE;
      const finalY = Math.max(groundY + 0.5, groundY + fy);
      ff.light.position.set(fx, finalY, fz);
      ff.sprite.position.copy(ff.light.position);
      const flicker = 0.5 + 0.5 * Math.sin(this._time * (2.5 + i * 0.3) + ff.px);
      const intensity = night * flicker * 1.6;
      ff.light.intensity  = intensity;
      ff.sprite.visible   = night > 0.2;
      ff.sprite.material.opacity = night * flicker * 0.9;
    }

    // Butterflies: daytime ambient. Figure-8 path above terrain, wings flutter
    // by sin-pulsing scale.y. Fade out at night so the sky belongs to fireflies.
    const day = sim.daylight;
    const camPos = (sim && WB._3d && WB._3d.camera) ? WB._3d.camera.position : null;
    for (let i = 0; i < this._butterflies.length; i++) {
      const bf = this._butterflies[i];
      const t  = this._time * bf.sp;
      const fx = bf.ox + Math.sin(t * 0.83 + bf.px) * 10 + Math.cos(t * 0.41) * 3;
      const fz = bf.oz + Math.cos(t * 0.71 + bf.pz) * 8  + Math.sin(t * 0.37) * 3;
      const elev = this.terrain.elevAt(fx + W2, fz + H2);
      const fy = elev * HEIGHT_SCALE + bf.oy + Math.sin(t * 1.7 + bf.py) * 0.9;
      bf.wing.position.set(fx, fy, fz);
      // Face the camera so the flat plane reads as a wing silhouette
      if (camPos) bf.wing.lookAt(camPos);
      // Wing flutter — scale.y oscillates 0.35..1 at ~6 Hz
      const flutter = 0.35 + 0.65 * Math.abs(Math.sin(this._time * 12 + i));
      bf.wing.scale.set(1, flutter, 1);
      const vis = day > 0.35; // visible after dawn proper, gone at dusk
      bf.wing.visible = vis;
      bf.mat.opacity = vis ? Math.min(1, (day - 0.35) / 0.2) * 0.9 : 0;
    }

    // Chimney smoke — puffs rise from house roofs, grow then fade (via scale).
    const hp = this._housePositions, step = dt || 0.016;
    for (let i = 0; i < this._puffs.length; i++) {
      const p = this._puffs[i];
      if (!p.active) {
        if (hp.length && Math.random() < 0.012) {
          const h = hp[(Math.random() * hp.length) | 0];
          p.active = true;
          p.x = h.x + (Math.random() - 0.5) * 0.15;
          p.y = h.y;
          p.z = h.z + (Math.random() - 0.5) * 0.15;
          p.life = p.maxLife = 1.8 + Math.random() * 1.4;
          p.size = 0.5 + Math.random() * 0.45;
          p.drift = (Math.random() - 0.5) * 0.35;
        }
      } else {
        p.life -= step;
        p.y += step * 0.7;
        p.x += p.drift * step;
        if (p.life <= 0) p.active = false;
      }
      const prog = p.active ? 1 - p.life / p.maxLife : 0;
      const s = p.active ? p.size * Math.sin(prog * Math.PI) : 0; // emerge → swell → dissipate
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.setScalar(Math.max(0.0001, s));
      _dummy.updateMatrix();
      this._smokeMesh.setMatrixAt(i, _dummy.matrix);
    }
    this._smokeMesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    if (this._trunkMesh)  this.scene.remove(this._trunkMesh, this._canopyMesh);
    if (this._nestMeshes) this._nestMeshes.forEach(m => this.scene.remove(m));
    if (this._houseGeos)  this._houseGeos.forEach(g => g.dispose());
    if (this._houseMat)   this._houseMat.dispose();
    if (this._rockMesh)   this.scene.remove(this._rockMesh, this._bushMesh);
    if (this._flowerMesh) this.scene.remove(this._flowerMesh);
    if (this._smokeMesh)  { this.scene.remove(this._smokeMesh); this._smokeMesh.geometry.dispose(); this._smokeMat.dispose(); }
    this._fireflies.forEach(ff => this.scene.remove(ff.light, ff.sprite));
    this._butterflies.forEach(bf => { this.scene.remove(bf.wing); bf.mat.dispose(); });
  }
}
