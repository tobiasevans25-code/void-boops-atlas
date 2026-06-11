/**
 * Terrain3D — builds and manages the heightmap mesh and water plane.
 *
 * Geometry: one BufferGeometry with W×H vertices, (W-1)×(H-1)×2 triangles.
 * Vertex colors carry the biome palette from world.js (BIOME_COLORS).
 * Normals are recomputed after each rebuild for correct lighting.
 *
 * Water: a flat transparent plane at sea level, separate mesh.
 * Normals point up so the directional light hits it cleanly.
 */

import * as THREE from 'three';

// World-to-3D tile constants (set in engine.js, exported here for sharing)
export const TILE       = 1.0;   // world units per tile
export const HEIGHT_SCALE = 8.0; // elevation [0,1] → Y [0,8]

// Convert 2D tile coords + elevation to Three.js world XYZ.
export function tile3D(tx, ty, elevation, W, H) {
  return new THREE.Vector3(
    (tx - W / 2) * TILE,
    elevation * HEIGHT_SCALE,
    (ty - H / 2) * TILE
  );
}

/** Parse a CSS hex color into [r, g, b] in [0, 1]. */
function hexToRGB(hex) {
  return [
    parseInt(hex.slice(1, 3), 16) / 255,
    parseInt(hex.slice(3, 5), 16) / 255,
    parseInt(hex.slice(5, 7), 16) / 255,
  ];
}

const _terrainLightDir = new THREE.Vector3(-0.46, 0.88, -0.18).normalize();

function sampleElev(world, W, H, x, y) {
  const ix = Math.max(0, Math.min(W - 1, x));
  const iy = Math.max(0, Math.min(H - 1, y));
  return world.elev[iy * W + ix];
}

function terrainShade(world, W, H, x, y, e) {
  const left = sampleElev(world, W, H, x - 1, y);
  const right = sampleElev(world, W, H, x + 1, y);
  const up = sampleElev(world, W, H, x, y - 1);
  const down = sampleElev(world, W, H, x, y + 1);
  const sx = right - left;
  const sy = down - up;
  const nx = -sx * 1.5;
  const ny = 2.15;
  const nz = -sy * 1.5;
  const len = Math.hypot(nx, ny, nz) || 1;
  const lit = Math.max(0.10, (nx / len) * _terrainLightDir.x +
                               (ny / len) * _terrainLightDir.y +
                               (nz / len) * _terrainLightDir.z);
  const mean = (left + right + up + down) * 0.25;
  const bowl = Math.max(0, mean - e) * 0.65;
  const ridge = Math.max(0, e - mean) * 0.18;
  const slope = Math.min(1, Math.hypot(sx, sy) * 1.35);
  return Math.max(0.42, Math.min(1.18, 0.58 + lit * 0.52 - slope * 0.14 - bowl * 0.55 + ridge * 0.08));
}

/** Build or rebuild terrain geometry from current world state. */
function buildTerrainGeo(world, W, H) {
  const vc = W * H;
  const pos    = new Float32Array(vc * 3);
  const col    = new Float32Array(vc * 3);

  // Biome color cache (avoid repeated hex parsing)
  const biomeRGB = WB.BIOME_COLORS.map(hexToRGB);

  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const vi = j * W + i;
      const e  = world.elev[vi];
      const b  = world.biome[vi];
      const [r, g, bv] = biomeRGB[b];

      pos[vi * 3 + 0] = (i - W / 2) * TILE;
      pos[vi * 3 + 1] = e * HEIGHT_SCALE;
      pos[vi * 3 + 2] = (j - H / 2) * TILE;

      // Baked lighting: slope-aware shading gives the map a more physical
      // shape without needing to spend more on runtime shadows.
      const bright = terrainShade(world, W, H, i, j, e);
      col[vi * 3 + 0] = Math.min(1, r * bright);
      col[vi * 3 + 1] = Math.min(1, g * bright);
      col[vi * 3 + 2] = Math.min(1, bv * bright);
    }
  }

  // Build index buffer: two CCW triangles per quad (looking from +Y)
  // Quad corners: a(i,j), b(i+1,j), c(i,j+1), d(i+1,j+1)
  const triCount = (W - 1) * (H - 1) * 2;
  const indices  = new Uint32Array(triCount * 3);
  let k = 0;
  for (let j = 0; j < H - 1; j++) {
    for (let i = 0; i < W - 1; i++) {
      const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
      indices[k++] = a; indices[k++] = c; indices[k++] = b; // tri 1
      indices[k++] = b; indices[k++] = c; indices[k++] = d; // tri 2
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color',    new THREE.BufferAttribute(col, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeVertexNormals();
  return geo;
}

export class Terrain3D {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.W = world.w;
    this.H = world.h;

    // Terrain mesh
    const geo = buildTerrainGeo(world, this.W, this.H);
    this.mat = new THREE.MeshLambertMaterial({
      vertexColors: true,
      side: THREE.FrontSide,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = false;
    scene.add(this.mesh);

    // Water — reflective PBR plane with animated swells. Low roughness + a
    // touch of metalness make it mirror the sky env map; vertex waves + per-
    // frame normals give it moving highlights. Translucent for depth.
    const seaY = WB.SEA_LEVEL * HEIGHT_SCALE * 0.82;
    const wGeo = new THREE.PlaneGeometry(this.W * TILE, this.H * TILE, 24, 24);
    wGeo.rotateX(-Math.PI / 2);
    this.waterMat = new THREE.MeshStandardMaterial({
      color: 0x1f4f72,
      roughness: 0.14,
      metalness: 0.45,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    this.water = new THREE.Mesh(wGeo, this.waterMat);
    this.water.position.y = seaY;
    this.water.receiveShadow = false;
    scene.add(this.water);
    this._waterTime = 0;

    this._lastFullDirty = false;
  }

  /**
   * Call each frame. Rebuilds terrain geometry if world was sculpted
   * (raise/lower tool, meteor impact, etc.).
   */
  update() {
    const w = this.world;
    if (w.fullDirty && !this._lastFullDirty) {
      // Full terrain rebuild — relatively cheap for 132×84 = ~11k verts
      const newGeo = buildTerrainGeo(w, this.W, this.H);
      this.mesh.geometry.dispose();
      this.mesh.geometry = newGeo;
      w.fullDirty = false;
      w.dirtyTiles.length = 0;
    } else if (w.dirtyTiles.length > 0) {
      // Partial update: patch only changed vertices
      const pos = this.mesh.geometry.attributes.position;
      const col = this.mesh.geometry.attributes.color;
      const biomeRGB = WB.BIOME_COLORS.map(hexToRGB);
      for (const vi of w.dirtyTiles) {
        const ix = vi % this.W, iy = (vi / this.W) | 0;
        const e = w.elev[vi], b = w.biome[vi];
        const [r, g, bv] = biomeRGB[b];
        pos.setY(vi, e * HEIGHT_SCALE);
        const bright = terrainShade(w, this.W, this.H, ix, iy, e);
        col.setXYZ(vi, Math.min(1,r*bright), Math.min(1,g*bright), Math.min(1,bv*bright));
      }
      pos.needsUpdate = true;
      col.needsUpdate = true;
      this.mesh.geometry.computeVertexNormals();
      w.dirtyTiles.length = 0;
    }
    this._lastFullDirty = w.fullDirty;

    // Animated water swells — displace the plane's vertices with summed sines
    // and recompute normals so the surface catches moving sky reflections.
    this._waterTime += 0.016;
    const t = this._waterTime;
    const pos = this.water.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const y = Math.sin(x * 0.15 + t) * 0.12 +
                Math.sin(z * 0.12 - t * 0.8) * 0.12 +
                Math.sin((x + z) * 0.08 + t * 0.5) * 0.07;
      pos.setY(i, y);
    }
    pos.needsUpdate = true;
    this.water.geometry.computeVertexNormals();
  }

  /**
   * Sample the terrain elevation at a world tile position (for placing objects).
   * Bilinear interpolation between the four surrounding vertices.
   */
  elevAt(tx, ty) {
    const W = this.W, H = this.H;
    const x0 = Math.max(0, Math.min(W - 1, tx | 0));
    const y0 = Math.max(0, Math.min(H - 1, ty | 0));
    const x1 = Math.min(W - 1, x0 + 1);
    const y1 = Math.min(H - 1, y0 + 1);
    const fx = tx - x0, fy = ty - y0;
    const e = this.world.elev;
    return (e[y0*W+x0]*(1-fx) + e[y0*W+x1]*fx) * (1-fy) +
           (e[y1*W+x0]*(1-fx) + e[y1*W+x1]*fx) * fy;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mat.dispose();
    this.water.geometry.dispose();
    this.waterMat.dispose();
    this.scene.remove(this.mesh, this.water);
  }
}
