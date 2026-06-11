/* WorldBox Boops — simulation core. Owns the world, the Boops, the spatial
   grid, particles, weather, day/night, events and world progression. Runs on
   a FIXED timestep (driven by main.js) so behaviour is frame-rate independent.
   The renderer only reads from here; it never mutates sim state. */
(function (WB) {
  "use strict";

  var DAY_LEN = 95; // seconds per full day/night cycle
  var CELL = 4; // spatial grid cell size in tiles
  var MAX_PARTICLES = 700;
  var ERA_NAMES = ["Drift", "Gather", "Settle", "Bloom"];

  function cloneResources(r) {
    return {
      wood: r.wood || 0,
      stone: r.stone || 0,
      copper: r.copper || 0,
      iron: r.iron || 0,
      gold: r.gold || 0,
      crystal: r.crystal || 0,
      diamond: r.diamond || 0,
      milk: r.milk || 0,
      butter: r.butter || 0,
    };
  }

  function cloneWeather(w) {
    return {
      rain: w.rain || 0,
      aurora: w.aurora || 0,
      calm: w.calm || 0,
      ufo: w.ufo || 0,
      beam: w.beam || 0,
      ufoX: w.ufoX || 0,
      ufoY: w.ufoY || 0,
      ufoTargetX: w.ufoTargetX || 0,
      ufoTargetY: w.ufoTargetY || 0,
      beamTargetX: w.beamTargetX || 0,
      beamTargetY: w.beamTargetY || 0,
    };
  }

  function cloneMemory(mem) {
    return (mem || []).map(function (m) {
      return {
        type: m.type,
        who: m.who,
        time: m.time,
        importance: m.importance,
        text: m.text,
      };
    });
  }

  function cloneFriends(fs) {
    return (fs || []).slice(0, 3).map(function (f) {
      return { id: f.id, name: f.name };
    });
  }

  function Sim() {
    this.world = null;
    this.boops = [];
    this.particles = [];
    this.shockwaves = [];
    this.bubbles = []; // {b, text, t, life}
    this.godId = null;
    this.ambientCd = 3;
    this.horrorCd = 2.6;
    this.glassCrack = 0;
    this.glassPulse = 0;
    this.rewindFrames = [];
    this.rewindActive = false;
    this.rewindCurrent = null;
    this.rewindRedact = 0;
    this.rewindVisible = 0;
    this._rewindStep = 0;
    this._rewindStride = 4;
    this._rewindMaxFrames = 78;
    this._rewindWasPaused = false;
    this._firstHuman = false;
    this.events = new WB.Events.Manager();
    this.weather = { rain: 0, aurora: 0, calm: 0,
                     ufo: 0, beam: 0, ufoX: 0, ufoY: 0,
                     ufoTargetX: 0, ufoTargetY: 0,
                     beamTargetX: 0, beamTargetY: 0 };
    this.abductedBoops = [];
    this.abductCd = 240;
    // Economy: global resource stockpile + treasure + livestock.
    this.resources = { wood: 0, stone: 0, copper: 0, iron: 0, gold: 0, crystal: 0, diamond: 0, milk: 0, butter: 0 };
    this.treasure = 0; // accumulated value of gold/diamond at settlements
    this.toolBonus = 1; // < 1 once iron tools are forged → faster work
    this.cows = [];
    this._cowId = 1;
    this.timeOfDay = 0.32; // start mid-morning
    this.totalTime = 0;
    this.daylight = 1;
    this.isNight = false;
    this.flash = 0;
    this.era = 0;
    this.maxPop = 260;
    this.lifecycle = false; // gentle aging off by default (no Boop death)
    this.lifespan = 360;
    this.speed = 1; // sim speed multiplier
    this.paused = false;
    this.simMs = 0;
    this.fps = 0;
    this.seed = "";
    this._grid = null;
    this._gridW = 0;
    this._gridH = 0;
    this._ctx = null;
    this.rnd = WB.rng.mulberry32(1);
  }

  Sim.prototype.init = function (seed, count) {
    this.seed = seed;
    this.rnd = WB.rng.mulberry32(WB.rng.hashSeed(seed));
    var w = this.world;
    w.generate(seed);
    WB.boops.resetIds();
    this.boops.length = 0;
    this.particles.length = 0;
    this.shockwaves.length = 0;
    this.abductedBoops = [];
    this.abductCd = 200 + this.rnd() * 120;
    this.events = new WB.Events.Manager();
    this.weather = { rain: 0, aurora: 0, calm: 0,
                     ufo: 0, beam: 0, ufoX: 0, ufoY: 0,
                     ufoTargetX: 0, ufoTargetY: 0,
                     beamTargetX: 0, beamTargetY: 0 };
    this.timeOfDay = 0.32;
    this.totalTime = 0;
    this.era = 0;
    this.horrorCd = 2.6 + this.rnd() * 1.4;
    this.glassCrack = 0;
    this.glassPulse = 0;
    this.rewindFrames = [];
    this.rewindActive = false;
    this.rewindCurrent = null;
    this.rewindRedact = 0;
    this.rewindVisible = 0;
    this._rewindStep = 0;
    this._rewindWasPaused = false;
    var n = count || 9;
    for (var i = 0; i < n; i++) {
      var land = w.randomLand(this.rnd);
      if (land) this.addBoop(land.x + 0.5, land.y + 0.5, null);
    }
    // Starter flora: scattered sprouts + a band of ready-to-eat flowers so the
    // world reads as alive and fed the moment it opens. Plus some grassland trees.
    w.growFlowers(this.rnd, 500);
    for (var f = 0; f < 260; f++) {
      var L = w.randomLand(this.rnd);
      if (L) w.plantFlowerAt(L.x, L.y);
    }
    w.growTrees(this.rnd, 700);
    // Reset economy + spawn starter livestock on grassland
    this.resources = { wood: 0, stone: 0, copper: 0, iron: 0, gold: 0, crystal: 0, diamond: 0, milk: 0, butter: 0 };
    this.treasure = 0;
    this.toolBonus = 1;
    this.cows = [];
    this._cowId = 1;
    for (var c = 0; c < 6; c++) this._spawnCow();
    this._firstHuman = false;
    this.bubbles.length = 0;
    this._assignGod();
    this._initGrid();
    this._captureRewindFrame();
  };

  // Spawn a cow on a grass tile. Cows graze and produce milk over time.
  Sim.prototype._spawnCow = function () {
    var w = this.world;
    for (var attempt = 0; attempt < 80; attempt++) {
      var x = (this.rnd() * w.w) | 0;
      var y = (this.rnd() * w.h) | 0;
      if (w.biome[y * w.w + x] === WB.BIOME.GRASS) {
        this.cows.push({
          id: this._cowId++, x: x + 0.5, y: y + 0.5,
          px: x + 0.5, py: y + 0.5,
          tx: x + 0.5, ty: y + 0.5, // graze target
          milk: this.rnd(), grazeCd: this.rnd() * 4, bob: this.rnd() * 6.28,
        });
        return true;
      }
    }
    return false;
  };

  // Cows: slow grazing wander on grass + milk regeneration.
  Sim.prototype._updateCows = function (dt) {
    var w = this.world;
    for (var i = 0; i < this.cows.length; i++) {
      var cow = this.cows[i];
      cow.px = cow.x; cow.py = cow.y;
      cow.bob += dt * 1.5;
      cow.milk = Math.min(1, cow.milk + dt * 0.02); // refills in ~50s
      cow.grazeCd -= dt;
      if (cow.grazeCd <= 0) {
        cow.grazeCd = 3 + this.rnd() * 5;
        var ang = this.rnd() * Math.PI * 2;
        var nx = cow.x + Math.cos(ang) * (2 + this.rnd() * 3);
        var ny = cow.y + Math.sin(ang) * (2 + this.rnd() * 3);
        if (w.walkable(nx | 0, ny | 0)) { cow.tx = nx; cow.ty = ny; }
      }
      // amble toward graze target
      var dx = cow.tx - cow.x, dy = cow.ty - cow.y;
      var d = Math.hypot(dx, dy) || 1;
      if (d > 0.3) {
        cow.x += (dx / d) * 0.5 * dt;
        cow.y += (dy / d) * 0.5 * dt;
      }
    }
  };

  // Nearest cow with milk ready, within radius. Returns the cow or null.
  Sim.prototype._findCow = function (x, y, r) {
    var best = null, bestD = r * r;
    for (var i = 0; i < this.cows.length; i++) {
      var cow = this.cows[i];
      if (cow.milk < 1) continue;
      var dx = cow.x - x, dy = cow.y - y, d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = cow; }
    }
    return best;
  };

  // Economy upkeep: spend wood on settlement growth, churn milk into butter.
  Sim.prototype._economyTick = function (dt) {
    this._ecoCd = (this._ecoCd || 0) - dt;
    if (this._ecoCd > 0) return;
    this._ecoCd = 3;
    var r = this.resources;
    // Settlement growth — stone makes the sturdiest construction, else wood.
    if (this.boops.length > 0) {
      var b = this.boops[(this.rnd() * this.boops.length) | 0];
      var ok = this.world.walkable(b.x | 0, b.y | 0);
      if (ok && r.stone >= 3) { this.world.buildNest(b.x | 0, b.y | 0); r.stone -= 3; }
      else if (ok && r.wood >= 4) { this.world.buildNest(b.x | 0, b.y | 0); r.wood -= 4; }
    }
    // Smiths forge iron into better tools — a settlement-wide work-speed boost.
    if (r.iron >= 5 && this.toolBonus > 0.7) {
      r.iron -= 5;
      this.toolBonus = Math.max(0.7, this.toolBonus - 0.06);
      if (WB.ui && WB.ui.toast) WB.ui.toast("The smiths forge iron tools — work quickens.");
    }
    // Milk churns into butter (2 milk → 1 butter).
    if (r.milk >= 2) {
      var churn = Math.min(4, Math.floor(r.milk / 2));
      r.butter += churn;
      r.milk -= churn * 2;
    }
    // Keep livestock roughly proportional to population.
    var wantCows = Math.min(16, 4 + (this.boops.length / 28 | 0));
    if (this.cows.length < wantCows && this.rnd() < 0.5) this._spawnCow();
  };

  // Pick the eldest living Boop to be god-touched (mortal — just blessed).
  Sim.prototype._assignGod = function () {
    var chosen = null;
    for (var i = 0; i < this.boops.length; i++) {
      this.boops[i].god = false;
      if (!chosen || this.boops[i].age > chosen.age) chosen = this.boops[i];
    }
    if (chosen) {
      chosen.god = true;
      chosen.godCd = 5;
      this.godId = chosen.id;
    } else {
      this.godId = null;
    }
  };

  Sim.prototype.setWorld = function (world) {
    this.world = world;
    this._initGrid();
  };

  Sim.prototype._initGrid = function () {
    this._gridW = Math.ceil(this.world.w / CELL);
    this._gridH = Math.ceil(this.world.h / CELL);
    var cells = this._gridW * this._gridH;
    this._grid = new Array(cells);
    for (var i = 0; i < cells; i++) this._grid[i] = [];
  };

  Sim.prototype.addBoop = function (x, y, hue) {
    if (this.boops.length >= this.maxPop) return null;
    var b = WB.boops.make(this.rnd, x, y, hue);
    this.boops.push(b);
    return b;
  };

  // Frighten every Boop within radius r of (x,y) so they flee briefly.
  Sim.prototype.startle = function (x, y, r) {
    var r2 = r * r;
    for (var i = 0; i < this.boops.length; i++) {
      var b = this.boops[i];
      var dx = b.x - x, dy = b.y - y;
      if (dx * dx + dy * dy < r2) {
        b.fleeFrom = { x: x, y: y };
        b.fleeCd = 1.8 + this.rnd() * 1.6;
        if (!b.carry && this.rnd() < 0.3) this.spawnBubble(b, "!", 1.2);
      }
    }
  };

  Sim.prototype.ascend = function (b) {
    for (var k = 0; k < 10; k++) {
      this.spawnParticle({
        kind: "spark",
        x: b.x,
        y: b.y,
        vx: (this.rnd() - 0.5) * 4,
        vy: -Math.abs(this.rnd() * 4) - 1,
        life: 1.0,
        maxLife: 1.0,
        size: 2,
      });
    }
  };

  Sim.prototype.spawnParticle = function (p) {
    if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
    this.particles.push(p);
  };

  Sim.prototype._rebuildGrid = function () {
    var g = this._grid;
    for (var i = 0; i < g.length; i++) g[i].length = 0;
    var gw = this._gridW;
    for (var b = 0; b < this.boops.length; b++) {
      var bp = this.boops[b];
      var cx = (bp.x / CELL) | 0;
      var cy = (bp.y / CELL) | 0;
      var ci = cy * gw + cx;
      if (ci >= 0 && ci < g.length) g[ci].push(bp);
    }
  };

  // Nearest other Boop within radius r matching optional predicate.
  Sim.prototype.findNeighbor = function (b, r, pred) {
    var gw = this._gridW;
    var gh = this._gridH;
    var cr = Math.ceil(r / CELL);
    var cx = (b.x / CELL) | 0;
    var cy = (b.y / CELL) | 0;
    var best = null;
    var bestD = r * r;
    for (var oy = -cr; oy <= cr; oy++) {
      for (var ox = -cr; ox <= cr; ox++) {
        var gx = cx + ox;
        var gy = cy + oy;
        if (gx < 0 || gy < 0 || gx >= gw || gy >= gh) continue;
        var bucket = this._grid[gy * gw + gx];
        for (var k = 0; k < bucket.length; k++) {
          var o = bucket[k];
          if (o === b || o.dead) continue;
          if (pred && !pred(o)) continue;
          var dx = o.x - b.x;
          var dy = o.y - b.y;
          var d = dx * dx + dy * dy;
          if (d < bestD) {
            bestD = d;
            best = o;
          }
        }
      }
    }
    return best;
  };

  Sim.prototype._buildCtx = function () {
    if (this._ctx) return this._ctx;
    var self = this;
    this._ctx = {
      world: this.world,
      rnd: this.rnd,
      boops: this.boops,
      weather: this.weather,
      isNight: false,
      timeOfDay: 0,
      totalTime: 0,
      era: 0,
      maxPop: this.maxPop,
      lifecycle: this.lifecycle,
      lifespan: this.lifespan,
      cam: null,
      population: function () {
        return self.boops.length;
      },
      onEvolve: function (b) {
        self._onEvolve(b);
      },
      onMet: function (b, mate, t) {
        WB.boops.addMemory(b, "met", { who: mate.name, time: t, importance: 2,
          text: "met " + mate.name });
        WB.boops.addMemory(mate, "met", { who: b.name, time: t, importance: 2,
          text: "met " + b.name });
      },
      onFriendMade: function (b, other, t) {
        WB.boops.addMemory(b, "friend", { who: other.name, time: t, importance: 3,
          text: other.name + " is my friend" });
        WB.boops.addMemory(other, "friend", { who: b.name, time: t, importance: 3,
          text: b.name + " is my friend" });
        self.spawnBubble(b, "♥ " + other.name, 2.2);
      },
      onPlayed: function (b, t) {
        WB.boops.addMemory(b, "played", { time: t, importance: 1,
          text: "played until I was tired" });
      },
      onExplored: function (b, t) {
        WB.boops.addMemory(b, "explored", { time: t, importance: 2,
          text: "found a new place to call home" });
      },
      onGathered: function (b, t) {
        // Only occasionally remember a haul, and make diamonds memorable.
        var ty = b.carry && b.carry.type;
        if (ty === "diamond") {
          WB.boops.addMemory(b, "gathered", { time: t, importance: 4,
            text: "I struck a diamond in the mountains" });
          self.spawnBubble(b, "💎!", 2.4);
        } else if (self.rnd() < 0.15) {
          var what = ty === "wood" ? "chopping wood" : ty === "milk" ? "tending the cows" : "working the mines";
          WB.boops.addMemory(b, "gathered", { time: t, importance: 1,
            text: "a good day " + what });
        }
      },
      onStargaze: function (b, t) {
        WB.boops.addMemory(b, "stargazed", { time: t, importance: 2,
          text: "watched the stars from the hill" });
        self.spawnBubble(b, self.rnd() < 0.5 ? "✦" : "the stars…", 2.4);
      },
      onVisitGod: function (b, t) {
        var gn = "";
        for (var i = 0; i < self.boops.length; i++) if (self.boops[i].id === self.godId) gn = self.boops[i].name;
        WB.boops.addMemory(b, "pilgrimage", { who: gn, time: t, importance: 3,
          text: "stood near " + (gn || "the chosen one") + " and felt the light" });
        self.spawnBubble(b, "✦", 2.0);
      },
      // Startle Boops near a danger point so they flee for a moment.
      startle: function (x, y, r) {
        self.startle(x, y, r);
      },
      godPos: null,
      addBoop: function (x, y, hue) {
        return self.addBoop(x, y, hue);
      },
      ascend: function (b) {
        self.ascend(b);
      },
      findNeighbor: function (b, r, pred) {
        return self.findNeighbor(b, r, pred);
      },
      spawnParticle: function (p) {
        self.spawnParticle(p);
      },
      flash: function (v) {
        self.flash = Math.max(self.flash, v);
      },
      shockwave: function (x, y) {
        self.shockwaves.push({ x: x, y: y, t: 0 });
      },
      toast: function (m) {
        if (WB.ui && WB.ui.toast) WB.ui.toast(m);
      },
      // ── Economy: resource queries, gathering, and depositing ──
      resources: this.resources,
      findOre: function (x, y, r, type) {
        return self.world.nearestOre(x, y, r, type);
      },
      findTree: function (x, y, r) {
        return self.world.nearestMatureTree(x, y, r);
      },
      findCow: function (x, y, r) {
        return self._findCow(x, y, r);
      },
      nearestNest: function (x, y, r) {
        return self.world.nearestNest(x, y, r);
      },
      mineOre: function (idx) {
        return self.world.mineOre(idx);
      },
      chopTree: function (idx) {
        return self.world.chopTree(idx);
      },
      milkCow: function (cow) {
        if (cow && cow.milk >= 1) { cow.milk = 0; return 1; }
        return 0;
      },
      // Deposit a Boop's carried resource into the settlement stockpile.
      deposit: function (b) {
        if (!b.carry) return;
        var t = b.carry.type, a = b.carry.amount || 1;
        if (self.resources[t] != null) self.resources[t] += a;
        else self.resources[t] = a;
        // Precious ores also add to the settlement's treasure value.
        if (t === "gold") self.treasure += a;
        else if (t === "crystal") self.treasure += a * 3;
        else if (t === "diamond") self.treasure += a * 5;
        else if (t === "copper") self.treasure += a * 0.5;
        b.carry = null;
      },
      toolBonus: 1,
      // Tool-swing / gather feedback particles (mining sparks, wood chips, etc.).
      gatherFx: function (x, y, kind) {
        var hueShift = kind === "wood" ? 0 : kind === "milk" ? 0 : 0;
        for (var k = 0; k < 3; k++) {
          self.spawnParticle({
            kind: kind === "wood" ? "petal" : "spark",
            x: x, y: y,
            vx: (self.rnd() - 0.5) * 3,
            vy: -self.rnd() * 2 - 0.4,
            life: 0.6, maxLife: 0.6, size: kind === "wood" ? 1.2 : 1.6,
          });
        }
      },
    };
    return this._ctx;
  };

  Sim.prototype.step = function (dt) {
    if (this.paused) return;
    var t0 = performance.now();
    dt *= this.speed;
    this.totalTime += dt;

    // day/night
    this.timeOfDay = (this.timeOfDay + dt / DAY_LEN) % 1;
    this.daylight = 0.5 - 0.5 * Math.cos(this.timeOfDay * Math.PI * 2);
    this.isNight = this.daylight < 0.3;

    this._rebuildGrid();

    var ctx = this._buildCtx();
    ctx.isNight = this.isNight;
    ctx.timeOfDay = this.timeOfDay;
    ctx.totalTime = this.totalTime;
    ctx.era = this.era;
    ctx.toolBonus = this.toolBonus;
    // god position for pilgrimages (the god Boop, if any)
    ctx.godPos = null;
    if (this.godId != null) {
      for (var gp = 0; gp < this.boops.length; gp++) {
        if (this.boops[gp].id === this.godId) { ctx.godPos = this.boops[gp]; break; }
      }
    }
    ctx.lifecycle = this.lifecycle;
    ctx.lifespan = this.lifespan;
    ctx.cam = WB.viewport || { x: this.world.w / 2, y: this.world.h / 2, viewW: this.world.w, viewH: this.world.h };

    this.events.update(dt, ctx);

    // baseline flora growth (more flowers if raining, handled inside event)
    this.world.growFlowers(this.rnd, 2);
    if (this.rnd() < 0.25) this.world.growTrees(this.rnd, 1);

    // Occasional petal drift from mature flowers (atmospheric ambience)
    if (this.rnd() < 0.08 && this.world.flowerCount > 0) {
      var fl = this.world.foodList;
      if (fl.length > 0) {
        var fi = fl[(this.rnd() * fl.length) | 0];
        var fx = fi % this.world.w + 0.5;
        var fy = (fi / this.world.w | 0) + 0.5;
        this.spawnParticle({
          kind: "petal",
          x: fx, y: fy,
          vx: (this.rnd() - 0.5) * 1.2,
          vy: -0.6 - this.rnd() * 0.8,
          life: 3.5 + this.rnd() * 2,
          maxLife: 3.5 + this.rnd() * 2,
          size: 1.2,
        });
      }
    }

    var n = this.boops.length; // snapshot: newborns wait until next tick
    var anyDead = false;
    for (var i = 0; i < n; i++) {
      var bp = this.boops[i];
      bp.px = bp.x; // previous position for render interpolation
      bp.py = bp.y;
      WB.boops.update(bp, ctx, dt);
      if (bp.dead) anyDead = true;
    }
    if (anyDead) {
      this.boops = this.boops.filter(function (b) {
        return !b.dead;
      });
    }

    this._updateParticles(dt);
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 1.6);
    for (var s = this.shockwaves.length - 1; s >= 0; s--) {
      this.shockwaves[s].t += dt;
      if (this.shockwaves[s].t > 1) this.shockwaves.splice(s, 1);
    }

    this._godTick(dt);
    this._abductionTick(dt);
    this._ambientTick(dt);
    if (WB.director && WB.director.step) WB.director.step(dt, this);
    this._horrorTick(dt);
    this._birdTick(dt);
    this._updateCows(dt);
    this._economyTick(dt);
    this._updateBubbles(dt);
    this._progress(dt);
    this.glassPulse = Math.max(0, this.glassPulse - dt * 0.14);
    if (this.glassCrack > 0.01) this.glassCrack = Math.min(1, this.glassCrack + dt * 0.004);
    if (this.rewindRedact > 0) this.rewindRedact = Math.max(0, this.rewindRedact - dt);
    this._rewindStep++;
    if (!this.rewindActive && this._rewindStep % this._rewindStride === 0) {
      this._captureRewindFrame();
    }
    this.simMs = performance.now() - t0;
  };

  Sim.prototype._onEvolve = function (b) {
    for (var k = 0; k < 8; k++) {
      this.spawnParticle({
        kind: "spark",
        x: b.x,
        y: b.y,
        vx: (this.rnd() - 0.5) * 4,
        vy: -Math.abs(this.rnd() * 3) - 1,
        life: 0.9,
        maxLife: 0.9,
        size: 2,
      });
    }
    if (b.evo === 3 && !this._firstHuman) {
      this._firstHuman = true;
      if (WB.ui && WB.ui.toast) WB.ui.toast(b.name + " stood up — the first Human.");
    }
    WB.boops.addMemory(b, "evolved", {
      time: this.totalTime, importance: 5,
      text: "I became a " + WB.boops.EVO_NAMES[b.evo],
    });
    this.spawnBubble(b, WB.boops.EVO_NAMES[b.evo] + "!", 2.2);
  };

  Sim.prototype.spawnBubble = function (b, text, life) {
    if (this.bubbles.length > 40) this.bubbles.shift();
    this.bubbles.push({ b: b, text: text, t: 0, life: life || 2.4 });
  };

  Sim.prototype._updateBubbles = function (dt) {
    for (var i = this.bubbles.length - 1; i >= 0; i--) {
      this.bubbles[i].t += dt;
      if (this.bubbles[i].t >= this.bubbles[i].life || this.bubbles[i].b.dead)
        this.bubbles.splice(i, 1);
    }
  };

  Sim.prototype._snapshotBoop = function (b) {
    return {
      id: b.id,
      name: b.name,
      x: b.x, y: b.y, px: b.px, py: b.py, vx: b.vx, vy: b.vy,
      hue: b.hue, sat: b.sat, light: b.light, energy: b.energy, age: b.age,
      state: b.state, mood: b.mood, wanderAng: b.wanderAng, foodCd: b.foodCd,
      reproCd: b.reproCd, socialGlow: b.socialGlow, friendGlow: b.friendGlow,
      bob: b.bob, dead: b.dead, evo: b.evo, evoProgress: b.evoProgress, persona: b.persona,
      god: b.god, godCd: b.godCd, speakCd: b.speakCd, friends: cloneFriends(b.friends), memory: cloneMemory(b.memory),
      memCd: b.memCd, homeX: b.homeX, homeY: b.homeY, actCd: b.actCd, nearCd: b.nearCd, nearId: b.nearId,
      exploreX: b.exploreX, exploreY: b.exploreY,
      abducted: b.abducted, returned: b.returned, returnGlow: b.returnGlow,
      job: b.job, carry: b.carry ? { type: b.carry.type, amount: b.carry.amount } : null,
      gatherCd: b.gatherCd, jobCd: b.jobCd, swing: b.swing,
      fleeFrom: b.fleeFrom ? { x: b.fleeFrom.x, y: b.fleeFrom.y } : null, fleeCd: b.fleeCd,
      gazeCd: b.gazeCd, visitCd: b.visitCd, skill: b.skill, skillXp: b.skillXp, title: b.title, gifted: b.gifted,
      thirst: b.thirst, waterTarget: b.waterTarget ? { x: b.waterTarget.x, y: b.waterTarget.y } : null,
      hiddenState: b.hiddenState || "NORMAL",
      hiddenStateAge: b.hiddenStateAge || 0,
      rumorStrength: b.rumorStrength || 0,
      witnessCount: b.witnessCount || 0,
    };
  };

  Sim.prototype._captureRewindFrame = function () {
    var frame = {
      totalTime: this.totalTime,
      timeOfDay: this.timeOfDay,
      era: this.era,
      daylight: this.daylight,
      isNight: this.isNight,
      flash: this.flash,
      resources: cloneResources(this.resources),
      treasure: this.treasure,
      toolBonus: this.toolBonus,
      glassCrack: this.glassCrack,
      glassPulse: this.glassPulse,
      ambientCd: this.ambientCd,
      horrorCd: this.horrorCd,
      abductCd: this.abductCd,
      weather: cloneWeather(this.weather),
      godId: this.godId,
      firstHuman: this._firstHuman,
      cows: (this.cows || []).map(function (c) {
        return { id: c.id, x: c.x, y: c.y, px: c.px, py: c.py, tx: c.tx, ty: c.ty, milk: c.milk, grazeCd: c.grazeCd, bob: c.bob };
      }),
      boops: this.boops.map(this._snapshotBoop, this),
      skip: this.rewindRedact > 0,
    };
    this.rewindFrames.push(frame);
    this.rewindCurrent = frame;
    if (this.rewindFrames.length > this._rewindMaxFrames) {
      this.rewindFrames.splice(0, this.rewindFrames.length - this._rewindMaxFrames);
    }
    this.rewindVisible = this.rewindVisibleCount();
  };

  Sim.prototype._applyRewindFrame = function (frame) {
    if (!frame) return null;
    WB.boops.resetIds();
    this.boops.length = 0;
    for (var i = 0; i < frame.boops.length; i++) {
      var sb = frame.boops[i];
      var b = WB.boops.make(this.rnd, sb.x, sb.y, sb.hue);
      b.id = sb.id;
      b.px = sb.px != null ? sb.px : sb.x;
      b.py = sb.py != null ? sb.py : sb.y;
      b.vx = sb.vx || 0;
      b.vy = sb.vy || 0;
      b.sat = sb.sat;
      b.light = sb.light;
      b.energy = sb.energy;
      b.age = sb.age;
      b.name = sb.name || b.name;
      b.state = sb.state || "wander";
      b.mood = sb.mood || b.mood;
      b.wanderAng = sb.wanderAng || 0;
      b.foodCd = sb.foodCd || 0;
      b.reproCd = sb.reproCd || 0;
      b.socialGlow = sb.socialGlow || 0;
      b.friendGlow = sb.friendGlow || 0;
      b.bob = sb.bob || 0;
      b.dead = !!sb.dead;
      b.evo = sb.evo || 0;
      b.evoProgress = sb.evoProgress || 0;
      b.persona = sb.persona || b.persona;
      b.god = !!sb.god;
      b.godCd = sb.godCd || 0;
      b.speakCd = sb.speakCd || 0;
      b.friends = cloneFriends(sb.friends);
      b.memory = cloneMemory(sb.memory);
      b.memCd = sb.memCd || 0;
      b.homeX = sb.homeX != null ? sb.homeX : b.homeX;
      b.homeY = sb.homeY != null ? sb.homeY : b.homeY;
      b.actCd = sb.actCd || 0;
      b.nearCd = sb.nearCd || 0;
      b.nearId = sb.nearId != null ? sb.nearId : -1;
      b.exploreX = sb.exploreX != null ? sb.exploreX : -1;
      b.exploreY = sb.exploreY != null ? sb.exploreY : -1;
      b.abducted = !!sb.abducted;
      b.returned = !!sb.returned;
      b.returnGlow = sb.returnGlow || 0;
      b.job = sb.job || null;
      b.carry = sb.carry ? { type: sb.carry.type, amount: sb.carry.amount } : null;
      b.gatherCd = sb.gatherCd || 0;
      b.jobCd = sb.jobCd || 0;
      b.swing = sb.swing || 0;
      b.fleeFrom = sb.fleeFrom ? { x: sb.fleeFrom.x, y: sb.fleeFrom.y } : null;
      b.fleeCd = sb.fleeCd || 0;
      b.gazeCd = sb.gazeCd || 0;
      b.visitCd = sb.visitCd || 0;
      b.skill = sb.skill || 0;
      b.skillXp = sb.skillXp || 0;
      b.title = sb.title || "";
      b.gifted = !!sb.gifted;
      b.thirst = sb.thirst != null ? sb.thirst : b.thirst;
      b.waterTarget = sb.waterTarget ? { x: sb.waterTarget.x, y: sb.waterTarget.y } : null;
      if (WB.boops && WB.boops.setHiddenState) WB.boops.setHiddenState(b, sb.hiddenState || "NORMAL");
      else b.hiddenState = sb.hiddenState || "NORMAL";
      b.hiddenStateAge = sb.hiddenStateAge || 0;
      b.rumorStrength = sb.rumorStrength || 0;
      b.witnessCount = sb.witnessCount || 0;
      this.boops.push(b);
    }
    this.cows = (frame.cows || []).map(function (c) {
      return {
        id: c.id,
        x: c.x, y: c.y, px: c.px, py: c.py, tx: c.tx, ty: c.ty,
        milk: c.milk || 0, grazeCd: c.grazeCd || 0, bob: c.bob || 0,
      };
    });
    this.timeOfDay = frame.timeOfDay;
    this.totalTime = frame.totalTime;
    this.era = frame.era;
    this.daylight = frame.daylight;
    this.isNight = frame.isNight;
    this.flash = frame.flash;
    this.resources = cloneResources(frame.resources);
    this.treasure = frame.treasure;
    this.toolBonus = frame.toolBonus;
    this.glassCrack = frame.glassCrack;
    this.glassPulse = frame.glassPulse;
    this.ambientCd = frame.ambientCd;
    this.horrorCd = frame.horrorCd;
    this.abductCd = frame.abductCd;
    this.weather = cloneWeather(frame.weather);
    this.godId = frame.godId;
    this._firstHuman = !!frame.firstHuman;
    this.bubbles.length = 0;
    this.particles.length = 0;
    this.shockwaves.length = 0;
    this.abductedBoops = [];
    this.events = new WB.Events.Manager();
    this._initGrid();
    this.world.fullDirty = true;
    this.rewindCurrent = frame;
    this.rewindVisible = this.rewindVisibleCount();
    return frame;
  };

  Sim.prototype.beginRewind = function () {
    this._rewindWasPaused = this.paused;
    this.paused = true;
    this.rewindActive = true;
    this.rewindCurrent = this.rewindFrames.length ? this.rewindFrames[this.rewindFrames.length - 1] : null;
  };

  Sim.prototype.endRewind = function () {
    this.rewindActive = false;
    this.paused = !!this._rewindWasPaused;
  };

  Sim.prototype.rewindVisibleCount = function () {
    var n = 0;
    for (var i = 0; i < this.rewindFrames.length; i++) {
      if (!this.rewindFrames[i].skip) n++;
    }
    return n;
  };

  Sim.prototype.rewindSeek = function (frac) {
    var visible = [];
    for (var i = 0; i < this.rewindFrames.length; i++) {
      if (!this.rewindFrames[i].skip) visible.push(this.rewindFrames[i]);
    }
    if (!visible.length) return null;
    var clamped = Math.max(0, Math.min(1, frac));
    var idx = Math.round(clamped * (visible.length - 1));
    var frame = visible[idx];
    this._applyRewindFrame(frame);
    return frame;
  };

  Sim.prototype.commitRewind = function (frame) {
    if (!frame) return null;
    var idx = this.rewindFrames.indexOf(frame);
    if (idx >= 0) {
      this.rewindFrames = this.rewindFrames.slice(0, idx + 1);
    }
    this._applyRewindFrame(frame);
    this.rewindCurrent = frame;
    this.rewindVisible = this.rewindVisibleCount();
    return frame;
  };

  // Occasionally let a random Boop say something ambient (preview liveliness).
  //
  // Three flavours of utterance, picked by rolled chance per tick:
  //   1. wave   — when a known friend is nearby, surface a "hi {name}" bubble
  //               (one-sided is fine; the friend may wave on their own tick).
  //   2. recall — pull this Boop's most-important memory and say it aloud,
  //               so memories that were just an inspector readout become world-
  //               visible. Reads as "the place remembers itself."
  //   3. ambient— fallback to the existing dialogue-module random line.
  Sim.prototype._ambientTick = function (dt) {
    this.ambientCd -= dt;
    if (this.ambientCd > 0 || this.boops.length === 0) return;
    this.ambientCd = 1.6 + this.rnd() * 2.4;
    var b = this.boops[(this.rnd() * this.boops.length) | 0];
    if (!b) return;

    // 1) Wave at a friend who happens to be nearby. Friendships were already
    // formed via prolonged-contact rule in boops.js; this just surfaces them.
    if (b.friends && b.friends.length && this.rnd() < 0.35) {
      var pal = this.findNeighbor(b, 3.0, function (o) {
        for (var i = 0; i < b.friends.length; i++) if (b.friends[i].id === o.id) return true;
        return false;
      });
      if (pal) {
        this.spawnBubble(b, "hi " + pal.name + " ✿", 2.2);
        b.socialGlow = Math.max(b.socialGlow, 0.5);
        return;
      }
    }

    // 2) Recall the top memory aloud. Only fire if the memory exists and is
    // sufficiently important (≥1.5) so old fading impressions stay quiet.
    if (this.rnd() < 0.30 && WB.boops && WB.boops.topMemory) {
      var mem = WB.boops.topMemory(b);
      if (mem && mem.importance >= 1.5) {
        // Trim verbose memories to keep the bubble compact.
        var text = (mem.text || "").length > 36 ? mem.text.slice(0, 34) + "…" : mem.text;
        this.spawnBubble(b, "♢ " + text, 3.2);
        return;
      }
    }

    if (WB.dialogue) this.spawnBubble(b, WB.dialogue.ambient(b), 2.4);
  };

  // Bounded horror tick: witness pressure and rumor transfer, kept cheap.
  Sim.prototype._horrorTick = function (dt) {
    this.horrorCd -= dt;
    if (this.horrorCd > 0 || this.boops.length === 0) return;
    this.horrorCd = 1.8 + this.rnd() * 1.8;

    var candidates = [];
    for (var i = 0; i < this.boops.length; i++) {
      var b = this.boops[i];
      if (b.hiddenState && b.hiddenState !== "NORMAL") candidates.push(b);
    }
    if (!candidates.length) return;

    var src = candidates[(this.rnd() * candidates.length) | 0];
    var label = WB.boops && WB.boops.hiddenStateLabel ? WB.boops.hiddenStateLabel(src.hiddenState) : "normal";

    if (src.hiddenState === "WITNESS") {
      var pal = this.findNeighbor(src, 5.5, function (o) {
        return o !== src && !o.dead && !o.abducted;
      });
      if (pal && (pal.hiddenState || "NORMAL") === "NORMAL") {
        var pressure = Math.min(1, 0.18 + (src.rumorStrength || 0) * 0.35);
        WB.boops.setHiddenState(pal, "WITNESS", {
          rumorStrength: Math.max(pal.rumorStrength || 0, pressure),
          witnessCount: (pal.witnessCount || 0) + 1,
        });
        WB.boops.addMemory(pal, "witnessed", {
          who: src.name,
          time: this.totalTime,
          importance: 2.5,
          text: "something wrong passed quietly"
        });
        if (this.rnd() < 0.35) this.spawnBubble(pal, "…", 1.4);
      }
      if (src.hiddenStateAge > 12 && (src.rumorStrength || 0) > 0.45) {
        WB.boops.setHiddenState(src, "CARRIER", {
          rumorStrength: Math.min(1, (src.rumorStrength || 0) + 0.1),
          witnessCount: (src.witnessCount || 0),
        });
      }
      return;
    }

    if (src.hiddenState === "CARRIER") {
      if (src.hiddenStateAge > 16 && (src.rumorStrength || 0) > 0.55) {
        WB.boops.setHiddenState(src, "DISTORTED", {
          rumorStrength: Math.min(1, (src.rumorStrength || 0) + 0.08),
          witnessCount: (src.witnessCount || 0),
        });
        if (this.rnd() < 0.5) this.spawnBubble(src, "…", 1.6);
      }
      return;
    }

    if (src.hiddenState === "DISTORTED") {
      if (src.hiddenStateAge > 18 && (src.rumorStrength || 0) > 0.65) {
        WB.boops.setHiddenState(src, "MIMIC_READY", {
          rumorStrength: Math.min(1, (src.rumorStrength || 0) + 0.05),
          witnessCount: (src.witnessCount || 0),
        });
        this.rewindRedact = Math.max(this.rewindRedact, 1.15);
        this.glassPulse = Math.max(this.glassPulse, 0.55);
        if (this.rnd() < 0.6) this.spawnBubble(src, "cool, right?", 1.8);
      }
      return;
    }

    if (src.hiddenState === "MIMIC_READY") {
      if ((src.hiddenStateAge > 20 && (src.rumorStrength || 0) > 0.72) ||
          (this.glassCrack > 0.3 && this.rnd() < 0.08)) {
        WB.boops.setHiddenState(src, "GLASS_LINKED", {
          rumorStrength: 1,
          witnessCount: (src.witnessCount || 0) + 1,
        });
        this.glassCrack = Math.max(this.glassCrack, 0.78);
        this.glassPulse = 0.9;
        this.spawnBubble(src, "tap", 1.8);
        if (WB.ui && WB.ui.toast) WB.ui.toast(src.name + " taps the glass.");
      } else if (this.rnd() < 0.4) {
        WB.boops.setHiddenState(src, "DENIED", {
          rumorStrength: Math.max(0.2, (src.rumorStrength || 0) * 0.7),
          witnessCount: (src.witnessCount || 0),
        });
        this.spawnBubble(src, "…", 1.4);
      }
      return;
    }

    if (src.hiddenState === "GLASS_LINKED") {
      this.glassCrack = Math.min(1, Math.max(this.glassCrack, 0.72 + Math.min(0.24, src.hiddenStateAge * 0.008)));
      if (this.rnd() < 0.12) this.glassPulse = Math.max(this.glassPulse, 0.7);
      if (src.hiddenStateAge > 12 && this.rnd() < 0.08) this.spawnBubble(src, "tap", 1.4);
      return;
    }

    if (src.hiddenState === "DENIED") {
      if (src.hiddenStateAge > 28 && (src.rumorStrength || 0) < 0.15) {
        WB.boops.setHiddenState(src, "NORMAL", { rumorStrength: 0, witnessCount: 0 });
      }
      return;
    }

    if (label !== "normal" && this.rnd() < 0.15) {
      this.spawnBubble(src, label, 1.2);
    }
  };

  // God-touched Boop: mortal, but periodically blesses the land around it.
  Sim.prototype._godTick = function (dt) {
    var god = null;
    for (var i = 0; i < this.boops.length; i++) {
      if (this.boops[i].id === this.godId) {
        god = this.boops[i];
        break;
      }
    }
    if (!god) {
      this._assignGod();
      return;
    }
    god.godCd -= dt;
    if (god.godCd > 0) return;
    god.godCd = 11 + this.rnd() * 4;
    // blessing: ring + bloom flowers/trees + lift nearby Boops
    this.shockwaves.push({ x: god.x, y: god.y, t: 0, holy: true });
    var R2 = 7;
    for (var k = 0; k < 14; k++) {
      var a = this.rnd() * Math.PI * 2;
      var r = this.rnd() * R2;
      var tx = (god.x + Math.cos(a) * r) | 0;
      var ty = (god.y + Math.sin(a) * r) | 0;
      if (this.rnd() < 0.6) this.world.plantFlowerAt(tx, ty);
      else this.world.plantTreeAt(tx, ty);
      this.spawnParticle({ kind: "spark", x: tx + 0.5, y: ty + 0.5, vx: (this.rnd() - 0.5) * 3, vy: -this.rnd() * 2 - 0.5, life: 1.1, maxLife: 1.1, size: 2 });
    }
    var blessed = this.boops;
    for (var j = 0; j < blessed.length; j++) {
      var o = blessed[j];
      var dx = o.x - god.x;
      var dy = o.y - god.y;
      if (dx * dx + dy * dy < R2 * R2) {
        o.energy = Math.min(100, o.energy + 22);
        o.socialGlow = Math.max(o.socialGlow, 0.6);
        if (o.evo < 3) o.evoProgress += 3;
        // Mark the moment in memory — but not too frequently
        var topM = WB.boops.topMemory(o);
        if (!topM || topM.type !== "blessed" || (this.totalTime - topM.time) > DAY_LEN * 0.5) {
          WB.boops.addMemory(o, "blessed", { time: this.totalTime, importance: 3,
            text: "the light found me" });
        }
      }
    }
    this.spawnBubble(god, "✦", 2.4);
  };

  // Abduction tick: counts down to next abduction, handles returning abductees.
  Sim.prototype._abductionTick = function (dt) {
    // Count down and fire a new abduction
    this.abductCd -= dt;
    if (this.abductCd <= 0 && this.boops.length >= 2) {
      this._startAbduction();
    }

    // Check if any abductee is ready to be returned
    for (var i = this.abductedBoops.length - 1; i >= 0; i--) {
      var entry = this.abductedBoops[i];
      if (this.totalTime >= entry.returnAt) {
        this._returnAbductee(entry);
        this.abductedBoops.splice(i, 1);
      }
    }
  };

  Sim.prototype._startAbduction = function () {
    // Reset timer (next abduction in 4–8 minutes)
    this.abductCd = 240 + this.rnd() * 240;

    // Pick a random non-god Boop
    var candidates = this.boops.filter(function (b) { return !b.god; });
    if (!candidates.length) return;
    var target = candidates[(this.rnd() * candidates.length) | 0];

    // Remove from active sim, mark abducted
    target.abducted = true;
    var idx = this.boops.indexOf(target);
    if (idx >= 0) this.boops.splice(idx, 1);
    this.abductedBoops.push({ boop: target, returnAt: this.totalTime + 60 + this.rnd() * 60 });

    // Set UFO event target coordinates in weather so the event knows where to go
    this.weather.ufoTargetX = target.x;
    this.weather.ufoTargetY = target.y;

    // Witness memories for nearby Boops
    for (var wi = 0; wi < this.boops.length; wi++) {
      var witness = this.boops[wi];
      var wdx = witness.x - target.x;
      var wdy = witness.y - target.y;
      if (wdx * wdx + wdy * wdy < 100) { // within 10 tiles
        WB.boops.addMemory(witness, "witnessed", {
          who: target.name, time: this.totalTime, importance: 4,
          text: "saw " + target.name + " taken by lights"
        });
        if (WB.boops && WB.boops.setHiddenState) {
          WB.boops.setHiddenState(witness, "WITNESS", {
            rumorStrength: Math.min(1, (witness.rumorStrength || 0) + 0.35),
            witnessCount: (witness.witnessCount || 0) + 1,
          });
        }
        this.spawnBubble(witness, "!!!!", 2.8);
      }
    }
    // Witnesses scatter from the abduction site in fright
    this.startle(target.x, target.y, 11);

    // Trigger the visual event
    var ctx = this._buildCtx();
    ctx.isNight = this.isNight;
    ctx.timeOfDay = this.timeOfDay;
    ctx.cam = WB.viewport || { x: this.world.w / 2, y: this.world.h / 2, viewW: this.world.w, viewH: this.world.h };
    this.events.trigger("alienAbduction", ctx);
    if (WB.ui && WB.ui.toast) WB.ui.toast(target.name + " is taken by something in the sky.");
  };

  Sim.prototype._returnAbductee = function (entry) {
    var b = entry.boop;
    b.abducted = false;
    b.returned = true;
    b.returnGlow = 6; // glows for ~33s
    b.gifted = true;  // came back quickened — a faint sky-given speed
    if (b.skill < 10) b.skill = Math.min(10, b.skill + 2); // and strange new knowledge
    // Place near last known position, on walkable land
    var rx = (b.x + (this.rnd() - 0.5) * 4) | 0;
    var ry = (b.y + (this.rnd() - 0.5) * 4) | 0;
    if (!this.world.walkable(rx, ry)) { rx = b.x | 0; ry = b.y | 0; }
    b.x = rx + 0.5;
    b.y = ry + 0.5;
    b.vx = 0; b.vy = 0;

    // Slight hue shift — came back a little different
    b.hue = (b.hue + 15 + this.rnd() * 20) % 360;

    // Core memory of the abduction (importance 5 — this sticks)
    WB.boops.addMemory(b, "abducted", {
      time: this.totalTime, importance: 5,
      text: "I was taken by lights. Stars everywhere."
    });
    if (WB.boops && WB.boops.setHiddenState) {
      WB.boops.setHiddenState(b, "DENIED", {
        rumorStrength: Math.max(b.rumorStrength || 0, 0.3),
        witnessCount: (b.witnessCount || 0),
      });
    }

    this.boops.push(b);

    // Visual: arrival particles + return bubble
    for (var k = 0; k < 14; k++) {
      this.spawnParticle({
        kind: "spark", x: b.x, y: b.y,
        vx: (this.rnd() - 0.5) * 5,
        vy: -Math.abs(this.rnd() * 4) - 0.5,
        life: 1.2, maxLife: 1.2, size: 2,
      });
    }
    this.spawnBubble(b, "…the lights…", 4.5);

    // UFO comes back for return — set up a brief return event
    this.weather.ufoTargetX = b.x;
    this.weather.ufoTargetY = b.y;
    var ctx = this._buildCtx();
    ctx.isNight = this.isNight;
    ctx.timeOfDay = this.timeOfDay;
    ctx.cam = WB.viewport || { x: this.world.w / 2, y: this.world.h / 2, viewW: this.world.w, viewH: this.world.h };
    this.events.trigger("alienAbduction", ctx);
    if (WB.ui && WB.ui.toast) WB.ui.toast(b.name + " has returned — changed, quiet, glowing.");
  };

  // Ambient birds: small V-shaped silhouettes drift across the sky occasionally.
  Sim.prototype._birdTick = function (dt) {
    this._birdCd = (this._birdCd || 0) - dt;
    if (this._birdCd > 0 || this.isNight) return;
    this._birdCd = 30 + this.rnd() * 40;
    var n = 1 + (this.rnd() * 3 | 0);
    var cam = WB.viewport || { x: this.world.w / 2, y: this.world.h / 2, viewW: this.world.w, viewH: this.world.h };
    var fromLeft = this.rnd() < 0.5;
    for (var i = 0; i < n; i++) {
      var startX = fromLeft ? cam.x - cam.viewW * 0.6 : cam.x + cam.viewW * 0.6;
      var startY = cam.y - cam.viewH * 0.2 + (this.rnd() - 0.5) * cam.viewH * 0.3;
      var speed = (fromLeft ? 1 : -1) * (5 + this.rnd() * 4);
      this.spawnParticle({
        kind: "bird",
        x: startX + (this.rnd() - 0.5) * 4,
        y: startY + i * 0.8,
        vx: speed,
        vy: (this.rnd() - 0.5) * 0.6,
        life: cam.viewW / Math.abs(speed) + 2,
        maxLife: cam.viewW / Math.abs(speed) + 2,
        size: 1,
      });
    }
  };

  Sim.prototype._updateParticles = function (dt) {
    var ps = this.particles;
    for (var i = ps.length - 1; i >= 0; i--) {
      var p = ps[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === "spark") p.vy += 6 * dt;
      p.life -= dt;
      if (p.life <= 0) {
        if (p.onLand) p.onLand();
        ps.splice(i, 1);
      }
    }
  };

  Sim.prototype._progress = function (dt) {
    // settlement: sampled clusters occasionally raise a nest
    var bn = this.boops.length;
    if (bn > 0) {
      var samples = Math.min(6, bn);
      for (var s = 0; s < samples; s++) {
        var b = this.boops[(this.rnd() * bn) | 0];
        var near = 0;
        var found = this.findNeighbor(b, 3, null);
        if (found) {
          var f2 = this.findNeighbor(found, 3, function (o) {
            return o !== b;
          });
          near = f2 ? 2 : 1;
        }
        if (near >= 2 && this.rnd() < 0.03 && this.world.walkable(b.x | 0, b.y | 0)) {
          this.world.buildNest(b.x | 0, b.y | 0);
        }
      }
    }
    // era only advances
    var pop = this.boops.length;
    var nests = this.world.nestCount;
    var era = 0;
    if (pop >= 12) era = 1;
    if (nests >= 3) era = 2;
    if (nests >= 10 && pop >= 40) era = 3;
    if (era > this.era) this.era = era;

    // Memory decay: once per sim-day, reduce importance of all memories slightly
    this._memDecayCd = (this._memDecayCd || DAY_LEN) - dt;
    if (this._memDecayCd <= 0) {
      this._memDecayCd = DAY_LEN;
      for (var mi = 0; mi < this.boops.length; mi++) {
        var mb = this.boops[mi];
        if (!mb.memory || !mb.memory.length) continue;
        for (var mj = mb.memory.length - 1; mj >= 0; mj--) {
          var mem = mb.memory[mj];
          // Core memories (importance ≥ 4) decay at half rate
          mem.importance -= mem.importance >= 4 ? 0.04 : 0.08;
          if (mem.importance < 0.1) mb.memory.splice(mj, 1);
        }
      }
    }
  };

  // Manually fire an event (god toolbar). Builds a ctx with current cam/night.
  Sim.prototype.triggerEvent = function (name) {
    var ctx = this._buildCtx();
    ctx.isNight = this.isNight;
    ctx.timeOfDay = this.timeOfDay;
    ctx.cam = WB.viewport || { x: this.world.w / 2, y: this.world.h / 2, viewW: this.world.w, viewH: this.world.h };
    this.events.trigger(name, ctx);
  };

  Sim.prototype.stats = function () {
    var humans = 0;
    var godName = "";
    for (var i = 0; i < this.boops.length; i++) {
      if (this.boops[i].evo >= 3) humans++;
      if (this.boops[i].id === this.godId) godName = this.boops[i].name;
    }
    return {
      pop: this.boops.length,
      maxPop: this.maxPop,
      humans: humans,
      god: godName,
      flowers: this.world.flowerCount,
      trees: this.world.treeCount,
      nests: this.world.nestCount,
      era: ERA_NAMES[this.era],
      day: Math.floor(this.totalTime / DAY_LEN) + 1,
      timeOfDay: this.timeOfDay,
      isNight: this.isNight,
      events: this.events.activeLabels(),
      particles: this.particles.length,
      resources: this.resources,
      treasure: this.treasure,
      cows: this.cows.length,
    };
  };

  // ---- save / load ----
  Sim.prototype.serialize = function () {
    var flowers = [];
    var trees = [];
    var nests = [];
    var ores = [];
    for (var i = 0; i < this.world.flower.length; i++) {
      if (this.world.flower[i] > 0) flowers.push([i, this.world.flower[i]]);
      if (this.world.tree[i] > 0) trees.push([i, this.world.tree[i]]);
      if (this.world.nest[i] > 0) nests.push([i, this.world.nest[i]]);
      if (this.world.ore[i] > 0) ores.push([i, this.world.ore[i], this.world.oreAmt[i]]);
    }
    var godIndex = -1;
    for (var gi = 0; gi < this.boops.length; gi++) {
      if (this.boops[gi].id === this.godId) godIndex = gi;
    }
    return {
      v: 4,
      seed: this.seed,
      timeOfDay: this.timeOfDay,
      totalTime: this.totalTime,
      era: this.era,
      lifecycle: this.lifecycle,
      firstHuman: this._firstHuman,
      godIndex: godIndex,
      edits: this.world.edits,
      flowers: flowers,
      trees: trees,
      nests: nests,
      ores: ores,
      resources: this.resources,
      treasure: this.treasure,
      toolBonus: this.toolBonus,
      glassCrack: this.glassCrack || 0,
      glassPulse: this.glassPulse || 0,
      director: WB.director && WB.director.serialize ? WB.director.serialize() : null,
      cows: this.cows.map(function (c) { return { x: c.x, y: c.y, milk: c.milk }; }),
      boops: this.boops.map(function (b) {
        // Serialize top-3 memories by importance to keep save size small
        var topMems = (b.memory || []).slice().sort(function(a,c){return c.importance-a.importance;}).slice(0,3);
        return {
          x: b.x, y: b.y, hue: b.hue, sat: b.sat, light: b.light,
          energy: b.energy, age: b.age, name: b.name,
          evo: b.evo, evoProgress: b.evoProgress, persona: b.persona,
          friends: (b.friends || []).slice(0, 3),
          memory: topMems,
          returned: b.returned || false,
          returnGlow: b.returnGlow || 0,
          homeX: b.homeX || b.x,
          homeY: b.homeY || b.y,
          job: b.job || null,
          carry: b.carry || null,
          skill: b.skill || 0,
          title: b.title || "",
          gifted: b.gifted || false,
          hiddenState: b.hiddenState || "NORMAL",
          hiddenStateAge: b.hiddenStateAge || 0,
          rumorStrength: b.rumorStrength || 0,
          witnessCount: b.witnessCount || 0,
        };
      }),
    };
  };

  Sim.prototype.deserialize = function (d) {
    if (!d || (d.v !== 1 && d.v !== 2 && d.v !== 3 && d.v !== 4)) return false;
    this.seed = d.seed;
    this.rnd = WB.rng.mulberry32(WB.rng.hashSeed(d.seed));
    var w = this.world;
    w.generate(d.seed);
    // re-apply terrain edits
    if (d.edits) {
      for (var key in d.edits) {
        var idx = +key;
        var ev = d.edits[key];
        w.elev[idx] = ev;
        w.edits[idx] = ev;
        w.biome[idx] = w.biomeFor(ev, w.moist[idx]);
      }
    }
    w.flower.fill(0);
    w.tree.fill(0);
    w.nest.fill(0);
    w.ore.fill(0);
    w.oreAmt.fill(0);
    w.foodList.length = 0;
    w.oreList.length = 0;
    w.flowerCount = 0;
    w.treeCount = 0;
    w.nestCount = 0;
    w.oreCount = 0;
    var i;
    if (d.flowers) {
      for (i = 0; i < d.flowers.length; i++) {
        var fi = d.flowers[i][0];
        var fs = d.flowers[i][1];
        w.flower[fi] = fs;
        if (fs === 4) {
          w.foodList.push(fi);
          w.flowerCount++;
        }
      }
    }
    if (d.trees) {
      for (i = 0; i < d.trees.length; i++) {
        w.tree[d.trees[i][0]] = d.trees[i][1];
        w.treeCount++;
      }
    }
    if (d.nests) {
      for (i = 0; i < d.nests.length; i++) {
        w.nest[d.nests[i][0]] = d.nests[i][1];
        w.nestCount++;
      }
    }
    if (d.ores) {
      for (i = 0; i < d.ores.length; i++) {
        var oidx = d.ores[i][0];
        w.ore[oidx] = d.ores[i][1];
        w.oreAmt[oidx] = d.ores[i][2];
        w.oreList.push(oidx);
        w.oreCount++;
      }
    }
    // Economy stockpile + livestock (merge onto defaults so older saves gain new keys)
    this.resources = { wood: 0, stone: 0, copper: 0, iron: 0, gold: 0, crystal: 0, diamond: 0, milk: 0, butter: 0 };
    if (d.resources) for (var rk in d.resources) this.resources[rk] = d.resources[rk];
    this.treasure = d.treasure || 0;
    this.toolBonus = d.toolBonus || 1;
    this.glassCrack = d.glassCrack || 0;
    this.glassPulse = d.glassPulse || 0;
    this.cows = [];
    this._cowId = 1;
    var self2 = this;
    (d.cows || []).forEach(function (sc) {
      self2.cows.push({
        id: self2._cowId++, x: sc.x, y: sc.y, px: sc.x, py: sc.y,
        tx: sc.x, ty: sc.y, milk: sc.milk || 0, grazeCd: 0, bob: 0,
      });
    });
    w.fullDirty = true;
    WB.boops.resetIds();
    this.boops.length = 0;
    var self = this;
    (d.boops || []).forEach(function (sb) {
      var b = WB.boops.make(self.rnd, sb.x, sb.y, sb.hue);
      b.sat = sb.sat;
      b.light = sb.light;
      b.energy = sb.energy;
      b.age = sb.age;
      b.name = sb.name;
      if (sb.evo != null) b.evo = sb.evo;
      if (sb.evoProgress != null) b.evoProgress = sb.evoProgress;
      if (sb.persona) b.persona = sb.persona;
      if (sb.friends) b.friends = sb.friends;
      if (sb.memory) b.memory = sb.memory;
      if (sb.returned) { b.returned = true; b.returnGlow = sb.returnGlow || 0; }
      if (sb.homeX != null) b.homeX = sb.homeX;
      if (sb.homeY != null) b.homeY = sb.homeY;
      if (sb.job) b.job = sb.job;
      if (sb.carry) b.carry = sb.carry;
      if (sb.skill) b.skill = sb.skill;
      if (sb.title) b.title = sb.title;
      if (sb.gifted) b.gifted = sb.gifted;
      if (WB.boops && WB.boops.setHiddenState) WB.boops.setHiddenState(b, sb.hiddenState || "NORMAL");
      else b.hiddenState = sb.hiddenState || "NORMAL";
      b.hiddenStateAge = sb.hiddenStateAge || 0;
      b.rumorStrength = sb.rumorStrength || 0;
      b.witnessCount = sb.witnessCount || 0;
      self.boops.push(b);
    });
    this.timeOfDay = d.timeOfDay || 0.32;
    this.totalTime = d.totalTime || 0;
    this.era = d.era || 0;
    this.lifecycle = !!d.lifecycle;
    this._firstHuman = !!d.firstHuman;
    if (WB.director && WB.director.deserialize) {
      if (d.director) WB.director.deserialize(d.director);
      else WB.director.resetForWorld(d.seed);
    }
    this.bubbles.length = 0;
    // restore god by index (ids are regenerated on load)
    if (d.godIndex != null && d.godIndex >= 0 && this.boops[d.godIndex]) {
      this.boops[d.godIndex].god = true;
      this.godId = this.boops[d.godIndex].id;
    } else {
      this._assignGod();
    }
    this.events = new WB.Events.Manager();
    this.particles.length = 0;
    this._initGrid();
    return true;
  };

  WB.Sim = Sim;
  WB.DAY_LEN = DAY_LEN;
  WB.ERA_NAMES = ERA_NAMES;
})((window.WB = window.WB || {}));
