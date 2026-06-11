/* WorldBox Boops — the world: tiles, biomes, plants, structures, terrain ops.
   Tile data lives in flat typed arrays for cache-friendly performance on
   modest hardware. The renderer reads `dirtyTiles` to repaint only what
   changed instead of the whole terrain each frame. */
(function (WB) {
  "use strict";

  var BIOME = {
    DEEP: 0,
    SHALLOW: 1,
    SAND: 2,
    GRASS: 3,
    FOREST: 4,
    ROCK: 5,
    SNOW: 6,
    DESERT: 7,
  };

  // Ore types (in rock/snow uplands). Common building/utility stock at the
  // bottom, precious gems at the top — and the precious ones favor high peaks.
  var ORE = {
    STONE: 1, COPPER: 2, IRON: 3, GOLD: 4, CRYSTAL: 5, DIAMOND: 6,
  };
  // index → stockpile resource key (what a mined unit becomes)
  var ORE_RESOURCE = ["", "stone", "copper", "iron", "gold", "crystal", "diamond"];
  // index → display color (used by 2D specks + 3D crystals)
  var ORE_COLORS = ["", "#8a8f98", "#b87333", "#7a8390", "#ffcb3a", "#c39bff", "#aef2ff"];

  // Base palette per biome. Slightly desaturated so Boops + events pop.
  var BIOME_COLORS = [
    "#0b1730", // deep water
    "#163a5a", // shallow water
    "#c9b277", // sand
    "#4f8f5a", // grass
    "#2f6b46", // forest
    "#6b6f78", // rock
    "#dfe7f0", // snow
    "#d7b15e", // desert
  ];

  var SEA_LEVEL = 0.4;

  function World(w, h) {
    this.w = w;
    this.h = h;
    var n = w * h;
    this.elev = new Float32Array(n);
    this.moist = new Float32Array(n);
    this.biome = new Uint8Array(n);
    this.flower = new Uint8Array(n); // 0 none, 1..4 growth stage (4 = mature)
    this.tree = new Uint8Array(n); // 0 none, 1 sapling, 2 tree (grown on grass)
    this.nest = new Uint8Array(n); // 0 none, 1..3 structure stage
    this.ore = new Uint8Array(n); // 0 none, 1 gold, 2 diamond (in rock/mountains)
    this.oreAmt = new Uint8Array(n); // remaining units in an ore tile
    this.edits = {}; // sparse elevation overrides {index: value} for save/load
    this.dirtyTiles = []; // indices needing terrain-cache repaint
    this.fullDirty = true; // repaint entire terrain cache next frame
    this.foodList = []; // indices of mature flowers (food)
    this.oreList = []; // indices of ore tiles (sparse — cheap nearest-ore scans)
    this.flowerCount = 0;
    this.treeCount = 0;
    this.nestCount = 0;
    this.oreCount = 0;
    this.seed = "";
  }

  World.prototype.idx = function (x, y) {
    return y * this.w + x;
  };
  World.prototype.inBounds = function (x, y) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  };
  World.prototype.markDirty = function (i) {
    this.dirtyTiles.push(i);
  };

  // Generate terrain from a seed. Island/slab shape via radial falloff so the
  // world floats in cosmic void rather than tiling to the edges.
  World.prototype.generate = function (seed) {
    this.seed = seed;
    var noise = WB.rng.makeNoise(seed);
    var mnoise = WB.rng.makeNoise(seed + ":moist");
    var w = this.w;
    var h = this.h;
    var cx = w / 2;
    var cy = h / 2;
    var maxR = Math.min(w, h) * 0.5;
    var scale = 0.045;
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var i = y * w + x;
        var e = noise.fbm(x * scale, y * scale, 5, 2.0, 0.5);
        // radial falloff (0 center → 1 edge), squared for a flatter middle
        var dx = (x - cx) / maxR;
        var dy = (y - cy) / maxR;
        var d = Math.sqrt(dx * dx + dy * dy);
        // Big landmass: coastline pushed outward, thin sea ring, then void.
        var fall = WB.rng.clamp((d - 0.62) / 0.34, 0, 1);
        e = e - fall * 0.92;
        e = WB.rng.clamp(e, 0, 1);
        this.elev[i] = e;
        this.moist[i] = mnoise.fbm(x * scale * 1.7 + 11, y * scale * 1.7 + 7, 4, 2, 0.5);
      }
    }
    this.edits = {};

    // --- River carving: meander downhill from elevated moist sources ---
    var rRng = WB.rng.mulberry32(WB.rng.hashSeed(seed + ":rivers"));
    var springs = [];
    for (var sy = 4; sy < h - 4; sy += 4) {
      for (var sx = 4; sx < w - 4; sx += 4) {
        var si = sy * w + sx;
        var sElev = this.elev[si];
        var sMoist = this.moist[si];
        if (sElev > 0.52 && sElev < 0.66 && sMoist > 0.35) springs.push({ x: sx, y: sy });
      }
    }
    // Fisher-Yates shuffle and take up to 4 springs
    for (var ki = springs.length - 1; ki > 0; ki--) {
      var ji = (rRng() * (ki + 1)) | 0;
      var tmp = springs[ki]; springs[ki] = springs[ji]; springs[ji] = tmp;
    }
    var numRivers = Math.min(4, springs.length);
    var DIRS4 = [[-1,0],[1,0],[0,-1],[0,1]];
    for (var ri = 0; ri < numRivers; ri++) {
      var rpx = springs[ri].x;
      var rpy = springs[ri].y;
      for (var step = 0; step < 40; step++) {
        if (rpx < 1 || rpy < 1 || rpx >= w - 1 || rpy >= h - 1) break;
        var rpi = rpy * w + rpx;
        if (this.elev[rpi] < SEA_LEVEL) break;
        // Carve cross-shaped channel (3 tiles wide at center)
        var crossOff = [[0,0],[-1,0],[1,0],[0,-1],[0,1]];
        for (var co = 0; co < crossOff.length; co++) {
          var cni = (rpy + crossOff[co][1]) * w + (rpx + crossOff[co][0]);
          if (cni >= 0 && cni < this.elev.length) {
            this.elev[cni] = Math.max(0, this.elev[cni] - 0.075);
          }
        }
        // Flow to lowest neighbor (+ noise for meandering)
        var bestRx = -1, bestRy = -1, bestRe = Infinity;
        for (var di = 0; di < 4; di++) {
          var rnx = rpx + DIRS4[di][0];
          var rny = rpy + DIRS4[di][1];
          if (rnx < 0 || rny < 0 || rnx >= w || rny >= h) continue;
          var rne = this.elev[rny * w + rnx] + rRng() * 0.13;
          if (rne < bestRe) { bestRe = rne; bestRx = rnx; bestRy = rny; }
        }
        if (bestRx < 0) break;
        rpx = bestRx; rpy = bestRy;
      }
    }

    // --- Inland ponds: depress small circles on mid-elevation land ---
    var pRng = WB.rng.mulberry32(WB.rng.hashSeed(seed + ":ponds"));
    var numPonds = 2 + (pRng() * 3 | 0);
    var pondPlaced = 0;
    for (var pa = 0; pa < 250 && pondPlaced < numPonds; pa++) {
      var ppx = (4 + pRng() * (w - 8)) | 0;
      var ppy = (4 + pRng() * (h - 8)) | 0;
      var ppe = this.elev[ppy * w + ppx];
      if (ppe < 0.48 || ppe > 0.64) continue;
      for (var poy = -2; poy <= 2; poy++) {
        for (var pox = -2; pox <= 2; pox++) {
          var pdist = Math.sqrt(pox * pox + poy * poy);
          if (pdist > 2.2) continue;
          var pcx = ppx + pox;
          var pcy = ppy + poy;
          if (pcx < 1 || pcy < 1 || pcx >= w - 1 || pcy >= h - 1) continue;
          var pci = pcy * w + pcx;
          this.elev[pci] = Math.max(0, this.elev[pci] - 0.20 * (1 - pdist / 2.5));
        }
      }
      pondPlaced++;
    }

    this.recomputeBiomes();
    this.flower.fill(0);
    this.tree.fill(0);
    this.nest.fill(0);
    this.ore.fill(0);
    this.oreAmt.fill(0);
    this.foodList.length = 0;
    this.oreList.length = 0;
    this.flowerCount = 0;
    this.treeCount = 0;
    this.nestCount = 0;
    this.oreCount = 0;
    // Ore veins: six types seeded into rock/snow uplands. High peaks favor the
    // precious gems (gold/crystal/diamond); lower rock yields utility stock
    // (stone/copper/iron). Each node holds a finite amount.
    var orng = WB.rng.mulberry32(WB.rng.hashSeed(seed + ":ore"));
    for (var oi = 0; oi < this.biome.length; oi++) {
      var ob = this.biome[oi];
      if (ob !== BIOME.ROCK && ob !== BIOME.SNOW) continue;
      var dens = ob === BIOME.SNOW ? 0.22 : 0.16; // fraction of uplands that bear ore
      if (orng() >= dens) continue;
      var r = orng();
      var high = this.elev[oi] > 0.78 || ob === BIOME.SNOW;
      var type, amt;
      if (high) {
        if (r < 0.06)      { type = ORE.DIAMOND; amt = 1 + (orng() * 2 | 0); }
        else if (r < 0.16) { type = ORE.CRYSTAL; amt = 2 + (orng() * 3 | 0); }
        else if (r < 0.34) { type = ORE.GOLD;    amt = 3 + (orng() * 4 | 0); }
        else if (r < 0.62) { type = ORE.IRON;    amt = 5 + (orng() * 5 | 0); }
        else               { type = ORE.STONE;   amt = 6 + (orng() * 6 | 0); }
      } else {
        if (r < 0.015)     { type = ORE.DIAMOND; amt = 1 + (orng() * 2 | 0); }
        else if (r < 0.05) { type = ORE.CRYSTAL; amt = 2 + (orng() * 2 | 0); }
        else if (r < 0.13) { type = ORE.GOLD;    amt = 3 + (orng() * 4 | 0); }
        else if (r < 0.34) { type = ORE.IRON;    amt = 4 + (orng() * 5 | 0); }
        else if (r < 0.60) { type = ORE.COPPER;  amt = 5 + (orng() * 5 | 0); }
        else               { type = ORE.STONE;   amt = 6 + (orng() * 6 | 0); }
      }
      this.ore[oi] = type;
      this.oreAmt[oi] = amt;
      this.oreList.push(oi);
      this.oreCount++;
    }
    // Forests start wooded: scatter grown trees so the canopy reads immediately.
    var tnoise = WB.rng.makeNoise(seed + ":tree");
    for (var ti = 0; ti < this.biome.length; ti++) {
      var bx = ti % this.w;
      var by = (ti / this.w) | 0;
      if (this.biome[ti] === BIOME.FOREST && tnoise.value2(bx * 0.6, by * 0.6) > 0.42) {
        this.tree[ti] = 2;
        this.treeCount++;
      }
    }
    this.fullDirty = true;
  };

  World.prototype.recomputeBiomes = function () {
    for (var i = 0; i < this.elev.length; i++) {
      this.biome[i] = this.biomeFor(this.elev[i], this.moist[i]);
    }
  };

  World.prototype.biomeFor = function (e, m) {
    if (e < SEA_LEVEL - 0.08) return BIOME.DEEP;
    if (e < SEA_LEVEL) return BIOME.SHALLOW;
    if (e < SEA_LEVEL + 0.05) return BIOME.SAND;
    if (e > 0.82) return BIOME.SNOW;
    if (e > 0.7) return BIOME.ROCK;
    if (m < 0.3 && e < 0.66) return BIOME.DESERT; // dry lowland → desert
    if (m > 0.55 && e < 0.68) return BIOME.FOREST;
    return BIOME.GRASS;
  };

  World.prototype.isWater = function (x, y) {
    if (!this.inBounds(x, y)) return true;
    var b = this.biome[y * this.w + x];
    return b === BIOME.DEEP || b === BIOME.SHALLOW;
  };

  // Boops walk on land only.
  World.prototype.walkable = function (x, y) {
    if (!this.inBounds(x, y)) return false;
    var b = this.biome[y * this.w + x];
    return b >= BIOME.SAND;
  };

  World.prototype.isFertile = function (i) {
    var b = this.biome[i];
    return b === BIOME.GRASS || b === BIOME.FOREST;
  };

  // Random walkable tile (for spawning). Returns {x,y} or null.
  World.prototype.randomLand = function (rnd) {
    for (var attempt = 0; attempt < 200; attempt++) {
      var x = (rnd() * this.w) | 0;
      var y = (rnd() * this.h) | 0;
      if (this.walkable(x, y)) return { x: x, y: y };
    }
    return null;
  };

  // Grow / spread boopflowers on fertile land. Called by the sim each tick;
  // `rate` scales spawn attempts (rain boosts it). Keeps a food index list.
  World.prototype.growFlowers = function (rnd, attempts) {
    var n = this.elev.length;
    for (var k = 0; k < attempts; k++) {
      var i = (rnd() * n) | 0;
      if (!this.isFertile(i)) continue;
      var st = this.flower[i];
      if (st === 0) {
        // seed a sprout, but only near existing flowers or occasionally fresh
        this.flower[i] = 1;
        this.markDirty(i);
      } else if (st < 4) {
        this.flower[i] = st + 1;
        this.markDirty(i);
        if (this.flower[i] === 4) {
          this.foodList.push(i);
          this.flowerCount++;
        }
      }
    }
  };

  World.prototype.plantFlowerAt = function (x, y) {
    if (!this.inBounds(x, y)) return false;
    var i = y * this.w + x;
    if (!this.isFertile(i)) return false;
    if (this.flower[i] < 4) {
      var wasMature = this.flower[i] === 4;
      this.flower[i] = 4;
      if (!wasMature) {
        this.foodList.push(i);
        this.flowerCount++;
      }
      this.markDirty(i);
      return true;
    }
    return false;
  };

  // A Boop eats the mature flower at tile index i. Returns energy gained.
  World.prototype.eatFlower = function (i) {
    if (this.flower[i] === 4) {
      this.flower[i] = 1; // regrows from a sprout
      this.markDirty(i);
      var pos = this.foodList.indexOf(i);
      if (pos >= 0) this.foodList.splice(pos, 1);
      this.flowerCount--;
      return 34;
    }
    return 0;
  };

  // Grow / spread trees on grassland (slow; forests are pre-wooded).
  World.prototype.growTrees = function (rnd, attempts) {
    var n = this.elev.length;
    for (var k = 0; k < attempts; k++) {
      var i = (rnd() * n) | 0;
      var b = this.biome[i];
      if (b !== WB.BIOME.GRASS && b !== WB.BIOME.FOREST) continue;
      if (this.tree[i] === 0) {
        this.tree[i] = 1;
        this.treeCount++;
        this.markDirty(i);
      } else if (this.tree[i] === 1) {
        this.tree[i] = 2;
        this.markDirty(i);
      }
    }
  };

  World.prototype.plantTreeAt = function (x, y) {
    if (!this.inBounds(x, y)) return false;
    var i = y * this.w + x;
    var b = this.biome[i];
    if (b !== WB.BIOME.GRASS && b !== WB.BIOME.FOREST) return false;
    if (this.tree[i] < 2) {
      if (this.tree[i] === 0) this.treeCount++;
      this.tree[i] = 2;
      this.markDirty(i);
      return true;
    }
    return false;
  };

  // Nearest ore tile (gold/diamond) within radius, scanning the sparse oreList.
  // type: optional filter (1 gold, 2 diamond); returns {x,y,idx,type} or null.
  World.prototype.nearestOre = function (x, y, r, type) {
    var best = null;
    var bestD = r * r;
    for (var k = 0; k < this.oreList.length; k++) {
      var idx = this.oreList[k];
      if (this.ore[idx] === 0) continue;
      if (type && this.ore[idx] !== type) continue;
      var ox = idx % this.w;
      var oy = (idx / this.w) | 0;
      var dx = ox + 0.5 - x;
      var dy = oy + 0.5 - y;
      var d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = { x: ox + 0.5, y: oy + 0.5, idx: idx, type: this.ore[idx] };
      }
    }
    return best;
  };

  // Mine one unit from an ore tile. Returns ore type (1 gold, 2 diamond) or 0.
  World.prototype.mineOre = function (idx) {
    if (idx == null || this.ore[idx] === 0) return 0;
    var type = this.ore[idx];
    if (this.oreAmt[idx] > 0) this.oreAmt[idx]--;
    if (this.oreAmt[idx] <= 0) {
      this.ore[idx] = 0;
      var p = this.oreList.indexOf(idx);
      if (p >= 0) this.oreList.splice(p, 1);
      this.oreCount--;
      this.markDirty(idx);
    }
    return type;
  };

  // Nearest water tile (river/pond/sea) within radius — bounded local scan.
  // Boops drink at the shore (movement collision keeps them on land).
  World.prototype.nearestWater = function (x, y, r) {
    var best = null;
    var bestD = Infinity;
    var x0 = Math.max(0, (x - r) | 0);
    var x1 = Math.min(this.w - 1, (x + r) | 0);
    var y0 = Math.max(0, (y - r) | 0);
    var y1 = Math.min(this.h - 1, (y + r) | 0);
    for (var ty = y0; ty <= y1; ty++) {
      for (var tx = x0; tx <= x1; tx++) {
        var b = this.biome[ty * this.w + tx];
        if (b === BIOME.SHALLOW || b === BIOME.DEEP) {
          var dx = tx + 0.5 - x;
          var dy = ty + 0.5 - y;
          var d = dx * dx + dy * dy;
          if (d < bestD) { bestD = d; best = { x: tx + 0.5, y: ty + 0.5 }; }
        }
      }
    }
    return best;
  };

  // Nearest mature tree (stage 2) within radius — bounded local scan.
  World.prototype.nearestMatureTree = function (x, y, r) {
    var best = null;
    var bestD = Infinity;
    var x0 = Math.max(0, (x - r) | 0);
    var x1 = Math.min(this.w - 1, (x + r) | 0);
    var y0 = Math.max(0, (y - r) | 0);
    var y1 = Math.min(this.h - 1, (y + r) | 0);
    for (var ty = y0; ty <= y1; ty++) {
      for (var tx = x0; tx <= x1; tx++) {
        var i = ty * this.w + tx;
        if (this.tree[i] === 2) {
          var dx = tx + 0.5 - x;
          var dy = ty + 0.5 - y;
          var d = dx * dx + dy * dy;
          if (d < bestD) { bestD = d; best = { x: tx + 0.5, y: ty + 0.5, idx: i }; }
        }
      }
    }
    return best;
  };

  // Chop a mature tree: fells it (back to nothing). Returns 1 (wood) or 0.
  World.prototype.chopTree = function (idx) {
    if (idx == null || this.tree[idx] !== 2) return 0;
    this.tree[idx] = 0;
    this.treeCount--;
    this.markDirty(idx);
    return 1;
  };

  // Build / upgrade a nest at a tile (settlement progression).
  World.prototype.buildNest = function (x, y) {
    if (!this.inBounds(x, y)) return;
    var i = y * this.w + x;
    if (!this.walkable(x, y)) return;
    if (this.nest[i] === 0) this.nestCount++;
    if (this.nest[i] < 3) {
      this.nest[i] = this.nest[i] + 1;
      this.markDirty(i);
    }
  };

  World.prototype.nearestNest = function (x, y, maxR) {
    // cheap bounded spiral scan
    var best = null;
    var bestD = Infinity;
    var r = maxR || 24;
    var x0 = Math.max(0, (x - r) | 0);
    var x1 = Math.min(this.w - 1, (x + r) | 0);
    var y0 = Math.max(0, (y - r) | 0);
    var y1 = Math.min(this.h - 1, (y + r) | 0);
    for (var ty = y0; ty <= y1; ty++) {
      for (var tx = x0; tx <= x1; tx++) {
        if (this.nest[ty * this.w + tx] > 0) {
          var dx = tx + 0.5 - x;
          var dy = ty + 0.5 - y;
          var d = dx * dx + dy * dy;
          if (d < bestD) {
            bestD = d;
            best = { x: tx + 0.5, y: ty + 0.5 };
          }
        }
      }
    }
    return best;
  };

  // God tool: raise/lower terrain in a radius, recompute local biomes.
  World.prototype.raiseLower = function (cx, cy, delta, radius) {
    var r = radius || 3;
    var x0 = Math.max(0, (cx - r) | 0);
    var x1 = Math.min(this.w - 1, (cx + r) | 0);
    var y0 = Math.max(0, (cy - r) | 0);
    var y1 = Math.min(this.h - 1, (cy + r) | 0);
    for (var ty = y0; ty <= y1; ty++) {
      for (var tx = x0; tx <= x1; tx++) {
        var dx = tx - cx;
        var dy = ty - cy;
        var dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > r) continue;
        var i = ty * this.w + tx;
        var falloff = 1 - dist / r;
        var ne = WB.rng.clamp(this.elev[i] + delta * falloff, 0, 1);
        this.elev[i] = ne;
        this.edits[i] = ne;
        this.biome[i] = this.biomeFor(ne, this.moist[i]);
        // water kills flowers/nests
        if (this.biome[i] <= BIOME.SHALLOW) {
          if (this.flower[i] === 4) {
            var p = this.foodList.indexOf(i);
            if (p >= 0) this.foodList.splice(p, 1);
            this.flowerCount--;
          }
          if (this.flower[i] > 0) this.flower[i] = 0;
          if (this.tree[i] > 0) {
            this.tree[i] = 0;
            this.treeCount--;
          }
          if (this.nest[i] > 0) {
            this.nest[i] = 0;
            this.nestCount--;
          }
          if (this.ore[i] > 0) {
            this.ore[i] = 0;
            this.oreAmt[i] = 0;
            var op = this.oreList.indexOf(i);
            if (op >= 0) this.oreList.splice(op, 1);
            this.oreCount--;
          }
        }
        this.markDirty(i);
      }
    }
  };

  // Meteor impact: crater + scattered sprouts.
  World.prototype.impact = function (cx, cy, power) {
    this.raiseLower(cx, cy, -power, 4);
    for (var k = 0; k < 10; k++) {
      var ang = Math.random() * Math.PI * 2;
      var rad = 3 + Math.random() * 4;
      var tx = (cx + Math.cos(ang) * rad) | 0;
      var ty = (cy + Math.sin(ang) * rad) | 0;
      this.plantFlowerAt(tx, ty);
    }
  };

  WB.World = World;
  WB.BIOME = BIOME;
  WB.BIOME_COLORS = BIOME_COLORS;
  WB.ORE = ORE;
  WB.ORE_RESOURCE = ORE_RESOURCE;
  WB.ORE_COLORS = ORE_COLORS;
  WB.SEA_LEVEL = SEA_LEVEL;
})((window.WB = window.WB || {}));
