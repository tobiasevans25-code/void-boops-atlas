/**
 * Economy3D — renders the resource/jobs layer in 3D:
 *   • Ore crystals  — emissive octahedra on ore tiles (gold = warm, diamond = cyan).
 *                     Rebuilt only when world.oreCount changes.
 *   • Cows          — a cute merged-geometry critter, instanced; matrices refreshed
 *                     each frame from sim.cows (graze positions).
 *   • Tools         — a little handle+head prop that appears in a working Boop's
 *                     hands and swings (tinted by trade: miner gray, lumberjack
 *                     brown, farmer pale). One instanced mesh.
 *   • Carried loot  — a small cube bobbing over a hauling Boop's head, colored by
 *                     resource (wood/gold/diamond/milk). One instanced mesh.
 *
 * Boop interpolation matches boops3d (same alpha) so props ride along smoothly.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TILE, HEIGHT_SCALE } from './terrain3d.js';

const _dummy = new THREE.Object3D();

// Carried-resource cube colors
const CARRY_COLOR = {
  wood:    0x9a6433,
  stone:   0x8a8f98,
  copper:  0xb87333,
  iron:    0x7a8390,
  gold:    0xffcc33,
  crystal: 0xc39bff,
  diamond: 0x9ef0ff,
  milk:    0xf4f4ee,
};
// Tool tint by trade
const TOOL_COLOR = {
  miner:      0x9aa0a8,
  lumberjack: 0x7a5230,
  farmer:     0xeae6da,
};

function paint(geo, hex) {
  const c = new THREE.Color(hex);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i*3] = c.r; arr[i*3+1] = c.g; arr[i*3+2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

/** Cute spotted cow, merged into one geometry. Faces +Z; feet near y=-0.4. */
function buildCowGeo() {
  const parts = [];
  const add = (g, hex) => parts.push(paint(g, hex));
  const W = 0xf2efe8, DARK = 0x3a3026, PINK = 0xd99a9a, HORN = 0xe8e0cc;

  const body = new THREE.CapsuleGeometry(0.3, 0.5, 4, 8); body.rotateZ(Math.PI/2); add(body, W);
  const head = new THREE.SphereGeometry(0.24, 12, 10); head.translate(0, 0.08, 0.48); add(head, W);
  const snout = new THREE.SphereGeometry(0.13, 10, 8); snout.scale(1, 0.8, 0.7); snout.translate(0, -0.02, 0.66); add(snout, PINK);
  // ears
  const eL = new THREE.SphereGeometry(0.08, 6, 5); eL.scale(1.4, 0.5, 0.8); eL.translate(-0.2, 0.22, 0.42); add(eL, W);
  const eR = new THREE.SphereGeometry(0.08, 6, 5); eR.scale(1.4, 0.5, 0.8); eR.translate(0.2, 0.22, 0.42); add(eR, W);
  // little horns
  const hL = new THREE.ConeGeometry(0.05, 0.12, 6); hL.translate(-0.1, 0.3, 0.5); add(hL, HORN);
  const hR = new THREE.ConeGeometry(0.05, 0.12, 6); hR.translate(0.1, 0.3, 0.5); add(hR, HORN);
  // eyes
  const yL = new THREE.SphereGeometry(0.04, 6, 5); yL.translate(-0.1, 0.12, 0.66); add(yL, DARK);
  const yR = new THREE.SphereGeometry(0.04, 6, 5); yR.translate(0.1, 0.12, 0.66); add(yR, DARK);
  // legs
  const legPos = [[-0.22,-0.42,0.2],[0.22,-0.42,0.2],[-0.22,-0.42,-0.2],[0.22,-0.42,-0.2]];
  for (const [x,y,z] of legPos) { const l = new THREE.CylinderGeometry(0.06,0.06,0.36,6); l.translate(x,y,z); add(l, DARK); }
  // spots
  const spotPos = [[-0.18,0.18,0.05,0.13],[0.2,0.05,-0.15,0.15],[0.05,0.22,-0.3,0.11],[-0.12,-0.05,-0.32,0.1]];
  for (const [x,y,z,r] of spotPos) { const s = new THREE.SphereGeometry(r,8,6); s.scale(1,0.6,1); s.translate(x,y,z); add(s, DARK); }

  const merged = mergeGeometries(parts, false);
  parts.forEach(p => p.dispose());
  return merged;
}

/** A simple tool: thin handle + a head box at the top. Pivot near the grip. */
function buildToolGeo() {
  const handle = new THREE.BoxGeometry(0.035, 0.34, 0.035); handle.translate(0, 0.17, 0);
  const head   = new THREE.BoxGeometry(0.2, 0.09, 0.06);     head.translate(0.06, 0.34, 0);
  const merged = mergeGeometries([handle, head], false);
  handle.dispose(); head.dispose();
  return merged;
}

function makeInstanced(geo, mat, maxCount, shadow) {
  const m = new THREE.InstancedMesh(geo, mat, maxCount);
  m.frustumCulled = false;
  m.castShadow = !!shadow;
  m.receiveShadow = false;
  m.count = 0;
  m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(maxCount * 3), 3);
  return m;
}

export class Economy3D {
  constructor(scene, world, terrain, maxPop) {
    this.scene = scene;
    this.world = world;
    this.terrain = terrain;
    this.maxPop = maxPop;
    this._time = 0;
    this._lastOre = -1;

    // Ore crystal meshes (built lazily in _buildOre). Two categories sharing
    // per-instance color: matte utility rock (stone/copper/iron) and shiny
    // emissive gems (gold/crystal/diamond).
    this._rockOreMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.1 });
    this._gemMat     = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.22, roughness: 0.2, metalness: 0.35 });
    this._rockOreMesh = null;
    this._gemMesh     = null;

    // Cows
    const cowMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    this.cows = new THREE.InstancedMesh(buildCowGeo(), cowMat, 24);
    this.cows.frustumCulled = false;
    this.cows.castShadow = true;
    this.cows.count = 0;
    scene.add(this.cows);

    // Tools (tinted by trade) + carried loot cubes (tinted by resource)
    const toolMat = new THREE.MeshStandardMaterial({ roughness: 0.6 });
    this.tools = makeInstanced(buildToolGeo(), toolMat, maxPop, false);
    scene.add(this.tools);

    const carryMat = new THREE.MeshStandardMaterial({ roughness: 0.5, emissiveIntensity: 0.0 });
    this.carry = makeInstanced(new THREE.BoxGeometry(0.2, 0.2, 0.2), carryMat, maxPop, false);
    scene.add(this.carry);
  }

  _buildOre() {
    const w = this.world;
    if (this._rockOreMesh) {
      this.scene.remove(this._rockOreMesh, this._gemMesh);
      this._rockOreMesh.geometry.dispose(); this._gemMesh.geometry.dispose();
    }
    const ORE = WB.ORE, COLORS = WB.ORE_COLORS;
    const rocks = [], gems = []; // rock = stone/copper/iron; gem = gold/crystal/diamond
    for (let i = 0; i < w.ore.length; i++) {
      const t = w.ore[i];
      if (t === ORE.STONE || t === ORE.COPPER || t === ORE.IRON) rocks.push(i);
      else if (t >= ORE.GOLD) gems.push(i);
    }
    const W = w.w, H = w.h;
    const col = new THREE.Color();
    const place = (list, mesh, baseScale) => {
      for (let k = 0; k < list.length; k++) {
        const i = list[k];
        const ix = i % W, iy = (i / W) | 0;
        _dummy.position.set((ix - W/2)*TILE, w.elev[i]*HEIGHT_SCALE + 0.2, (iy - H/2)*TILE);
        _dummy.rotation.set(0, (ix*0.7 + iy*0.4), 0);
        _dummy.scale.setScalar(baseScale * (0.85 + ((ix * 7 + iy) % 5) * 0.06));
        _dummy.updateMatrix();
        mesh.setMatrixAt(k, _dummy.matrix);
        col.set(COLORS[w.ore[i]] || '#888888');
        mesh.setColorAt(k, col);
      }
      mesh.count = list.length;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    };

    this._rockOreMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.34, 0), this._rockOreMat, Math.max(1, rocks.length));
    this._gemMesh     = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.42, 0), this._gemMat, Math.max(1, gems.length));
    this._rockOreMesh.frustumCulled = false; this._gemMesh.frustumCulled = false;
    this._rockOreMesh.castShadow = false;    this._gemMesh.castShadow = false;
    place(rocks, this._rockOreMesh, 0.6);
    place(gems, this._gemMesh, 0.5);
    this.scene.add(this._rockOreMesh, this._gemMesh);
  }

  update(sim, terrain, camera, alpha, dt) {
    this._time += dt || 0.016;
    const w = this.world;
    const W = terrain.W, H = terrain.H;

    // Ore: rebuild only when the count changes (mining depletes veins)
    if (w.oreCount !== this._lastOre) { this._buildOre(); this._lastOre = w.oreCount; }

    // Cows
    let ci = 0;
    for (let i = 0; i < sim.cows.length && ci < 24; i++) {
      const cow = sim.cows[i];
      const cx = cow.px != null ? cow.px + (cow.x - cow.px) * alpha : cow.x;
      const cy = cow.py != null ? cow.py + (cow.y - cow.py) * alpha : cow.y;
      const elev = terrain.elevAt(cx, cy);
      const wx = (cx - W/2)*TILE, wz = (cy - H/2)*TILE;
      _dummy.position.set(wx, elev*HEIGHT_SCALE + 0.4, wz);
      const face = Math.atan2(cow.tx - cow.x, cow.ty - cow.y);
      _dummy.rotation.set(0, face, 0);
      _dummy.scale.setScalar(0.85 + 0.04 * Math.sin(cow.bob || 0));
      _dummy.updateMatrix();
      this.cows.setMatrixAt(ci++, _dummy.matrix);
    }
    this.cows.count = ci;
    this.cows.instanceMatrix.needsUpdate = true;

    // Tools (active gatherers) + carried loot (haulers)
    let ti = 0, ki = 0;
    const _c = new THREE.Color();
    for (let i = 0; i < sim.boops.length; i++) {
      const b = sim.boops[i];
      if (b.state !== 'work') continue;
      const bx = b.px != null ? b.px + (b.x - b.px) * alpha : b.x;
      const by = b.py != null ? b.py + (b.y - b.py) * alpha : b.y;
      const elev = terrain.elevAt(bx, by);
      const wx = (bx - W/2)*TILE, wz = (by - H/2)*TILE;
      const baseY = elev*HEIGHT_SCALE;
      const faceY = Math.atan2(camera.position.x - wx, camera.position.z - wz);

      if (b.carry) {
        // Loot cube bobbing over the head
        _dummy.position.set(wx, baseY + 1.5 + 0.05*Math.sin(this._time*4 + i), wz);
        _dummy.rotation.set(this._time*1.5, this._time*2, 0);
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        this.carry.setMatrixAt(ki, _dummy.matrix);
        _c.set(CARRY_COLOR[b.carry.type] || 0xffffff);
        this.carry.instanceColor.setXYZ(ki, _c.r, _c.g, _c.b);
        ki++;
      } else if (b.gatherCd > 0 && b.job) {
        // Tool in hand, swinging while extracting
        const swing = Math.sin(b.swing || 0) * 0.7;
        _dummy.position.set(wx + Math.sin(faceY)*0.35, baseY + 0.55, wz + Math.cos(faceY)*0.35);
        _dummy.rotation.set(swing, faceY, 0.3);
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        this.tools.setMatrixAt(ti, _dummy.matrix);
        _c.set(TOOL_COLOR[b.job] || 0x999999);
        this.tools.instanceColor.setXYZ(ti, _c.r, _c.g, _c.b);
        ti++;
      }
    }
    this.tools.count = ti;
    this.tools.instanceMatrix.needsUpdate = ti > 0;
    this.tools.instanceColor.needsUpdate  = ti > 0;
    this.carry.count = ki;
    this.carry.instanceMatrix.needsUpdate = ki > 0;
    this.carry.instanceColor.needsUpdate  = ki > 0;
  }

  dispose() {
    [this.cows, this.tools, this.carry].forEach(m => { m.geometry.dispose(); m.material.dispose(); this.scene.remove(m); });
    if (this._rockOreMesh) this.scene.remove(this._rockOreMesh, this._gemMesh);
    this._rockOreMat.dispose(); this._gemMat.dispose();
  }
}
