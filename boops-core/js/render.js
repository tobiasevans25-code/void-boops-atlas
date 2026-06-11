/* WorldBox Boops — renderer. Canvas 2D, tuned for modest hardware:
   - terrain (biomes + flowers + nests) is painted into an OFFSCREEN cache and
     only dirty tiles are repainted, so per-frame cost is dominated by Boops.
   - Boop motion is interpolated between fixed sim steps for smoothness.
   - a quality auto-scaler trims stars/particles if the frame rate dips.
   The renderer never mutates sim state. */
(function (WB) {
  "use strict";

  var TC = 10; // px per tile in the terrain cache

  var R = {
    canvas: null,
    ctx: null,
    W: 0,
    H: 0,
    dpr: 1,
    sim: null,
    cam: { cx: 0, cy: 0, zoom: 10 },
    terrain: null,
    tctx: null,
    stars: [],
    quality: 1,
    selected: null,
    hover: null,
    _time: 0,
  };

  function biomeColor(b) {
    return WB.BIOME_COLORS[b];
  }

  // cheap deterministic per-tile hash → [0,1) for scattering decorations
  function hashTile(x, y) {
    var h = (Math.imul(x, 92837111) ^ Math.imul(y, 689287499)) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  R.init = function (canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.resize();
  };

  R.setSim = function (sim) {
    this.sim = sim;
    var w = sim.world;
    this.terrain = document.createElement("canvas");
    this.terrain.width = w.w * TC;
    this.terrain.height = w.h * TC;
    this.tctx = this.terrain.getContext("2d");
    w.fullDirty = true;
    // Frame the island: open zoomed-in enough that Boops read as creatures
    // (≈ 84 tiles across), but never more zoomed-out than fitting the world.
    this.cam.cx = w.w / 2;
    this.cam.cy = w.h / 2;
    var fit = Math.min(this.W / w.w, this.H / w.h);
    this.cam.zoom = Math.min(40, Math.max(fit, this.W / 72));
    this._paintAllTerrain();
  };

  R.resize = function () {
    var dpr = Math.min(window.devicePixelRatio || 1, 1.25); // cap DPR for perf
    this.dpr = dpr;
    var w = window.innerWidth;
    var h = window.innerHeight;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.canvas.style.width = w + "px";
    this.canvas.style.height = h + "px";
    this.W = this.canvas.width;
    this.H = this.canvas.height;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this._makeStars();
  };

  R._makeStars = function () {
    var count = Math.floor((this.W * this.H) / 9000);
    count = Math.min(count, 420);
    this.stars = [];
    for (var i = 0; i < count; i++) {
      this.stars.push({
        x: Math.random() * this.W,
        y: Math.random() * this.H,
        r: Math.random() * 1.3 + 0.2,
        tw: Math.random() * Math.PI * 2,
        sp: 0.5 + Math.random() * 1.5,
        depth: 0.2 + Math.random() * 0.8,
      });
    }
  };

  // ---- terrain cache ----
  R._paintTile = function (i) {
    var w = this.sim.world;
    var x = i % w.w;
    var y = (i / w.w) | 0;
    var c = this.tctx;
    c.fillStyle = biomeColor(w.biome[i]);
    c.fillRect(x * TC, y * TC, TC, TC);
    // subtle tile shading for depth
    var e = w.elev[i];
    c.fillStyle = "rgba(255,255,255," + (e * 0.06).toFixed(3) + ")";
    c.fillRect(x * TC, y * TC, TC, 2);
    // flower
    var fl = w.flower[i];
    if (fl > 0) {
      var s = fl / 4;
      c.fillStyle = fl === 4 ? "#e9a8d8" : "rgba(150,210,150,0.8)";
      var fx = x * TC + TC / 2;
      var fy = y * TC + TC / 2;
      var rad = 1 + s * 2.4;
      c.beginPath();
      c.arc(fx, fy, rad, 0, Math.PI * 2);
      c.fill();
      if (fl === 4) {
        c.fillStyle = "rgba(255,240,180,0.9)";
        c.beginPath();
        c.arc(fx, fy, 1, 0, Math.PI * 2);
        c.fill();
      }
    }
    // trees / grass tufts / desert cacti / rock striations / snow shimmer (baked into cache)
    var bm = w.biome[i];
    var tr = w.tree[i];
    var ox = x * TC;
    var oy = y * TC;
    if (tr > 0) {
      var th = tr === 2 ? 1 : 0.6;
      // trunk
      c.fillStyle = "#5a3f2a";
      c.fillRect(ox + TC / 2 - 0.6, oy + TC * (0.62 - 0.12 * th), 1.4, TC * (0.3 * th + 0.12));
      // canopy
      var cr = TC * (0.26 + 0.12 * th);
      c.fillStyle = bm === WB.BIOME.FOREST ? "#27583a" : "#356b41";
      c.beginPath();
      c.arc(ox + TC / 2, oy + TC * (0.46 - 0.06 * th), cr, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "rgba(255,255,255,0.08)";
      c.beginPath();
      c.arc(ox + TC / 2 - cr * 0.3, oy + TC * (0.42 - 0.06 * th), cr * 0.5, 0, Math.PI * 2);
      c.fill();
      // forest floor undergrowth dots
      if (bm === WB.BIOME.FOREST) {
        var hfu = hashTile(x + 7, y + 3);
        if (hfu > 0.6) {
          c.fillStyle = "rgba(10,40,20,0.4)";
          c.fillRect(ox + hfu * (TC - 2), oy + TC * 0.8, 1.5, 1.5);
        }
      }
    } else if (bm === WB.BIOME.GRASS) {
      var hg = hashTile(x, y);
      if (hg < 0.55) {
        c.strokeStyle = "rgba(120,180,110,0.5)";
        c.lineWidth = 0.8;
        var gx = ox + 2 + hg * (TC - 4);
        c.beginPath();
        c.moveTo(gx, oy + TC - 2);
        c.lineTo(gx - 1, oy + TC - 5);
        c.moveTo(gx + 2, oy + TC - 2);
        c.lineTo(gx + 3, oy + TC - 5);
        c.stroke();
      }
    } else if (bm === WB.BIOME.DESERT) {
      var hd = hashTile(x, y);
      var hd2 = hashTile(x + 11, y + 5);
      if (hd < 0.1) {
        // cactus
        c.fillStyle = "#4f8a55";
        c.fillRect(ox + TC / 2 - 0.8, oy + TC * 0.4, 1.8, TC * 0.45);
        c.fillRect(ox + TC / 2 - 2.6, oy + TC * 0.5, 1.4, TC * 0.18);
        c.fillRect(ox + TC / 2 + 1.2, oy + TC * 0.46, 1.4, TC * 0.2);
      } else if (hd < 0.3) {
        // pebble scatter
        c.fillStyle = "rgba(140,108,52,0.5)";
        c.fillRect(ox + hd * TC * 0.8, oy + hd2 * TC * 0.7, 1.2, 0.8);
        c.fillStyle = "rgba(130,98,40,0.3)";
        c.fillRect(ox + hd2 * TC * 0.6 + 2, oy + hd * TC * 0.5 + 2, 0.8, 1.0);
      } else {
        // fine sand ripple
        c.fillStyle = "rgba(190,155,75,0.2)";
        c.fillRect(ox + 1, oy + TC * (0.3 + hd * 0.4), TC - 2, 0.6);
      }
    } else if (bm === WB.BIOME.ROCK) {
      // Stratification lines — give rock a layered geology look
      var hr = hashTile(x, y);
      var hr2 = hashTile(x + 4, y + 8);
      c.strokeStyle = "rgba(255,255,255,0.13)";
      c.lineWidth = 0.7;
      c.beginPath();
      c.moveTo(ox, oy + TC * (0.3 + hr * 0.15));
      c.lineTo(ox + TC, oy + TC * (0.3 + hr * 0.15 + hr2 * 0.04));
      c.stroke();
      c.strokeStyle = "rgba(0,0,0,0.14)";
      c.beginPath();
      c.moveTo(ox, oy + TC * (0.6 + hr2 * 0.12));
      c.lineTo(ox + TC, oy + TC * (0.6 + hr2 * 0.12 + hr * 0.03));
      c.stroke();
    } else if (bm === WB.BIOME.SNOW) {
      // Subtle blue-white shimmer variation
      var hs = hashTile(x + 2, y + 6);
      if (hs > 0.5) {
        c.fillStyle = "rgba(200,220,255," + (hs * 0.12).toFixed(2) + ")";
        c.fillRect(ox + 1, oy + 1, TC - 2, TC - 2);
      }
    } else if (bm === WB.BIOME.SAND) {
      // Wave-arc marks near water edge
      var hs2 = hashTile(x + 9, y + 1);
      if (hs2 > 0.65) {
        c.strokeStyle = "rgba(180,155,80,0.3)";
        c.lineWidth = 0.6;
        c.beginPath();
        c.arc(ox + TC * (0.2 + hs2 * 0.6), oy + TC * (0.4 + hs2 * 0.3), TC * 0.35, 0, Math.PI);
        c.stroke();
      }
    }

    // nest
    var ne = w.nest[i];
    if (ne > 0) {
      c.fillStyle = "rgba(40,30,24,0.85)";
      var nx = x * TC + 1;
      var ny = y * TC + 1;
      c.fillRect(nx, ny, TC - 2, TC - 2);
      c.fillStyle = ne >= 3 ? "#9fe3d2" : ne >= 2 ? "#d9b88a" : "#8b9dd6";
      c.fillRect(nx + 1, ny + 1, TC - 4, TC - 4);
      c.fillStyle = "rgba(255,255,255,0.25)";
      c.fillRect(nx + 1, ny + 1, TC - 4, 1);
    }

    // ore vein — a small speck colored by ore type (stone…diamond)
    var orr = w.ore[i];
    if (orr > 0) {
      var oxc = x * TC + TC / 2;
      var oyc = y * TC + TC / 2;
      c.fillStyle = (WB.ORE_COLORS && WB.ORE_COLORS[orr]) || "#ffcb3a";
      c.beginPath();
      c.arc(oxc, oyc, orr >= 4 ? 1.9 : 1.5, 0, Math.PI * 2); // gems a touch bigger
      c.fill();
      c.fillStyle = "rgba(255,255,255,0.8)";
      c.fillRect(oxc - 0.6, oyc - 0.6, 1, 1);
    }
  };

  R._paintAllTerrain = function () {
    var w = this.sim.world;
    for (var i = 0; i < w.biome.length; i++) this._paintTile(i);
    w.fullDirty = false;
    w.dirtyTiles.length = 0;
  };

  R._flushDirty = function () {
    var w = this.sim.world;
    if (w.fullDirty) {
      this._paintAllTerrain();
      return;
    }
    var d = w.dirtyTiles;
    if (d.length === 0) return;
    for (var k = 0; k < d.length; k++) this._paintTile(d[k]);
    d.length = 0;
  };

  // ---- coordinate transforms ----
  R.worldToScreen = function (wx, wy) {
    return {
      x: (wx - this.cam.cx) * this.cam.zoom + this.W / 2,
      y: (wy - this.cam.cy) * this.cam.zoom + this.H / 2,
    };
  };
  R.screenToWorld = function (sx, sy) {
    return {
      x: (sx * this.dpr - this.W / 2) / this.cam.zoom + this.cam.cx,
      y: (sy * this.dpr - this.H / 2) / this.cam.zoom + this.cam.cy,
    };
  };

  R.panBy = function (dxCss, dyCss) {
    this.cam.cx -= (dxCss * this.dpr) / this.cam.zoom;
    this.cam.cy -= (dyCss * this.dpr) / this.cam.zoom;
    this._clampCam();
  };
  R.zoomAt = function (cssX, cssY, factor) {
    var before = this.screenToWorld(cssX, cssY);
    this.cam.zoom = WB.rng.clamp(this.cam.zoom * factor, 3, 48);
    var after = this.screenToWorld(cssX, cssY);
    this.cam.cx += before.x - after.x;
    this.cam.cy += before.y - after.y;
    this._clampCam();
  };
  R._clampCam = function () {
    var w = this.sim.world;
    this.cam.cx = WB.rng.clamp(this.cam.cx, 0, w.w);
    this.cam.cy = WB.rng.clamp(this.cam.cy, 0, w.h);
  };
  R.focus = function (b) {
    if (!b) return;
    this.cam.cx = b.x;
    this.cam.cy = b.y;
    this._clampCam();
  };

  // pick nearest boop to a CSS-space point, within tolerance
  R.pick = function (cssX, cssY) {
    var wpt = this.screenToWorld(cssX, cssY);
    var best = null;
    var bestD = (14 / this.cam.zoom) * (14 / this.cam.zoom) + 0.6;
    var bs = this.sim.boops;
    for (var i = 0; i < bs.length; i++) {
      var dx = bs[i].x - wpt.x;
      var dy = bs[i].y - wpt.y;
      var d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = bs[i];
      }
    }
    return best;
  };

  // ---- main draw ----
  R.draw = function (alpha) {
    var ctx = this.ctx;
    var sim = this.sim;
    this._time += 0.016;

    // quality auto-scale
    if (sim.fps && sim.fps < 38) this.quality = 0;
    else if (sim.fps > 52) this.quality = 1;

    // backdrop
    var g = ctx.createLinearGradient(0, 0, 0, this.H);
    g.addColorStop(0, "#05070f");
    g.addColorStop(1, "#0a0a16");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, this.W, this.H);

    this._drawStars();

    this._flushDirty();

    // floating-slab glow under the world
    var tl = this.worldToScreen(0, 0);
    var br = this.worldToScreen(sim.world.w, sim.world.h);
    var pad = 26 * this.dpr;
    ctx.save();
    ctx.shadowColor = "rgba(125,211,192,0.18)";
    ctx.shadowBlur = 60 * this.dpr;
    ctx.fillStyle = "rgba(10,20,30,0.6)";
    ctx.fillRect(tl.x - pad, tl.y - pad, br.x - tl.x + pad * 2, br.y - tl.y + pad * 2);
    ctx.restore();

    // terrain
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      this.terrain,
      0, 0, this.terrain.width, this.terrain.height,
      tl.x, tl.y, br.x - tl.x, br.y - tl.y
    );

    this._drawHiZoomDetail();
    this._drawCows(alpha);
    this._drawBoops(alpha);
    this._drawCarry(alpha);
    this._drawStatus(alpha);
    this._drawParticles();
    this._drawShockwaves();
    this._drawWeatherAndLight();
    this._drawColorGrading();
    this._drawMotes();
    this._drawBubbles();
    this._drawUFO();
    this._drawSelection();
    this._drawGlassOverlay();
  };

  // Cows (2D): little spotted ovals grazing the grassland.
  R._drawCows = function (alpha) {
    var sim = this.sim;
    if (!sim.cows || !sim.cows.length || this.cam.zoom < 5) return;
    var ctx = this.ctx;
    var z = this.cam.zoom;
    var r = Math.max(2.5, z * 0.42) * this.dpr;
    for (var i = 0; i < sim.cows.length; i++) {
      var cow = sim.cows[i];
      var ix = cow.px != null ? cow.px + (cow.x - cow.px) * alpha : cow.x;
      var iy = cow.py != null ? cow.py + (cow.y - cow.py) * alpha : cow.y;
      var p = this.worldToScreen(ix, iy);
      if (p.x < -20 || p.y < -20 || p.x > this.W + 20 || p.y > this.H + 20) continue;
      // body
      ctx.fillStyle = "#f2efe8";
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, r * 1.2, r * 0.85, 0, 0, Math.PI * 2);
      ctx.fill();
      // spots
      ctx.fillStyle = "rgba(60,48,38,0.85)";
      ctx.beginPath();
      ctx.arc(p.x - r * 0.4, p.y - r * 0.2, r * 0.32, 0, Math.PI * 2);
      ctx.arc(p.x + r * 0.45, p.y + r * 0.25, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
      // head dot
      ctx.fillStyle = "#f6f4ee";
      ctx.beginPath();
      ctx.arc(p.x + r * 1.1, p.y - r * 0.2, r * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  // Carried-resource markers (2D): a small colored pip above hauling Boops.
  R._drawCarry = function (alpha) {
    if (this.cam.zoom < 6) return;
    var ctx = this.ctx;
    var bs = this.sim.boops;
    var r = Math.max(2, this.cam.zoom * 0.22) * this.dpr;
    var COL = { wood: "#9a6433", gold: "#ffcb3a", diamond: "#aef2ff", milk: "#f4f4ee" };
    for (var i = 0; i < bs.length; i++) {
      var b = bs[i];
      if (!b.carry) continue;
      var ix = b.px != null ? b.px + (b.x - b.px) * alpha : b.x;
      var iy = b.py != null ? b.py + (b.y - b.py) * alpha : b.y;
      var p = this.worldToScreen(ix, iy);
      if (p.x < -20 || p.y < -20 || p.x > this.W + 20 || p.y > this.H + 20) continue;
      var yy = p.y - this.cam.zoom * 0.9 * this.dpr;
      ctx.fillStyle = COL[b.carry.type] || "#ffffff";
      ctx.fillRect(p.x - r, yy - r, r * 2, r * 2);
      ctx.strokeStyle = "rgba(0,0,0,0.4)";
      ctx.lineWidth = this.dpr;
      ctx.strokeRect(p.x - r, yy - r, r * 2, r * 2);
    }
  };

  // Status glyphs (2D): a small activity icon floating over each busy Boop so
  // the whole society's behaviour reads at a glance. Zoom-gated for clarity+perf.
  R._drawStatus = function (alpha) {
    var z = this.cam.zoom;
    if (z < 9 || !WB.boops || !WB.boops.glyph) return;
    var ctx = this.ctx;
    var bs = this.sim.boops;
    var size = Math.min(22, z * 0.9) * this.dpr;
    ctx.font = size + "px -apple-system, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    var dy = (z * 1.5 + 8) * this.dpr;
    for (var i = 0; i < bs.length; i++) {
      var b = bs[i];
      var g = WB.boops.glyph(b);
      if (!g) continue;
      var ix = b.px != null ? b.px + (b.x - b.px) * alpha : b.x;
      var iy = b.py != null ? b.py + (b.y - b.py) * alpha : b.y;
      var p = this.worldToScreen(ix, iy);
      if (p.x < -20 || p.y < -20 || p.x > this.W + 20 || p.y > this.H + 20) continue;
      ctx.fillText(g, p.x, p.y - dy);
    }
    ctx.textBaseline = "alphabetic";
  };

  R._drawStars = function () {
    var ctx = this.ctx;
    var n = this.quality ? this.stars.length : (this.stars.length * 0.5) | 0;
    var camX = this.cam.cx * this.cam.zoom;
    var camY = this.cam.cy * this.cam.zoom;
    for (var i = 0; i < n; i++) {
      var s = this.stars[i];
      var tw = 0.5 + 0.5 * Math.sin(this._time * s.sp + s.tw);
      var px = ((s.x - camX * 0.03 * s.depth) % this.W + this.W) % this.W;
      var py = ((s.y - camY * 0.03 * s.depth) % this.H + this.H) % this.H;
      ctx.globalAlpha = 0.25 + tw * 0.6;
      ctx.fillStyle = "#cfe6ff";
      ctx.beginPath();
      ctx.arc(px, py, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };

  R._drawBoops = function (alpha) {
    var ctx = this.ctx;
    var bs = this.sim.boops;
    var z = this.cam.zoom;
    var bodyR = Math.max(2.4, z * 0.4) * this.dpr;
    // LOD tiers: 0=dots, 1=standard form, 2=enhanced (shadow+clothing+expression)
    var lodTier = z < 6 ? 0 : z < 14 ? 1 : 2;
    for (var i = 0; i < bs.length; i++) {
      var b = bs[i];
      var ix = b.px != null ? b.px + (b.x - b.px) * alpha : b.x;
      var iy = b.py != null ? b.py + (b.y - b.py) * alpha : b.y;
      var p = this.worldToScreen(ix, iy);
      if (p.x < -20 || p.y < -20 || p.x > this.W + 20 || p.y > this.H + 20) continue;
      var bob = Math.sin(b.bob) * bodyR * 0.14;
      var mimic = b.hiddenState === "MIMIC_READY";

      // returned-from-abduction: pale cyan outer glow that fades over time
      if (b.returned && b.returnGlow > 0) {
        var rg = Math.min(1, b.returnGlow / 3);
        ctx.globalAlpha = rg * 0.45;
        ctx.fillStyle = "#a0ffe8";
        ctx.beginPath();
        ctx.arc(p.x, p.y + bob, bodyR * 2.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      if (mimic) {
        this._drawMimicBoop(b, p.x, p.y + bob, bodyR);
        continue;
      }

      // god aura — persistent soft golden halo
      if (b.god) {
        ctx.globalAlpha = 0.32 + 0.14 * Math.sin(this._time * 2);
        ctx.fillStyle = "hsl(45,90%,70%)";
        ctx.beginPath();
        ctx.arc(p.x, p.y + bob, bodyR * 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      // social glow — teal tint for friends, hue-matched for regular social
      if (b.socialGlow > 0 && this.quality) {
        ctx.globalAlpha = Math.min(0.5, b.socialGlow);
        var glowHue = (b.friendGlow && b.friendGlow > 0) ? 170 : b.hue;
        ctx.fillStyle = "hsl(" + glowHue + ",70%,72%)";
        ctx.beginPath();
        ctx.arc(p.x, p.y + bob, bodyR * 1.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      if (lodTier === 0) {
        // Tier 0: simple dot
        var lit0 = b.energy < 25 ? b.light - 16 : b.light;
        ctx.fillStyle = "hsl(" + b.hue + "," + b.sat + "%," + lit0 + "%)";
        ctx.beginPath();
        ctx.arc(p.x, p.y + bob, bodyR, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Tier 2: drop shadow under the Boop before drawing body
        if (lodTier === 2) {
          ctx.globalAlpha = 0.28;
          ctx.fillStyle = "rgba(0,0,0,1)";
          ctx.beginPath();
          var shadowY = p.y + bob + bodyR * (b.evo >= 2 ? 1.9 : 1.2);
          ctx.ellipse(p.x + bodyR * 0.15, shadowY, bodyR * 1.1, bodyR * 0.28, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
        this._drawForm(b, p.x, p.y + bob, bodyR, lodTier);
      }

      if (b.god && lodTier > 0) {
        ctx.fillStyle = "hsl(48,95%,72%)";
        this._star(p.x, p.y + bob - bodyR * (b.evo >= 2 ? 2.7 : 1.8), bodyR * 0.5, 5);
      }
    }
  };

  R._drawMimicBoop = function (b, cx, cy, r) {
    var ctx = this.ctx;
    var age = b.hiddenStateAge || 0;
    var fade = age < 0.22 ? 1 : age < 0.45 ? 1 - (age - 0.22) / 0.23 : Math.max(0, 0.16 - (age - 0.45) * 0.95);
    if (fade <= 0) return;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.sin(age * 18) * 0.12);
    ctx.scale(1 + age * 0.9, 1 + age * 1.7);
    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = fade;

    // Outer bloom so the shape feels like it is smearing across the screen.
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.15, r * 2.8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Main silhouette
    ctx.fillStyle = "rgba(245,248,255,0.95)";
    ctx.beginPath();
    ctx.moveTo(-r * 0.32, -r * 1.7);
    ctx.quadraticCurveTo(-r * 0.55, -r * 0.7, -r * 0.46, r * 0.2);
    ctx.quadraticCurveTo(-r * 0.34, r * 1.55, 0, r * 1.8);
    ctx.quadraticCurveTo(r * 0.34, r * 1.55, r * 0.46, r * 0.2);
    ctx.quadraticCurveTo(r * 0.55, -r * 0.7, r * 0.32, -r * 1.7);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.arc(0, -r * 2.05, r * 0.72, 0, Math.PI * 2);
    ctx.fill();

    // Raised arm: the line the rewind will not keep.
    ctx.strokeStyle = "rgba(250,252,255,0.96)";
    ctx.lineWidth = Math.max(1.2, r * 0.2);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(r * 0.12, -r * 0.8);
    ctx.quadraticCurveTo(r * 0.96, -r * 1.62, r * 1.12, -r * 0.32 + Math.sin(age * 26) * r * 0.18);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-r * 0.08, -r * 0.45);
    ctx.quadraticCurveTo(-r * 0.8, 0, -r * 0.56, r * 0.5);
    ctx.stroke();

    ctx.globalAlpha = fade * 0.65;
    ctx.strokeStyle = "rgba(255,255,255,0.88)";
    ctx.beginPath();
    ctx.arc(r * 1.06, -r * 0.54, r * 0.36, Math.PI * 1.1, Math.PI * 2.05);
    ctx.stroke();
    ctx.restore();
  };

  // five-pointed star marker (filled)
  R._star = function (cx, cy, r, points) {
    var ctx = this.ctx;
    ctx.beginPath();
    for (var i = 0; i < points * 2; i++) {
      var rad = i % 2 ? r * 0.45 : r;
      var a = (Math.PI / points) * i - Math.PI / 2;
      var x = cx + Math.cos(a) * rad;
      var y = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  };

  // Draw a Boop according to its evolution stage. cx,cy = body center.
  // lodTier: 1 = standard, 2 = enhanced (expressions, clothing detail).
  R._drawForm = function (b, cx, cy, r, lodTier) {
    var ctx = this.ctx;
    var lit = b.energy < 25 ? b.light - 16 : b.light;
    var body = "hsl(" + b.hue + "," + b.sat + "%," + lit + "%)";
    var dark = "hsl(" + b.hue + "," + b.sat + "%," + Math.max(18, lit - 28) + "%)";
    var accent = "hsl(" + ((b.hue + 35) % 360) + "," + b.sat + "%," + Math.min(lit + 18, 88) + "%)";
    var skin = "hsl(28,42%,72%)";
    var eyeC = "rgba(8,10,14,0.85)";
    var resting = b.state === "rest";
    var playing = b.state === "play";
    var er = Math.max(1, r * 0.14);
    var lod2 = lodTier >= 2;

    function eyes(ex, ey, e, gap) {
      ctx.fillStyle = eyeC;
      if (resting) {
        // closed/sleepy lines
        ctx.fillRect(ex - gap - e, ey, e * 1.6, Math.max(1, e * 0.7));
        ctx.fillRect(ex + gap - e * 0.6, ey, e * 1.6, Math.max(1, e * 0.7));
      } else if (lod2 && (b.mood === "curious" || b.mood === "playful")) {
        // mood-reactive: wide-eyed and bright
        ctx.beginPath();
        ctx.arc(ex - gap, ey, e * 1.25, 0, Math.PI * 2);
        ctx.arc(ex + gap, ey, e * 1.25, 0, Math.PI * 2);
        ctx.fill();
        if (playing) {
          // happy arched brow lines
          ctx.strokeStyle = eyeC;
          ctx.lineWidth = Math.max(0.5, e * 0.55);
          ctx.beginPath();
          ctx.arc(ex - gap, ey - e * 2.2, e * 1.1, Math.PI * 1.15, Math.PI * 1.85);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(ex + gap, ey - e * 2.2, e * 1.1, Math.PI * 1.15, Math.PI * 1.85);
          ctx.stroke();
        }
      } else {
        ctx.beginPath();
        ctx.arc(ex - gap, ey, e, 0, Math.PI * 2);
        ctx.arc(ex + gap, ey, e, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (b.evo === 0) {
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      eyes(cx, cy - r * 0.05, er, r * 0.24);
    } else if (b.evo === 1) {
      ctx.strokeStyle = dark;
      ctx.lineWidth = Math.max(1, r * 0.16);
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.4, cy + r * 0.7);
      ctx.lineTo(cx - r * 0.4, cy + r * 1.15);
      ctx.moveTo(cx + r * 0.4, cy + r * 0.7);
      ctx.lineTo(cx + r * 0.4, cy + r * 1.15);
      ctx.stroke();
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      eyes(cx, cy - r * 0.05, er, r * 0.24);
    } else if (b.evo === 2) {
      var stride = Math.sin(b.bob) * r * 0.3;
      ctx.strokeStyle = dark;
      ctx.lineWidth = Math.max(1, r * 0.18);
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.3, cy + r * 0.6);
      ctx.lineTo(cx - r * 0.3 - stride, cy + r * 1.3);
      ctx.moveTo(cx + r * 0.3, cy + r * 0.6);
      ctx.lineTo(cx + r * 0.3 + stride, cy + r * 1.3);
      ctx.stroke();
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.ellipse(cx, cy + r * 0.25, r * 0.7, r * 0.85, 0, 0, Math.PI * 2);
      ctx.fill();
      // Tier 2: clothing accent stripe on torso
      if (lod2) {
        ctx.fillStyle = accent;
        ctx.fillRect(cx - r * 0.52, cy + r * 0.05, r * 1.04, r * 0.28);
      }
      ctx.fillStyle = skin;
      ctx.beginPath();
      ctx.arc(cx, cy - r * 0.7, r * 0.55, 0, Math.PI * 2);
      ctx.fill();
      eyes(cx, cy - r * 0.72, er * 0.9, r * 0.18);
    } else {
      var s = Math.sin(b.bob) * r * 0.4;
      ctx.lineCap = "round";
      ctx.strokeStyle = dark; // legs
      ctx.lineWidth = Math.max(1.1, r * 0.2);
      ctx.beginPath();
      ctx.moveTo(cx, cy + r * 0.5);
      ctx.lineTo(cx - r * 0.35 - s, cy + r * 1.5);
      ctx.moveTo(cx, cy + r * 0.5);
      ctx.lineTo(cx + r * 0.35 + s, cy + r * 1.5);
      ctx.stroke();
      ctx.strokeStyle = body; // torso
      ctx.lineWidth = Math.max(1.6, r * 0.55);
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.5);
      ctx.lineTo(cx, cy + r * 0.6);
      ctx.stroke();
      // Tier 2: belt/clothing accent for Human
      if (lod2) {
        ctx.strokeStyle = accent;
        ctx.lineWidth = Math.max(0.8, r * 0.14);
        ctx.beginPath();
        ctx.moveTo(cx - r * 0.28, cy + r * 0.05);
        ctx.lineTo(cx + r * 0.28, cy + r * 0.05);
        ctx.stroke();
      }
      ctx.strokeStyle = dark; // arms
      ctx.lineWidth = Math.max(1, r * 0.17);
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.2);
      ctx.lineTo(cx - r * 0.6 + s, cy + r * 0.2);
      ctx.moveTo(cx, cy - r * 0.2);
      ctx.lineTo(cx + r * 0.6 - s, cy + r * 0.2);
      ctx.stroke();
      ctx.lineCap = "butt";
      ctx.fillStyle = skin; // head
      ctx.beginPath();
      ctx.arc(cx, cy - r * 0.95, r * 0.5, 0, Math.PI * 2);
      ctx.fill();
      eyes(cx, cy - r * 0.98, er * 0.8, r * 0.16);
    }
  };

  R._drawParticles = function () {
    var ctx = this.ctx;
    var ps = this.sim.particles;
    var cap = this.quality ? ps.length : Math.min(ps.length, 160);
    for (var i = 0; i < cap; i++) {
      var p = ps[i];
      var s = this.worldToScreen(p.x, p.y);
      var a = Math.max(0, p.life / p.maxLife);
      if (p.kind === "rain") {
        ctx.strokeStyle = "rgba(150,190,230," + (a * 0.5).toFixed(2) + ")";
        ctx.lineWidth = 1 * this.dpr;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x - 2, s.y + 8 * this.dpr);
        ctx.stroke();
      } else if (p.kind === "meteor") {
        ctx.strokeStyle = "rgba(255,210,150," + a.toFixed(2) + ")";
        ctx.lineWidth = p.size * this.dpr;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x - 10 * this.dpr, s.y - 12 * this.dpr);
        ctx.stroke();
      } else if (p.kind === "bird") {
        // Tiny V silhouette — two wing strokes meeting at body center
        if (!this.quality) continue;
        var wing = Math.max(2, this.cam.zoom * 0.22) * this.dpr;
        var flap = Math.sin(this._time * 8 + p.x) * wing * 0.35;
        ctx.globalAlpha = a * 0.55;
        ctx.strokeStyle = "rgba(40,50,70,0.7)";
        ctx.lineWidth = this.dpr * 0.9;
        ctx.beginPath();
        ctx.moveTo(s.x - wing, s.y - flap);
        ctx.lineTo(s.x, s.y);
        ctx.lineTo(s.x + wing, s.y - flap);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (p.kind === "petal") {
        // Small drifting pink/lavender circle
        ctx.globalAlpha = a * 0.55;
        var petalHue = 300 + (p.x * 7) % 60;
        ctx.fillStyle = "hsl(" + petalHue + ",65%,80%)";
        ctx.beginPath();
        ctx.arc(s.x, s.y, p.size * this.dpr * 0.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      } else {
        ctx.globalAlpha = a;
        ctx.fillStyle = "hsl(" + (40 + p.x * 6 % 60) + ",90%,75%)";
        ctx.beginPath();
        ctx.arc(s.x, s.y, p.size * this.dpr, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  };

  R._drawShockwaves = function () {
    var ctx = this.ctx;
    for (var i = 0; i < this.sim.shockwaves.length; i++) {
      var sw = this.sim.shockwaves[i];
      var s = this.worldToScreen(sw.x, sw.y);
      var holy = sw.holy;
      var rad = sw.t * (holy ? this.cam.zoom * 7 : 60) * this.dpr;
      ctx.strokeStyle = holy
        ? "rgba(255,230,150," + ((1 - sw.t) * 0.8).toFixed(2) + ")"
        : "rgba(255,220,170," + ((1 - sw.t) * 0.6).toFixed(2) + ")";
      ctx.lineWidth = (holy ? 2.5 : 2) * this.dpr;
      ctx.beginPath();
      ctx.arc(s.x, s.y, rad, 0, Math.PI * 2);
      ctx.stroke();
    }
  };

  // Speech bubbles floating above Boops (ambient chatter + Talk replies).
  R._drawBubbles = function () {
    var ctx = this.ctx;
    if (this.cam.zoom < 6) return;
    var bubs = this.sim.bubbles;
    var n = Math.min(bubs.length, this.quality ? 28 : 12);
    ctx.font = 12 * this.dpr + "px -apple-system, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (var i = 0; i < n; i++) {
      var bu = bubs[i];
      if (bu.b.dead) continue;
      var p = this.worldToScreen(bu.b.x, bu.b.y);
      if (p.x < 0 || p.y < 0 || p.x > this.W || p.y > this.H) continue;
      var a = bu.t < 0.2 ? bu.t / 0.2 : bu.t > bu.life - 0.4 ? (bu.life - bu.t) / 0.4 : 1;
      a = Math.max(0, Math.min(1, a));
      var txt = bu.text;
      var w = ctx.measureText(txt).width + 12 * this.dpr;
      var h = 18 * this.dpr;
      var by = p.y - (this.cam.zoom * 1.4 + 10) * this.dpr;
      ctx.globalAlpha = a * 0.92;
      ctx.fillStyle = "rgba(14,18,28,0.9)";
      this._roundRect(p.x - w / 2, by - h / 2, w, h, 6 * this.dpr);
      ctx.fill();
      ctx.fillStyle = "#e6ebf2";
      ctx.fillText(txt, p.x, by);
      ctx.globalAlpha = 1;
    }
    ctx.textBaseline = "alphabetic";
  };

  R._roundRect = function (x, y, w, h, r) {
    var ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };

  // Drifting fireflies/motes at night for atmosphere (screen-space, cheap).
  R._drawMotes = function () {
    var night = 1 - this.sim.daylight;
    if (night < 0.25 || !this.quality) return;
    var ctx = this.ctx;
    var n = 26;
    ctx.fillStyle = "rgba(180,230,200,0.8)";
    for (var i = 0; i < n; i++) {
      var t = this._time * 0.4 + i * 1.7;
      var mx = ((Math.sin(t * 0.7 + i) * 0.5 + 0.5) * this.W);
      var my = ((Math.cos(t * 0.5 + i * 2.1) * 0.5 + 0.5) * this.H);
      var tw = 0.4 + 0.6 * Math.sin(this._time * 3 + i);
      ctx.globalAlpha = night * tw * 0.6;
      ctx.beginPath();
      ctx.arc(mx, my, 1.4 * this.dpr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };

  R._drawWeatherAndLight = function () {
    var ctx = this.ctx;
    var sim = this.sim;
    // night tint
    var night = 1 - sim.daylight;
    if (night > 0.02) {
      ctx.fillStyle = "rgba(8,12,34," + (night * 0.5).toFixed(3) + ")";
      ctx.fillRect(0, 0, this.W, this.H);
    }
    // aurora ribbons
    if (sim.weather.aurora > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      for (var r = 0; r < 3; r++) {
        var grd = ctx.createLinearGradient(0, 0, this.W, 0);
        var a = sim.weather.aurora * 0.22;
        grd.addColorStop(0, "rgba(125,211,192,0)");
        grd.addColorStop(0.5, "rgba(139,157,214," + a.toFixed(2) + ")");
        grd.addColorStop(1, "rgba(180,140,220,0)");
        ctx.fillStyle = grd;
        var yy = this.H * (0.12 + r * 0.09) + Math.sin(this._time * 0.6 + r) * 18 * this.dpr;
        ctx.fillRect(0, yy, this.W, 46 * this.dpr);
      }
      ctx.restore();
    }
    // rain darkening
    if (sim.weather.rain > 0.01) {
      ctx.fillStyle = "rgba(20,30,50," + (sim.weather.rain * 0.18).toFixed(3) + ")";
      ctx.fillRect(0, 0, this.W, this.H);
    }
    // flash
    if (sim.flash > 0.01) {
      ctx.fillStyle = "rgba(255,255,255," + (sim.flash * 0.5).toFixed(3) + ")";
      ctx.fillRect(0, 0, this.W, this.H);
    }
    // vignette
    var vg = ctx.createRadialGradient(
      this.W / 2, this.H / 2, this.H * 0.3,
      this.W / 2, this.H / 2, this.H * 0.75
    );
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, "rgba(0,0,0,0.45)");
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, this.W, this.H);
  };

  R._drawSelection = function () {
    var ctx = this.ctx;
    var targets = [];
    if (this.selected) targets.push([this.selected, true]);
    if (this.hover && this.hover !== this.selected) targets.push([this.hover, false]);
    for (var t = 0; t < targets.length; t++) {
      var b = targets[t][0];
      if (b.dead) continue;
      var p = this.worldToScreen(b.x, b.y);
      var r = Math.max(6, this.cam.zoom * 0.5) * this.dpr;
      ctx.strokeStyle = targets[t][1] ? "#7dd3c0" : "rgba(230,235,242,0.5)";
      ctx.lineWidth = 1.5 * this.dpr;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.stroke();
      // label
      ctx.font = 12 * this.dpr + "px -apple-system, system-ui, sans-serif";
      ctx.fillStyle = "rgba(230,235,242,0.95)";
      ctx.textAlign = "center";
      ctx.fillText(b.name, p.x, p.y - r - 4 * this.dpr);
    }
  };

  // Final horror layer: cheap screen-space glass crack + edge pressure.
  // The effect is entirely overlay-based so it costs almost nothing and works
  // in both the calm and horror scenes without touching world simulation.
  R._drawGlassOverlay = function () {
    var sim = this.sim;
    var crack = sim.glassCrack || 0;
    if (crack <= 0.01) return;
    var ctx = this.ctx;
    var pulse = sim.glassPulse || 0;
    var a = Math.min(0.52, crack * 0.26 + pulse * 0.09);

    ctx.save();
    ctx.globalCompositeOperation = "screen";

    // Edge pressure vignette
    var edge = ctx.createRadialGradient(
      this.W / 2, this.H / 2, Math.min(this.W, this.H) * 0.18,
      this.W / 2, this.H / 2, Math.max(this.W, this.H) * 0.58
    );
    edge.addColorStop(0, "rgba(255,255,255,0)");
    edge.addColorStop(0.72, "rgba(255,255,255,0)");
    edge.addColorStop(1, "rgba(210,230,255," + (a * 0.18).toFixed(3) + ")");
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, this.W, this.H);

    // Handful of crack paths, drawn once. No line network simulation.
    ctx.strokeStyle = "rgba(255,255,255," + a.toFixed(3) + ")";
    ctx.lineWidth = Math.max(1, this.dpr * 0.9);
    var cx = this.W * 0.5, cy = this.H * 0.5;
    var arms = 5;
    for (var i = 0; i < arms; i++) {
      var ang = (Math.PI * 2 * i) / arms + Math.sin(this._time * 0.35 + i) * 0.025;
      var len = Math.min(this.W, this.H) * (0.12 + i * 0.055) * (0.9 + crack * 0.14);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
      ctx.stroke();

      var brk = len * 0.46;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * brk, cy + Math.sin(ang) * brk);
      ctx.lineTo(
        cx + Math.cos(ang + 0.28) * (brk + 14 * this.dpr),
        cy + Math.sin(ang + 0.28) * (brk + 14 * this.dpr)
      );
      ctx.lineTo(
        cx + Math.cos(ang - 0.18) * (brk + 24 * this.dpr),
        cy + Math.sin(ang - 0.18) * (brk + 24 * this.dpr)
      );
      ctx.stroke();
    }

    // Tiny impact tap at the lower edge for the "glass" punctuation.
    ctx.fillStyle = "rgba(255,255,255," + (a * 0.28).toFixed(3) + ")";
    ctx.beginPath();
    ctx.arc(this.W * 0.53, this.H * 0.82, 2.5 * this.dpr + crack * 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  };

  // Hi-zoom terrain detail overlay — drawn over the terrain image at high zoom.
  // Only on-screen tiles, capped to keep cost low.
  R._drawHiZoomDetail = function () {
    var z = this.cam.zoom;
    if (z < 12) return;
    if (this.sim.fps && this.sim.fps < 44) return;
    var ctx = this.ctx;
    var w = this.sim.world;
    var tl = this.screenToWorld(0, 0);
    var br = this.screenToWorld(this.W / this.dpr, this.H / this.dpr);
    var x0 = Math.max(0, (tl.x - 1) | 0);
    var y0 = Math.max(0, (tl.y - 1) | 0);
    var x1 = Math.min(w.w - 1, (br.x + 1) | 0);
    var y1 = Math.min(w.h - 1, (br.y + 1) | 0);
    var count = 0;
    var maxTiles = 400;
    ctx.save();
    for (var ty = y0; ty <= y1 && count < maxTiles; ty++) {
      for (var tx = x0; tx <= x1 && count < maxTiles; tx++) {
        var idx = ty * w.w + tx;
        var bm = w.biome[idx];
        var s = this.worldToScreen(tx, ty);
        var tw = z; // one tile = zoom px wide
        var th = z;
        if (bm === WB.BIOME.SHALLOW || bm === WB.BIOME.DEEP) {
          // Animated shimmer lines (water ripple)
          var ph = this._time * 1.8 + hashTile(tx, ty) * Math.PI * 6.28;
          var ya = s.y + th * 0.30 + Math.sin(ph) * th * 0.07;
          var yb = s.y + th * 0.64 + Math.sin(ph + 1.3) * th * 0.07;
          ctx.strokeStyle = "rgba(255,255,255,0.07)";
          ctx.lineWidth = this.dpr;
          ctx.beginPath();
          ctx.moveTo(s.x + tw * 0.10, ya);
          ctx.lineTo(s.x + tw * 0.78, ya);
          ctx.moveTo(s.x + tw * 0.22, yb);
          ctx.lineTo(s.x + tw * 0.72, yb);
          ctx.stroke();
        } else if (bm === WB.BIOME.ROCK) {
          // Horizontal stratification marks
          var hr = hashTile(tx, ty);
          ctx.strokeStyle = "rgba(255,255,255,0.11)";
          ctx.lineWidth = this.dpr * 0.6;
          for (var li = 0; li < 2; li++) {
            var ly = s.y + th * (0.28 + li * 0.30 + hr * 0.12);
            ctx.beginPath();
            ctx.moveTo(s.x + tw * 0.06, ly);
            ctx.lineTo(s.x + tw * 0.88, ly);
            ctx.stroke();
          }
        } else if (bm === WB.BIOME.GRASS && w.tree[idx] === 0) {
          // Micro-grass blades
          var hg = hashTile(tx, ty);
          if (hg > 0.38) {
            ctx.strokeStyle = "rgba(90,190,70,0.32)";
            ctx.lineWidth = this.dpr * 0.7;
            var gx = s.x + tw * (0.18 + hg * 0.32);
            ctx.beginPath();
            ctx.moveTo(gx, s.y + th * 0.92);
            ctx.lineTo(gx - tw * 0.05, s.y + th * 0.54);
            ctx.moveTo(gx + tw * 0.22, s.y + th * 0.90);
            ctx.lineTo(gx + tw * 0.27, s.y + th * 0.51);
            ctx.stroke();
          }
        }
        count++;
      }
    }
    ctx.restore();
  };

  // Atmospheric color grading — subtle tint overlay that shifts with time of day.
  R._drawColorGrading = function () {
    var tod = this.sim.timeOfDay;
    var ctx = this.ctx;

    // Morning gold (0.05 – 0.22)
    var morning = Math.max(0, Math.min(1, Math.min((tod - 0.05) / 0.06, (0.22 - tod) / 0.06)));
    if (morning > 0.005) {
      ctx.fillStyle = "rgba(255,170,55," + (morning * 0.07).toFixed(3) + ")";
      ctx.fillRect(0, 0, this.W, this.H);
    }
    // Sunset orange-red (0.65 – 0.82)
    var sunset = Math.max(0, Math.min(1, Math.min((tod - 0.65) / 0.06, (0.82 - tod) / 0.06)));
    if (sunset > 0.005) {
      ctx.fillStyle = "rgba(220,78,25," + (sunset * 0.09).toFixed(3) + ")";
      ctx.fillRect(0, 0, this.W, this.H);
    }
    // Late-night deep blue boost (handled by night tint in _drawWeatherAndLight,
    // here we just add a gentle extra layer near transition)
    var nightEdge = tod >= 0.85 ? Math.min(1, (tod - 0.85) / 0.06)
                  : tod <= 0.05 ? Math.min(1, (0.05 - tod) / 0.06) : 0;
    if (nightEdge > 0.005) {
      ctx.fillStyle = "rgba(8,18,55," + (nightEdge * 0.18).toFixed(3) + ")";
      ctx.fillRect(0, 0, this.W, this.H);
    }
  };

  // UFO renderer. Called when sim.weather.ufo > 0.
  R._drawUFO = function () {
    var ufoAlpha = this.sim.weather.ufo;
    if (ufoAlpha <= 0.01) return;
    var ctx = this.ctx;
    var z = this.cam.zoom;
    var p = this.worldToScreen(this.sim.weather.ufoX, this.sim.weather.ufoY);
    var r = Math.max(8, z * 1.8) * this.dpr; // UFO half-width in screen px

    ctx.save();
    ctx.globalAlpha = ufoAlpha;

    // Ground shadow ellipse
    if (this.sim.weather.beamTargetX) {
      var groundP = this.worldToScreen(this.sim.weather.beamTargetX, this.sim.weather.beamTargetY);
      ctx.globalAlpha = ufoAlpha * 0.18;
      ctx.fillStyle = "#000";
      ctx.beginPath();
      ctx.ellipse(groundP.x, groundP.y, r * 1.8, r * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = ufoAlpha;
    }

    // Tractor beam (gradient cone from UFO belly to target)
    if (this.sim.weather.beam > 0.01 && this.sim.weather.beamTargetX) {
      var beamP = this.worldToScreen(this.sim.weather.beamTargetX, this.sim.weather.beamTargetY);
      var beamA = this.sim.weather.beam;
      var pulse = 0.5 + 0.5 * Math.sin(this._time * 4);
      var beamAlpha = beamA * (0.10 + pulse * 0.06);
      var grd = ctx.createLinearGradient(p.x, p.y + r * 0.3, beamP.x, beamP.y);
      grd.addColorStop(0, "rgba(160,255,200," + beamAlpha.toFixed(3) + ")");
      grd.addColorStop(1, "rgba(160,255,200,0)");
      ctx.fillStyle = grd;
      var bw = r * 0.5 + (beamP.y - p.y) * 0.12; // cone widens as it falls
      ctx.beginPath();
      ctx.moveTo(p.x - r * 0.3, p.y + r * 0.3);
      ctx.lineTo(beamP.x - bw, beamP.y);
      ctx.lineTo(beamP.x + bw, beamP.y);
      ctx.lineTo(p.x + r * 0.3, p.y + r * 0.3);
      ctx.closePath();
      ctx.fill();
    }

    // Main disc (metallic gradient)
    var discGrd = ctx.createLinearGradient(p.x - r, p.y - r * 0.25, p.x + r, p.y + r * 0.25);
    discGrd.addColorStop(0,   "#8a96a8");
    discGrd.addColorStop(0.4, "#d0dae8");
    discGrd.addColorStop(0.6, "#e8eef6");
    discGrd.addColorStop(1,   "#8a96a8");
    ctx.fillStyle = discGrd;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r * 2.2, r * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();

    // Underside shadow stripe
    ctx.fillStyle = "rgba(30,40,70,0.3)";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + r * 0.1, r * 2.0, r * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();

    // Dome on top
    var domeGrd = ctx.createRadialGradient(p.x - r * 0.3, p.y - r * 0.9, 0, p.x, p.y - r * 0.2, r * 0.95);
    domeGrd.addColorStop(0, "rgba(200,230,255,0.85)");
    domeGrd.addColorStop(0.5, "rgba(100,160,220,0.6)");
    domeGrd.addColorStop(1, "rgba(40,70,130,0.4)");
    ctx.fillStyle = domeGrd;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y - r * 0.22, r * 0.88, r * 0.75, 0, Math.PI, Math.PI * 2);
    ctx.fill();

    // Rim lights — 8 blinking colored dots around the equator
    var rimColors = ["#ff4444","#44ff88","#4488ff","#ffdd44","#ff44cc","#44ffdd","#ff8844","#88ffaa"];
    for (var li = 0; li < 8; li++) {
      var la = (li / 8) * Math.PI * 2;
      var lx = p.x + Math.cos(la) * r * 1.9;
      var ly = p.y + Math.sin(la) * r * 0.55 * 0.5;
      var blink = 0.3 + 0.7 * Math.abs(Math.sin(this._time * 4 + li * 0.7));
      ctx.globalAlpha = ufoAlpha * blink;
      ctx.fillStyle = rimColors[li % rimColors.length];
      ctx.beginPath();
      ctx.arc(lx, ly, Math.max(1.2, r * 0.13), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  };

  // publish viewport (tile-space center + visible extent) for events
  R.publishViewport = function () {
    WB.viewport = {
      x: this.cam.cx,
      y: this.cam.cy,
      viewW: this.W / this.cam.zoom,
      viewH: this.H / this.cam.zoom,
    };
  };

  WB.render = R;
})((window.WB = window.WB || {}));
