/**
 * AABB Octree for 3D spatial queries.
 *
 * Reference: Ericson, "Real-Time Collision Detection" (2004) §7.4 pp. 303-310
 *            Akenine-Möller et al., "Real-Time Rendering" 4th ed §25.2
 *
 * Split policy: lazy — node splits when it exceeds MAX_ITEMS entities,
 * up to MAX_DEPTH levels deep. Prevents infinite recursion on duplicate points.
 *
 * Expected tree depth (uniformly distributed N points, branching factor 8):
 *     d_avg ≈ log_8(N / MAX_ITEMS)
 *   For this game's MAX_POP = 260, MAX_ITEMS = 8:
 *     d_avg ≈ log_8(260/8) ≈ 1.674      (verified via Wolfram|Alpha)
 *   So a leaf for any Boop is on average ~2 hops below the root — queries are
 *   essentially constant-time. MAX_DEPTH = 6 only matters for pathological
 *   degenerate clusters (e.g., 200 Boops in one nest tile).
 */

const MAX_ITEMS = 8;
const MAX_DEPTH = 6;

class OctreeNode {
  constructor(cx, cy, cz, hs) {
    this.cx = cx; this.cy = cy; this.cz = cz;
    this.hs = hs;           // half-size of this AABB cube
    this.items = [];        // {x, y, z, data}
    this.children = null;   // null = leaf; 8 children after split
  }

  // Octant index: bits [0]=x≥cx, [1]=y≥cy, [2]=z≥cz
  _idx(x, y, z) {
    return ((x >= this.cx) | 0) | (((y >= this.cy) | 0) << 1) | (((z >= this.cz) | 0) << 2);
  }

  insert(x, y, z, data, depth) {
    depth = depth || 0;
    if (this.children !== null) {
      this.children[this._idx(x, y, z)].insert(x, y, z, data, depth + 1);
      return;
    }
    this.items.push({ x, y, z, data });
    if (this.items.length > MAX_ITEMS && depth < MAX_DEPTH) this._split(depth);
  }

  _split(depth) {
    const h = this.hs * 0.5;
    const { cx, cy, cz } = this;
    // Build 8 children (octants)
    this.children = [
      new OctreeNode(cx-h, cy-h, cz-h, h), new OctreeNode(cx+h, cy-h, cz-h, h),
      new OctreeNode(cx-h, cy+h, cz-h, h), new OctreeNode(cx+h, cy+h, cz-h, h),
      new OctreeNode(cx-h, cy-h, cz+h, h), new OctreeNode(cx+h, cy-h, cz+h, h),
      new OctreeNode(cx-h, cy+h, cz+h, h), new OctreeNode(cx+h, cy+h, cz+h, h),
    ];
    for (const it of this.items) {
      this.children[this._idx(it.x, it.y, it.z)].insert(it.x, it.y, it.z, it.data, depth + 1);
    }
    this.items = [];
  }

  /**
   * Sphere query: collect all data within radius r of (px,py,pz).
   * Uses AABB-sphere overlap as fast reject (Arvo, 1988):
   *   sum over each axis of max(0, |center - point| - halfSize)² ≤ r²
   */
  queryRadius(px, py, pz, r, results) {
    const dx = Math.max(0, Math.abs(px - this.cx) - this.hs);
    const dy = Math.max(0, Math.abs(py - this.cy) - this.hs);
    const dz = Math.max(0, Math.abs(pz - this.cz) - this.hs);
    if (dx*dx + dy*dy + dz*dz > r*r) return;
    if (this.children !== null) {
      for (let i = 0; i < 8; i++) this.children[i].queryRadius(px, py, pz, r, results);
      return;
    }
    const r2 = r * r;
    for (const it of this.items) {
      const ex = it.x-px, ey = it.y-py, ez = it.z-pz;
      if (ex*ex + ey*ey + ez*ez <= r2) results.push(it.data);
    }
  }

  /**
   * Ray-AABB slab test (Smits, 1998 / Williams et al., 2005).
   * Returns min-t of intersection, or Infinity on miss.
   */
  _rayAABB(ox, oy, oz, idx, idy, idz) {
    const t1x = (this.cx - this.hs - ox) * idx, t2x = (this.cx + this.hs - ox) * idx;
    const t1y = (this.cy - this.hs - oy) * idy, t2y = (this.cy + this.hs - oy) * idy;
    const t1z = (this.cz - this.hs - oz) * idz, t2z = (this.cz + this.hs - oz) * idz;
    const tmin = Math.max(Math.min(t1x,t2x), Math.min(t1y,t2y), Math.min(t1z,t2z));
    const tmax = Math.min(Math.max(t1x,t2x), Math.max(t1y,t2y), Math.max(t1z,t2z));
    return (tmax >= Math.max(tmin, 0)) ? tmin : Infinity;
  }

  /**
   * Raycast: find entities within `pickR` of the ray (for click-to-select).
   * Uses point-to-ray distance via cross product.
   */
  raycast(ox, oy, oz, rdx, rdy, rdz, idx, idy, idz, pickR, results) {
    if (this._rayAABB(ox, oy, oz, idx, idy, idz) === Infinity) return;
    if (this.children !== null) {
      for (let i = 0; i < 8; i++)
        this.children[i].raycast(ox, oy, oz, rdx, rdy, rdz, idx, idy, idz, pickR, results);
      return;
    }
    const r2 = pickR * pickR;
    for (const it of this.items) {
      // Distance from point to infinite ray via |d × (p-o)|² / |d|² (|d|=1 here)
      const dx = it.x-ox, dy = it.y-oy, dz = it.z-oz;
      const cx = dy*rdz - dz*rdy, cy = dz*rdx - dx*rdz, cz = dx*rdy - dy*rdx;
      if (cx*cx + cy*cy + cz*cz <= r2) {
        const t = dx*rdx + dy*rdy + dz*rdz;
        if (t > 0) results.push({ data: it.data, t });
      }
    }
  }
}

export class Octree {
  constructor(cx, cy, cz, halfSize) {
    this.root = new OctreeNode(cx, cy, cz, halfSize);
  }

  clear() {
    const r = this.root;
    this.root = new OctreeNode(r.cx, r.cy, r.cz, r.hs);
  }

  insert(x, y, z, data) { this.root.insert(x, y, z, data); }

  queryRadius(px, py, pz, r) {
    const results = [];
    this.root.queryRadius(px, py, pz, r, results);
    return results;
  }

  /**
   * Click-to-select: return the closest entity to the ray (origin + direction).
   * direction must be a unit vector.
   */
  pickRay(ox, oy, oz, rdx, rdy, rdz, pickRadius) {
    const results = [];
    const idx = 1 / (rdx || 1e-12), idy = 1 / (rdy || 1e-12), idz = 1 / (rdz || 1e-12);
    this.root.raycast(ox, oy, oz, rdx, rdy, rdz, idx, idy, idz, pickRadius, results);
    if (!results.length) return null;
    results.sort((a, b) => a.t - b.t);
    return results[0].data;
  }
}
