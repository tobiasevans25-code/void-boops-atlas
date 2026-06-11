/* WorldBox Boops — the creatures. Each Boop is a lightweight agent with a
   small state machine (wander / seek food / socialize / rest). Behaviour is
   updated by the fixed-timestep sim, not the render loop, so motion stays
   stable regardless of frame rate. Names + palette echo the Statiic State
   companion language (re-implemented here, not imported). */
(function (WB) {
  "use strict";

  var NAMES = [
    "Mira", "Pip", "Noa", "Bea", "Lume", "Sora", "Fenn", "Wren", "Echo",
    "Sage", "Juno", "Linny", "Pico", "Tiko", "Mossy", "Bramble", "Dot",
    "Fig", "Coral", "Wisp", "Pebble", "Yarn", "Ode", "Nim", "Tansy",
  ];
  // Calm palette hues (teal / indigo / violet / peach / rose / sage).
  var HUES = [170, 188, 225, 268, 292, 22, 344, 104];

  var SPEED = 2.3; // tiles / second (cruise)
  var DRAIN_MOVE = 1.9; // energy / second while active
  var DRAIN_REST = 0.5;
  var HUNGER = 48; // below this, go find food
  var EAT_RADIUS = 0.7;
  var MATURE_AGE = 22; // seconds before a Boop can reproduce
  var REPRO_CD = 26;
  var REPRO_ENERGY = 68;

  var MOODS = {
    SLEEPY: "sleepy",
    HUNGRY: "hungry",
    PLAYFUL: "playful",
    CURIOUS: "curious",
    CONTENT: "content",
    CALM: "calm",
    SCARED: "scared",
    AWED: "awed",
    SOCIAL: "social",
  };

  // Evolution stages. Each unlocks only once the civilization (world era)
  // is advanced enough, so you watch Boops become people as the world blooms.
  var EVO_NAMES = ["Boop", "Sprout", "Folk", "Human"];
  var EVO_NEED = [14, 30, 52]; // evoProgress needed to reach stage i+1
  var EVO_ERA = [1, 2, 3]; // world era required for that step

  var PERSONAS = [
    "curious", "gentle", "bold", "shy", "dreamy", "chatty", "stoic", "sunny",
  ];

  // Reserved for the horror expansion path. Hidden state is persisted now, but
  // not consumed by visible gameplay until later passes.
  var HIDDEN_STATES = [
    "NORMAL",
    "WITNESS",
    "CARRIER",
    "DISTORTED",
    "MIMIC_READY",
    "DENIED",
    "GLASS_LINKED",
  ];

  var nextId = 1;

  function normalizeHiddenState(state) {
    for (var i = 0; i < HIDDEN_STATES.length; i++) {
      if (HIDDEN_STATES[i] === state) return state;
    }
    return "NORMAL";
  }

  function hiddenStateLabel(state) {
    var s = normalizeHiddenState(state);
    if (s === "WITNESS") return "unsettled";
    if (s === "CARRIER") return "echoing";
    if (s === "DISTORTED") return "off";
    if (s === "MIMIC_READY") return "too still";
    if (s === "DENIED") return "not in log";
    if (s === "GLASS_LINKED") return "glass-linked";
    return "normal";
  }

  function setHiddenState(b, next, opts) {
    if (!b) return null;
    var state = normalizeHiddenState(next);
    if (b.hiddenState !== state) {
      b.hiddenState = state;
      b.hiddenStateAge = 0;
    }
    if (opts) {
      if (opts.rumorStrength != null) b.rumorStrength = opts.rumorStrength;
      if (opts.witnessCount != null) b.witnessCount = opts.witnessCount;
    }
    return b;
  }

  function makeBoop(rnd, x, y, hue) {
    var h = hue != null ? hue : HUES[(rnd() * HUES.length) | 0];
    return {
      id: nextId++,
      name: NAMES[(rnd() * NAMES.length) | 0],
      x: x,
      y: y,
      vx: 0,
      vy: 0,
      hue: h,
      sat: 46 + (rnd() * 16 | 0),
      light: 64 + (rnd() * 8 | 0),
      energy: 70 + rnd() * 25,
      age: rnd() * 10,
      state: "wander",
      mood: MOODS.CALM,
      hiddenState: "NORMAL",
      hiddenStateAge: 0,
      rumorStrength: 0,
      witnessCount: 0,
      wanderAng: rnd() * Math.PI * 2,
      foodCd: 0,
      reproCd: REPRO_CD * (0.5 + rnd()),
      socialGlow: 0,
      friendGlow: 0,
      bob: rnd() * Math.PI * 2,
      dead: false,
      evo: 0,
      evoProgress: rnd() * 4,
      persona: PERSONAS[(rnd() * PERSONAS.length) | 0],
      god: false,
      godCd: 6,
      speakCd: 2 + rnd() * 8,
      // Consciousness layer
      friends: [],           // [{id, name}] — up to 3 friends
      memory: [],            // [{type,who,time,importance,text}] — capped at 12
      memCd: 5 + rnd() * 10, // cooldown before ambient memory bubble
      homeX: x,              // home region; updated as Boop explores
      homeY: y,
      actCd: rnd() * 10,     // cooldown before entering play/explore
      nearCd: 0,             // timer tracking prolonged close contact (friendship formation)
      nearId: -1,            // ID of Boop we're standing next to
      exploreX: -1,          // current explore destination
      exploreY: -1,
      // Abduction state
      abducted: false,
      returned: false,
      returnGlow: 0,
      // Economy / jobs
      job: null,          // null | "miner" | "lumberjack" | "farmer"
      carry: null,        // null | {type:"wood"|"gold"|"diamond"|"milk", amount}
      workTarget: null,   // {x,y,idx} resource node, or {cow}
      gatherCd: 0,        // extraction timer at a node
      jobCd: rnd() * 6,   // cooldown before (re)considering a job
      swing: 0,           // tool-swing animation phase (read by renderer)
      // Extra behaviors
      fleeFrom: null,     // {x,y} danger source while fleeing
      fleeCd: 0,          // remaining flee time
      gazeCd: rnd() * 30, // cooldown before next stargaze
      visitCd: 20 + rnd() * 40, // cooldown before a pilgrimage to the god
      // Abilities
      skill: 0,           // 0..10 craft mastery (grows with work)
      skillXp: 0,         // progress toward the next skill level
      title: "",          // earned title (e.g. "Master Miner")
      gifted: false,      // returned-from-abduction Boops gain a quickening
      // Needs
      thirst: rnd() * 25, // 0..100, rises over time; drink at water to reset
      waterTarget: null,  // {x,y} shore destination while drinking
    };
  }

  // Time (seconds) a Boop needs to extract one unit. Mastery + forged tools
  // (a settlement-wide bonus passed via ctx.toolBonus) make work faster.
  function gatherTime(b, ctx) {
    var t = 2.4 * (1 - (b.skill || 0) * 0.06) * (ctx.toolBonus || 1);
    return t < 0.7 ? 0.7 : t;
  }

  var TITLES = { miner: "Miner", lumberjack: "Forester", farmer: "Farmhand" };
  var MASTER = { miner: "Master Miner", lumberjack: "Master Forester", farmer: "Master Farmer" };

  // Reward experience for a completed gather; level up mastery + earn titles.
  function gainSkill(b) {
    b.skillXp += 1;
    if (b.skillXp >= (b.skill + 1) * 2 && b.skill < 10) {
      b.skill++;
      b.skillXp = 0;
      if (b.skill === 3 && b.job) b.title = TITLES[b.job] || "";
      if (b.skill === 7 && b.job) b.title = MASTER[b.job] || "";
    }
  }

  // Personas lean toward certain trades; falls back to a spread otherwise.
  function preferredJob(b, rnd) {
    var p = b.persona;
    if (p === "bold" || p === "stoic") return "miner";
    if (p === "gentle" || p === "dreamy") return "lumberjack";
    if (p === "sunny" || p === "curious") return "farmer";
    return ["miner", "lumberjack", "farmer"][(rnd() * 3) | 0];
  }

  // Try to pick up a job + first work target. Returns true if work was found.
  // Scans are bounded and only run when a Boop is idle (throttled by jobCd).
  function tryTakeJob(b, ctx) {
    var job = b.job || preferredJob(b, ctx.rnd);
    var target = null;
    if (job === "miner")        target = ctx.findOre(b.x, b.y, 90, 0);
    else if (job === "lumberjack") target = ctx.findTree(b.x, b.y, 32);
    else if (job === "farmer")  target = ctx.findCow(b.x, b.y, 44);
    // If the preferred trade has nothing nearby, try the others once.
    if (!target) {
      var alts = ["miner", "lumberjack", "farmer"].filter(function (j) { return j !== job; });
      for (var i = 0; i < alts.length && !target; i++) {
        job = alts[i];
        if (job === "miner")        target = ctx.findOre(b.x, b.y, 90, 0);
        else if (job === "lumberjack") target = ctx.findTree(b.x, b.y, 32);
        else if (job === "farmer")  target = ctx.findCow(b.x, b.y, 44);
      }
    }
    if (!target) return false;
    b.job = job;
    b.workTarget = (job === "farmer") ? { cow: target } : target;
    return true;
  }

  // Work behavior: walk to a node, extract (with tool swings), then haul the
  // loot to the nearest settlement (or home) and deposit it.
  function doWork(b, ctx, dt, speed) {
    var world = ctx.world;

    // ── Hauling: carry loot back to a nest (or home) and deposit ──
    if (b.carry) {
      b.mood = MOODS.CONTENT;
      var nest = world.nearestNest(b.x, b.y, 60);
      var hx = nest ? nest.x : b.homeX;
      var hy = nest ? nest.y : b.homeY;
      steerTo(b, hx, hy, speed);
      if (Math.hypot(hx - b.x, hy - b.y) < 1.4) {
        ctx.deposit(b);                 // adds to the stockpile, clears carry
        b.state = "wander";
        b.jobCd = 3 + ctx.rnd() * 5;
        b.workTarget = null;
      }
      return;
    }

    // ── Gathering: go to the work target and extract ──
    var t = b.workTarget;
    // Validate target still exists; otherwise drop the job.
    var valid = false, tx = 0, ty = 0;
    if (t) {
      if (t.cow) { valid = t.cow.milk >= 1; tx = t.cow.x; ty = t.cow.y; }
      else if (b.job === "miner")     { valid = world.ore[t.idx] !== 0; tx = t.x; ty = t.y; }
      else if (b.job === "lumberjack"){ valid = world.tree[t.idx] === 2; tx = t.x; ty = t.y; }
    }
    if (!valid) {
      // Reacquire a target; give up the job if nothing is reachable.
      if (!tryTakeJob(b, ctx)) {
        b.job = null;
        b.state = "wander";
        b.actCd = 6 + ctx.rnd() * 6;
        b.gatherCd = 0;
      }
      return;
    }

    steerTo(b, tx, ty, speed);
    if (Math.hypot(tx - b.x, ty - b.y) < 1.3) {
      // In range — extract. Slow down + swing the tool.
      b.vx *= 0.6; b.vy *= 0.6;
      b.swing += dt * 9;
      b.mood = MOODS.CONTENT;
      b.gatherCd += dt;
      if (Math.sin(b.swing) > 0.9) ctx.gatherFx(tx, ty, b.job === "lumberjack" ? "wood" : b.job === "farmer" ? "milk" : "ore");
      if (b.gatherCd >= gatherTime(b, ctx)) {
        b.gatherCd = 0;
        var amt = 1 + (b.skill >= 6 ? 1 : 0); // a master worker brings back extra
        if (b.job === "miner") {
          var ot = ctx.mineOre(t.idx);
          if (ot > 0) b.carry = { type: WB.ORE_RESOURCE[ot] || "stone", amount: amt };
        } else if (b.job === "lumberjack") {
          if (ctx.chopTree(t.idx)) b.carry = { type: "wood", amount: amt };
        } else if (b.job === "farmer") {
          if (ctx.milkCow(t.cow)) b.carry = { type: "milk", amount: amt };
        }
        b.workTarget = null; // got the goods (or node gone) → haul / reacquire
        if (b.carry) {
          gainSkill(b);                       // experience → faster, better hauls
          if (ctx.onGathered) ctx.onGathered(b, ctx.totalTime);
        }
      }
    }
  }

  // Add a memory entry to a Boop, capped at 12, shifting oldest when full.
  function addMemory(b, type, opts) {
    var mem = {
      type: type,
      who: (opts && opts.who) || "",
      time: (opts && opts.time) || 0,
      importance: (opts && opts.importance) || 2,
      text: (opts && opts.text) || type,
    };
    if (b.memory.length >= 12) b.memory.shift();
    b.memory.push(mem);
  }

  // Return the memory with the highest importance, or null.
  function topMemory(b) {
    if (!b.memory.length) return null;
    var best = b.memory[0];
    for (var i = 1; i < b.memory.length; i++) {
      if (b.memory[i].importance > best.importance) best = b.memory[i];
    }
    return best;
  }

  // Check whether two Boops are already friends.
  function areFriends(a, b) {
    for (var i = 0; i < a.friends.length; i++) {
      if (a.friends[i].id === b.id) return true;
    }
    return false;
  }

  // Steer helper: nudge velocity toward (tx,ty) at a given speed.
  function steerTo(b, tx, ty, speed) {
    var dx = tx - b.x;
    var dy = ty - b.y;
    var d = Math.hypot(dx, dy) || 1;
    b.vx += ((dx / d) * speed - b.vx) * 0.18;
    b.vy += ((dy / d) * speed - b.vy) * 0.18;
  }

  function update(b, ctx, dt) {
    if (b.dead) return;
    var world = ctx.world;
    var rnd = ctx.rnd;
    b.age += dt;
    b.bob += dt * 3;
    if (b.foodCd > 0) b.foodCd -= dt;
    if (b.reproCd > 0) b.reproCd -= dt;
    if (b.socialGlow > 0) b.socialGlow -= dt;
    if (b.friendGlow > 0) b.friendGlow -= dt;
    if (b.actCd > 0) b.actCd -= dt;
    if (b.memCd > 0) b.memCd -= dt;
    if (b.jobCd > 0) b.jobCd -= dt;
    if (b.fleeCd > 0) b.fleeCd -= dt;
    if (b.gazeCd > 0) b.gazeCd -= dt;
    if (b.visitCd > 0) b.visitCd -= dt;
    if (b.returnGlow > 0) b.returnGlow -= dt * 0.18; // fade slowly
    if (b.thirst < 100) b.thirst += dt * 1.1;        // grows ~60s empty→thirsty
    if (b.hiddenState && b.hiddenState !== "NORMAL") {
      b.hiddenStateAge += dt;
    } else {
      b.hiddenStateAge = 0;
    }
    if (b.rumorStrength > 0) b.rumorStrength = Math.max(0, b.rumorStrength - dt * 0.0025);

    var night = ctx.isNight;
    var tod = ctx.timeOfDay;
    var resting = false;

    // --- choose state ---
    if (b.fleeCd > 0) {
      b.state = "flee"; // startled — overrides everything until it passes
    } else if (night && b.energy > HUNGER && !b.carry) {
      // Night: most Boops rest, but dreamy/curious ones may stargaze a while.
      if (b.state === "stargaze") {
        // keep gazing until dawn
      } else if ((b.persona === "dreamy" || b.persona === "curious") &&
                 b.gazeCd <= 0 && b.energy > HUNGER + 12) {
        b.state = "stargaze";
        b.gazeCd = 45 + rnd() * 40;
      } else {
        b.state = "rest";
      }
    } else if (b.energy < HUNGER) {
      b.state = "seekFood";
    } else if ((b.thirst > 72 || (b.state === "drink" && b.thirst > 5)) && !b.carry) {
      b.state = "drink"; // parched — go find water (and linger until sated)
    } else if (b.carry) {
      b.state = "work"; // always finish hauling what you're carrying
    } else if ((b.state === "rest" || b.state === "stargaze") && !night) {
      b.state = "wander";
    } else if (!night && b.visitCd <= 0 && ctx.godPos && b.evo >= 1 && !b.god &&
               (b.state === "wander" || b.state === "visit")) {
      // Pilgrimage: occasionally journey to the god-touched Boop.
      b.state = "visit";
    } else if (!night && tod > 0.6 && tod < 0.82 && world.nestCount > 0 &&
               b.persona !== "shy" && b.energy > HUNGER + 4 &&
               (b.state === "wander" || b.state === "gather")) {
      // Evening gathering at the village.
      b.state = "gather";
    } else if (!night && b.evo >= 1 && (ctx.era | 0) >= 1 && b.energy > HUNGER + 12 &&
               b.state === "wander" && b.actCd <= 0 && b.jobCd <= 0 &&
               rnd() < 0.7 && tryTakeJob(b, ctx)) {
      // Take up a trade — checked BEFORE social so workers actually work; the
      // job cooldown after each haul leaves room to socialize/play in between.
      b.state = "work";
    } else if (b.reproCd <= 0 && b.age > MATURE_AGE && b.energy > REPRO_ENERGY) {
      b.state = "social";
    } else if (b.state === "wander" && b.actCd <= 0 && !night) {
      // Otherwise play or explore, based on persona + energy.
      var p = b.persona;
      if (b.energy > 78 && (p === "playful" || p === "sunny" || p === "chatty")) {
        b.state = "play";
      } else if (p === "curious" || p === "dreamy" || p === "bold") {
        b.state = "explore";
        b.exploreX = -1; // reset destination so it gets picked fresh
        b.exploreY = -1;
      }
    } else if ((b.state === "play" || b.state === "explore" || b.state === "gather" ||
                b.state === "visit") &&
               (b.energy < HUNGER + 10 || night)) {
      b.state = "wander";
    }

    // upright forms stride a little faster; returned-from-abduction Boops keep
    // a faint sky-quickening; skilled workers move with a little more purpose.
    var speed = SPEED * (1 + b.evo * 0.06) * (b.gifted ? 1.18 : 1) * (1 + (b.skill || 0) * 0.01);

    if (b.state === "seekFood") {
      b.mood = MOODS.HUNGRY;
      // Re-scan for nearest mature flower on a cooldown (cheap, bounded).
      if (b.foodCd <= 0 || b.targetIdx == null) {
        b.targetIdx = nearestFood(world, b.x, b.y, 18);
        b.foodCd = 0.6;
      }
      if (b.targetIdx != null) {
        var tx = (b.targetIdx % world.w) + 0.5;
        var ty = ((b.targetIdx / world.w) | 0) + 0.5;
        if (world.flower[b.targetIdx] !== 4) {
          b.targetIdx = null;
        } else {
          steerTo(b, tx, ty, speed * 1.05);
          if (Math.hypot(tx - b.x, ty - b.y) < EAT_RADIUS) {
            b.energy = Math.min(100, b.energy + world.eatFlower(b.targetIdx));
            b.targetIdx = null;
            b.mood = MOODS.CONTENT;
          }
        }
      } else {
        wander(b, world, rnd, dt, speed);
      }
    } else if (b.state === "rest") {
      resting = true;
      b.mood = MOODS.SLEEPY;
      // drift toward a nest if one is near, else settle in place
      var nest = world.nearestNest(b.x, b.y, 14);
      if (nest) steerTo(b, nest.x, nest.y, speed * 0.4);
      b.vx *= 0.9;
      b.vy *= 0.9;
    } else if (b.state === "flee") {
      // Run away from the danger source until the fright passes.
      b.mood = MOODS.SCARED;
      if (b.fleeFrom) {
        var fdx = b.x - b.fleeFrom.x, fdy = b.y - b.fleeFrom.y;
        var fdd = Math.hypot(fdx, fdy) || 1;
        steerTo(b, b.x + (fdx / fdd) * 5, b.y + (fdy / fdd) * 5, speed * 1.7);
      } else {
        wander(b, world, rnd, dt, speed);
      }
      if (b.fleeCd <= 0) { b.state = "wander"; b.fleeFrom = null; }
    } else if (b.state === "drink") {
      // Head to the nearest shore and drink (movement collision stops at water).
      b.mood = MOODS.HUNGRY;
      if (!b.waterTarget) b.waterTarget = world.nearestWater(b.x, b.y, 40);
      if (b.waterTarget) {
        var wdx = b.waterTarget.x - b.x, wdy = b.waterTarget.y - b.y;
        var wdist = Math.hypot(wdx, wdy);
        if (wdist > 1.8) {
          steerTo(b, b.waterTarget.x, b.waterTarget.y, speed);
        } else {
          // at the shore — drink (thirst drains over ~1.7s, then they move on)
          b.vx *= 0.7; b.vy *= 0.7;
          b.thirst = Math.max(0, b.thirst - dt * 40);
          b.energy = Math.min(100, b.energy + 4 * dt);
          b.mood = MOODS.CONTENT;
          if (b.thirst <= 5) { b.state = "wander"; b.waterTarget = null; }
        }
      } else {
        // no water nearby — give up for now
        b.thirst = Math.min(b.thirst, 60);
        b.state = "wander";
        b.waterTarget = null;
      }
    } else if (b.state === "stargaze") {
      // Stand still and look up at the night sky.
      resting = true;
      b.mood = MOODS.AWED;
      b.vx *= 0.82; b.vy *= 0.82;
      if (b.memCd <= 0 && rnd() < 0.025 && ctx.onStargaze) {
        ctx.onStargaze(b, ctx.totalTime);
        b.memCd = 30;
      }
    } else if (b.state === "gather") {
      // Drift to the village and mill about with whoever else is there.
      b.mood = MOODS.SOCIAL;
      var hub = world.nearestNest(b.x, b.y, 45);
      if (hub) {
        if (Math.hypot(hub.x - b.x, hub.y - b.y) > 3.2) {
          steerTo(b, hub.x, hub.y, speed * 0.85);
        } else {
          var pal = ctx.findNeighbor(b, 4.5, null);
          if (pal) steerTo(b, pal.x, pal.y, speed * 0.45);
          else wander(b, world, rnd, dt, speed * 0.5);
          if (b.socialGlow <= 0) b.socialGlow = 0.3;
        }
      } else {
        b.state = "wander";
      }
    } else if (b.state === "visit") {
      // Pilgrimage toward the god-touched Boop; linger, then move on.
      b.mood = MOODS.AWED;
      if (ctx.godPos) {
        var vdist = Math.hypot(ctx.godPos.x - b.x, ctx.godPos.y - b.y);
        if (vdist > 2.4) {
          steerTo(b, ctx.godPos.x, ctx.godPos.y, speed * 0.95);
        } else {
          b.vx *= 0.8; b.vy *= 0.8;
          if (b.socialGlow <= 0) b.socialGlow = 0.4;
          b.visitCd = 60 + rnd() * 80;     // long cooldown before next pilgrimage
          b.state = "wander";
          b.actCd = 4 + rnd() * 4;
          if (ctx.onVisitGod) ctx.onVisitGod(b, ctx.totalTime);
        }
      } else {
        b.visitCd = 40;
        b.state = "wander";
      }
    } else if (b.state === "social") {
      // Look for known friends first (further radius), then any eligible mate
      var mate = null;
      if (b.friends.length > 0) {
        mate = ctx.findNeighbor(b, 7.0, function (o) {
          return areFriends(b, o) && o.reproCd <= 0 && o.energy > REPRO_ENERGY * 0.8;
        });
      }
      if (!mate) {
        mate = ctx.findNeighbor(b, 3.0, function (o) {
          return o.age > MATURE_AGE && o.reproCd <= 0 && o.energy > REPRO_ENERGY;
        });
      }
      if (mate) {
        steerTo(b, mate.x, mate.y, speed * 0.8);
        b.mood = MOODS.PLAYFUL;
        b.socialGlow = 0.6;
        if (Math.hypot(mate.x - b.x, mate.y - b.y) < 1.1) {
          if (ctx.population() < ctx.maxPop) {
            var hue = rnd() < 0.5 ? b.hue : mate.hue;
            var child = ctx.addBoop(b.x + (rnd() - 0.5), b.y + (rnd() - 0.5), hue);
            if (child && ctx.onMet) ctx.onMet(b, mate, ctx.totalTime);
          }
          b.reproCd = REPRO_CD;
          mate.reproCd = REPRO_CD;
          b.energy -= 18;
          mate.energy -= 18;
        }
      } else {
        wander(b, world, rnd, dt, speed);
      }
    } else if (b.state === "play") {
      // Chase a nearby Boop in a playful orbit; faster bob
      b.bob += dt * 3; // extra bob speed for bounce feel
      b.mood = MOODS.PLAYFUL;
      b.socialGlow = Math.max(b.socialGlow, 0.4);
      var playPal = ctx.findNeighbor(b, 5.0, null);
      if (playPal) {
        // Orbit-style: steer toward but slightly overshoot
        var pdx = playPal.x - b.x;
        var pdy = playPal.y - b.y;
        var pd = Math.hypot(pdx, pdy) || 1;
        var orbitAng = Math.atan2(pdy, pdx) + 0.5;
        steerTo(b, b.x + Math.cos(orbitAng) * 2, b.y + Math.sin(orbitAng) * 2, speed * 1.15);
      } else {
        wander(b, world, rnd, dt, speed);
        b.state = "wander";
        b.actCd = 12 + rnd() * 8;
      }
      if (b.energy < 72) {
        b.state = "wander";
        b.actCd = 14 + rnd() * 6;
        if (ctx.onPlayed) ctx.onPlayed(b, ctx.totalTime);
      }
    } else if (b.state === "work") {
      doWork(b, ctx, dt, speed);
    } else if (b.state === "explore") {
      b.mood = MOODS.CURIOUS;
      // Pick a destination far from home if we don't have one
      if (b.exploreX < 0) {
        var ang = rnd() * Math.PI * 2;
        var dist = 15 + rnd() * 18;
        var ex = (b.homeX + Math.cos(ang) * dist) | 0;
        var ey = (b.homeY + Math.sin(ang) * dist) | 0;
        ex = Math.max(1, Math.min(world.w - 2, ex));
        ey = Math.max(1, Math.min(world.h - 2, ey));
        if (world.walkable(ex, ey)) {
          b.exploreX = ex + 0.5;
          b.exploreY = ey + 0.5;
        } else {
          b.state = "wander";
          b.actCd = 8;
        }
      }
      if (b.exploreX >= 0) {
        steerTo(b, b.exploreX, b.exploreY, speed * 0.95);
        var edist = Math.hypot(b.exploreX - b.x, b.exploreY - b.y);
        if (edist < 2.5) {
          // Arrived — update home and wind down
          b.homeX = b.x;
          b.homeY = b.y;
          b.exploreX = -1;
          b.exploreY = -1;
          b.state = "wander";
          b.actCd = 20 + rnd() * 15;
          if (ctx.onExplored) ctx.onExplored(b, ctx.totalTime);
        }
      }
    } else {
      // wander, with light flocking toward nearby content Boops (or friends)
      b.mood = b.energy > 80 ? MOODS.CURIOUS : MOODS.CALM;
      wander(b, world, rnd, dt, speed);
      // shy Boops keep to themselves; sunny/chatty ones flock more readily
      var socialR = b.persona === "shy" ? 1.3 : b.persona === "sunny" || b.persona === "chatty" ? 3.2 : 2.4;
      if (b.persona !== "shy") {
        var nearby = ctx.findNeighbor(b, socialR, null);
        if (nearby) {
          steerTo(b, nearby.x, nearby.y, speed * 0.5);
          if (b.socialGlow <= 0) {
            b.socialGlow = areFriends(b, nearby) ? 0.5 : 0.3;
            b.friendGlow = areFriends(b, nearby) ? 0.5 : 0;
          }
        }
      }

      // Friendship formation: prolonged close contact
      var close = ctx.findNeighbor(b, 1.6, null);
      if (close && !areFriends(b, close)) {
        if (b.nearId === close.id) {
          b.nearCd += dt;
          if (b.nearCd > 1.2 && b.friends.length < 3 && close.friends.length < 3) {
            b.friends.push({ id: close.id, name: close.name });
            close.friends.push({ id: b.id, name: b.name });
            b.nearCd = 0;
            if (ctx.onFriendMade) ctx.onFriendMade(b, close, ctx.totalTime);
          }
        } else {
          b.nearId = close.id;
          b.nearCd = 0;
        }
      } else if (!close) {
        b.nearCd = 0;
      }
    }

    // --- integrate motion with water avoidance ---
    var nx = b.x + b.vx * dt;
    var ny = b.y + b.vy * dt;
    if (!world.walkable(nx | 0, b.y | 0)) {
      b.vx = -b.vx * 0.6;
      nx = b.x;
    }
    if (!world.walkable(b.x | 0, ny | 0)) {
      b.vy = -b.vy * 0.6;
      ny = b.y;
    }
    b.x = WB.rng.clamp(nx, 0.5, world.w - 1.5);
    b.y = WB.rng.clamp(ny, 0.5, world.h - 1.5);

    // --- energy + aging ---
    var moving = Math.abs(b.vx) + Math.abs(b.vy) > 0.2;
    b.energy -= (resting ? DRAIN_REST : moving ? DRAIN_MOVE : DRAIN_MOVE * 0.6) * dt;

    // evolution — thriving Boops advance form as the civilization (era) grows
    if (b.evo < 3) {
      var thrive = (b.energy > 55 ? 1 : 0.35) + (b.socialGlow > 0 ? 0.5 : 0) + (b.god ? 0.7 : 0);
      b.evoProgress += thrive * dt * 0.7;
      if (b.evoProgress >= EVO_NEED[b.evo] && (ctx.era | 0) >= EVO_ERA[b.evo]) {
        b.evo++;
        b.evoProgress = 0;
        if (ctx.onEvolve) ctx.onEvolve(b);
      }
    }

    if (ctx.lifecycle && b.age > ctx.lifespan) {
      // Gentle "return to the stars" — only when lifecycle is enabled.
      b.dead = true;
      ctx.ascend(b);
      return;
    }
    if (b.energy <= 0) {
      // Never a cruel death: a starving Boop slumps to rest and slowly recovers
      // a little, so the world self-regulates without punishment.
      b.energy = 6;
      b.state = "rest";
    }
  }

  function wander(b, world, rnd, dt, speed) {
    b.wanderAng += (rnd() - 0.5) * 2.2 * dt;
    var wx = b.x + Math.cos(b.wanderAng) * 3;
    var wy = b.y + Math.sin(b.wanderAng) * 3;
    // turn away from water ahead
    if (!world.walkable(wx | 0, wy | 0)) b.wanderAng += Math.PI * 0.6;
    steerTo(b, b.x + Math.cos(b.wanderAng) * 2, b.y + Math.sin(b.wanderAng) * 2, speed * 0.7);
  }

  // Bounded nearest mature-flower search around a point. Returns tile index.
  function nearestFood(world, x, y, r) {
    var best = -1;
    var bestD = Infinity;
    var x0 = Math.max(0, (x - r) | 0);
    var x1 = Math.min(world.w - 1, (x + r) | 0);
    var y0 = Math.max(0, (y - r) | 0);
    var y1 = Math.min(world.h - 1, (y + r) | 0);
    for (var ty = y0; ty <= y1; ty++) {
      for (var tx = x0; tx <= x1; tx++) {
        var i = ty * world.w + tx;
        if (world.flower[i] === 4) {
          var dx = tx + 0.5 - x;
          var dy = ty + 0.5 - y;
          var d = dx * dx + dy * dy;
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        }
      }
    }
    return best === -1 ? null : best;
  }

  // A single status glyph summarizing what a Boop is doing right now, so the
  // society reads at a glance. Plain wandering shows nothing (avoids clutter);
  // a hauler shows nothing here because the carried-resource pip already says so.
  function glyph(b) {
    switch (b.state) {
      case "flee":     return "❗";
      case "drink":    return "💧";
      case "seekFood": return "🍎";
      case "rest":     return "💤";
      case "stargaze": return "✦";
      case "social":   return "❤";
      case "play":     return "⚽";
      case "gather":   return "💬";
      case "visit":    return "🙏";
      case "work":
        if (b.carry) return "";
        if (b.job === "miner")      return "⛏";
        if (b.job === "lumberjack") return "🪓";
        if (b.job === "farmer")     return "🥛";
        return "🔨";
      default: return "";
    }
  }

  WB.boops = {
    make: makeBoop,
    update: update,
    addMemory: addMemory,
    topMemory: topMemory,
    areFriends: areFriends,
    glyph: glyph,
    HIDDEN_STATES: HIDDEN_STATES,
    hiddenStateLabel: hiddenStateLabel,
    setHiddenState: setHiddenState,
    NAMES: NAMES,
    HUES: HUES,
    MOODS: MOODS,
    EVO_NAMES: EVO_NAMES,
    PERSONAS: PERSONAS,
    resetIds: function () {
      nextId = 1;
    },
  };
})((window.WB = window.WB || {}));
