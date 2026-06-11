/* Boops cinematic director: day-one phase, visible branch choice, shot preset,
   quality profile, and routine tags. Simulation owns behavior; this layer owns
   the episode surface and light-touch pressure values. */
(function (WB) {
  "use strict";

  var BRANCHES = {
    nurture: {
      label: "Nurture",
      tone: "care protocol",
      trust: 0.82,
      pressure: 0.16,
      color: "#9fe7c8",
      line: "Food, shelter, comfort. The colony learns the observer is gentle.",
    },
    test: {
      label: "Test",
      tone: "stress protocol",
      trust: 0.48,
      pressure: 0.42,
      color: "#ffd36f",
      line: "Small interventions. Measured fear. The box starts answering back.",
    },
    contain: {
      label: "Contain",
      tone: "lock protocol",
      trust: 0.28,
      pressure: 0.68,
      color: "#ff8fa1",
      line: "Seal the boundary. The Boops notice the shape of the room.",
    },
  };

  var ROUTINES = ["cook", "repair", "comfort", "watch", "sleep", "argue", "gather", "work"];
  var SHOTS = ["overhead", "low", "settlement", "glass", "surveillance"];
  var QUALITIES = ["performance", "balanced", "cinematic"];

  function clamp01(v) {
    return Math.max(0, Math.min(1, v));
  }

  function valid(list, value, fallback) {
    for (var i = 0; i < list.length; i++) if (list[i] === value) return value;
    return fallback;
  }

  function Director(sim) {
    this.sim = sim || null;
    this.resetForWorld("");
  }

  Director.prototype.resetForWorld = function (seed) {
    this.seed = seed || "";
    this.episodeDay = 1;
    this.episodePhase = "establishing";
    this.branchPath = "";
    this.playerTrust = 0.58;
    this.containmentPressure = 0.24;
    this.shotPreset = "overhead";
    this.qualityProfile = this._qualityFromURL();
    this.cinematicFlags = {
      choiceShown: false,
      choiceMade: false,
      anomalySeeded: false,
      endOfDayLocked: false,
    };
    this.choiceVersion = 0;
    this.shotVersion = 0;
    this.qualityVersion = 0;
    this.phaseVersion = 0;
  };

  Director.prototype._qualityFromURL = function () {
    try {
      var q = new URLSearchParams(window.location.search).get("quality");
      return valid(QUALITIES, q, "balanced");
    } catch (e) {
      return "balanced";
    }
  };

  Director.prototype.serialize = function () {
    return {
      episodeDay: this.episodeDay,
      episodePhase: this.episodePhase,
      branchPath: this.branchPath,
      playerTrust: this.playerTrust,
      containmentPressure: this.containmentPressure,
      shotPreset: this.shotPreset,
      qualityProfile: this.qualityProfile,
      cinematicFlags: Object.assign({}, this.cinematicFlags),
    };
  };

  Director.prototype.deserialize = function (d) {
    if (!d) return false;
    this.episodeDay = Math.max(1, d.episodeDay || 1);
    this.episodePhase = d.episodePhase || "establishing";
    this.branchPath = BRANCHES[d.branchPath] ? d.branchPath : "";
    this.playerTrust = clamp01(d.playerTrust != null ? d.playerTrust : 0.58);
    this.containmentPressure = clamp01(d.containmentPressure != null ? d.containmentPressure : 0.24);
    this.shotPreset = valid(SHOTS, d.shotPreset, "overhead");
    this.qualityProfile = valid(QUALITIES, d.qualityProfile, this._qualityFromURL());
    this.cinematicFlags = Object.assign({
      choiceShown: false,
      choiceMade: !!this.branchPath,
      anomalySeeded: false,
      endOfDayLocked: false,
    }, d.cinematicFlags || {});
    this.choiceVersion++;
    this.shotVersion++;
    this.qualityVersion++;
    this.phaseVersion++;
    return true;
  };

  Director.prototype.step = function (dt, sim) {
    if (sim) this.sim = sim;
    sim = this.sim;
    if (!sim) return;

    var day = Math.floor(sim.totalTime / (WB.DAY_LEN || 95)) + 1;
    if (day !== this.episodeDay) {
      this.episodeDay = day;
      if (day > 1) this.cinematicFlags.endOfDayLocked = true;
    }

    var oldPhase = this.episodePhase;
    if (!this.branchPath) {
      if (sim.totalTime < 10) this.episodePhase = "establishing";
      else if (sim.totalTime < 28) this.episodePhase = "routine";
      else this.episodePhase = "choice";
    } else if (sim.totalTime < 58) {
      this.episodePhase = "consequence";
    } else if (sim.totalTime < 85) {
      this.episodePhase = "first-anomaly";
    } else {
      this.episodePhase = "day-lock";
      this.cinematicFlags.endOfDayLocked = true;
    }
    if (oldPhase !== this.episodePhase) this.phaseVersion++;

    this._assignRoutines(sim);
    this._branchPressure(sim, dt);
  };

  Director.prototype._assignRoutines = function (sim) {
    var branch = this.branchPath || "nurture";
    for (var i = 0; i < sim.boops.length; i++) {
      var b = sim.boops[i];
      if (!b || b.dead || b.abducted) continue;
      var tag = "gather";
      if (b.state === "rest" || b.state === "stargaze") tag = "sleep";
      else if (b.state === "work") tag = b.job === "builder" ? "repair" : "work";
      else if (b.state === "seekFood" || b.state === "drink") tag = "cook";
      else if (b.state === "social" || b.state === "play") tag = branch === "test" ? "argue" : "comfort";
      else if (b.hiddenState && b.hiddenState !== "NORMAL") tag = "watch";
      else {
        var pick = (b.id + Math.floor(sim.totalTime / 7) + branch.length) % ROUTINES.length;
        tag = ROUTINES[pick];
      }
      if (branch === "contain" && (i + Math.floor(sim.totalTime / 5)) % 5 === 0) tag = "watch";
      b.routineTag = tag;
      b.routineWeight = branch === "nurture" ? 0.35 : branch === "test" ? 0.55 : 0.78;
    }
  };

  Director.prototype._branchPressure = function (sim, dt) {
    if (!this.branchPath) return;
    var branch = this.branchPath;
    var drift = branch === "nurture" ? -0.006 : branch === "test" ? 0.008 : 0.012;
    this.containmentPressure = clamp01(this.containmentPressure + drift * dt);
    if (branch === "nurture") this.playerTrust = clamp01(this.playerTrust + 0.006 * dt);
    if (branch === "contain") this.playerTrust = clamp01(this.playerTrust - 0.004 * dt);

    if (!this.cinematicFlags.anomalySeeded && sim.totalTime > 60 && this.containmentPressure > 0.36) {
      this.cinematicFlags.anomalySeeded = true;
      this.phaseVersion++;
      sim.glassPulse = Math.max(sim.glassPulse || 0, branch === "contain" ? 0.65 : 0.42);
      if (branch !== "nurture" && WB.boops && WB.boops.setHiddenState) {
        for (var i = 0, seeded = 0; i < sim.boops.length && seeded < 2; i++) {
          var b = sim.boops[i];
          if (!b || b.hiddenState !== "NORMAL") continue;
          WB.boops.setHiddenState(b, "WITNESS", {
            rumorStrength: branch === "contain" ? 0.42 : 0.28,
            witnessCount: 1,
          });
          seeded++;
        }
      }
    }
  };

  Director.prototype.chooseBranch = function (branch) {
    if (!BRANCHES[branch]) return false;
    this.branchPath = branch;
    this.playerTrust = BRANCHES[branch].trust;
    this.containmentPressure = BRANCHES[branch].pressure;
    this.cinematicFlags.choiceShown = true;
    this.cinematicFlags.choiceMade = true;
    this.episodePhase = "consequence";
    this.choiceVersion++;
    this.phaseVersion++;
    var sim = this.sim;
    if (sim) {
      if (branch === "nurture") {
        for (var i = 0; i < 40; i++) {
          var land = sim.world.randomLand(sim.rnd);
          if (land) sim.world.plantFlowerAt(land.x, land.y);
        }
        sim.weather.calm = Math.max(sim.weather.calm || 0, 22);
      } else if (branch === "test") {
        sim.flash = Math.max(sim.flash || 0, 0.45);
        sim.glassPulse = Math.max(sim.glassPulse || 0, 0.35);
      } else if (branch === "contain") {
        sim.glassPulse = Math.max(sim.glassPulse || 0, 0.72);
        sim.glassCrack = Math.max(sim.glassCrack || 0, 0.12);
      }
    }
    return true;
  };

  Director.prototype.setShot = function (shot) {
    this.shotPreset = valid(SHOTS, shot, this.shotPreset || "overhead");
    this.shotVersion++;
  };

  Director.prototype.setQualityProfile = function (profile) {
    this.qualityProfile = valid(QUALITIES, profile, this.qualityProfile || "balanced");
    this.qualityVersion++;
  };

  Director.prototype.branchInfo = function () {
    return this.branchPath ? BRANCHES[this.branchPath] : null;
  };

  Director.prototype.branchOptions = function () {
    return BRANCHES;
  };

  Director.prototype.phaseLabel = function () {
    if (this.episodePhase === "establishing") return "establishing shot";
    if (this.episodePhase === "routine") return "routine montage";
    if (this.episodePhase === "choice") return "first intervention";
    if (this.episodePhase === "consequence") return "branch consequence";
    if (this.episodePhase === "first-anomaly") return "first anomaly";
    return "day one lock";
  };

  WB.Director = Director;
})((window.WB = window.WB || {}));
