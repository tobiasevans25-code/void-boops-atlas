/* The Containment Monitor — an overprotective "OBSERVATION SYSTEM" readout.
 *
 * Poe-layer role (Packet 003): the cute colony already hides a horror substrate
 * (hidden states, mimic flashes, glass cracks, the rewind redact flag). This
 * module gives that substrate a VOICE — a calm diegetic monitor that watches the
 * specimens and lies. The worse the real anomaly state gets, the more
 * aggressively reassuring it becomes ("the too-normal phase"). When the player
 * sees a Mimic flash or a glass tap, the monitor reclassifies it as a lighting
 * artifact or user error. During rewind it insists integrity is 100% and no
 * anomaly is on record — the Rewind Lie, surfaced.
 *
 * Hard contract: this is a READ-ONLY observer. It never mutates the simulation,
 * touches no balance, changes no save schema, and removes nothing cute. Works in
 * both the 2D backup and the 3D route by writing to a self-created DOM panel.
 */
(function (WB) {
  "use strict";

  // Real "how wrong is it" weight per hidden state. GLASS_LINKED is full breach.
  var STATE_WEIGHT = {
    NORMAL: 0,
    WITNESS: 0.12,
    CARRIER: 0.26,
    DISTORTED: 0.46,
    MIMIC_READY: 0.72,
    DENIED: 0.55,
    GLASS_LINKED: 1.0,
  };

  // Calm reassurance lines, indexed loosely by denial stage. The higher the
  // stage, the more the copy insists on perfection while artifacts leak.
  var REASSURE = [
    [ // 0 — cute / genuinely calm
      "all specimens nominal. please continue observation.",
      "colony rhythm within expected parameters.",
      "enclosure sealed. ambient conditions stable.",
    ],
    [ // 1 — first faint wrongness
      "minor variance logged and dismissed. no action required.",
      "all specimens accounted for. please continue observation.",
      "routine fluctuation. enclosure remains sealed.",
    ],
    [ // 2 — suspicious, system stays bright
      "no anomaly on record. you may be tired.",
      "specimen behavior reclassified as enrichment activity.",
      "observation integrity holding. continue as normal.",
    ],
    [ // 3 — paranoid, system over-reassures
      "everything is fine. the colony has never been calmer.",
      "any irregularity you recall is a memory variance. user error.",
      "stability improving. specimens are unusually cooperative.",
    ],
    [ // 4 — containment slipping, system insists on perfection
      "colony performance: PERFECT. please do not adjust observation.",
      "the specimens are not looking at you. continue observation.",
      "all readings optimal. the calm is intentional. remain seated.",
    ],
    [ // 5 — breach, system fully lying / serene
      "containment is PERFECT. there is nothing on the glass.",
      "no record of contact. the tapping is a lighting artifact.",
      "please continue observation. please. continue. observation.",
    ],
  ];

  // Classification lines flashed the instant a real shock is seen on screen —
  // each one calmly denies the thing the player just watched happen.
  var CLASSIFY = {
    mimic: [
      "visual event reclassified: lighting artifact.",
      "silhouette logged as glare. memory variance: user error.",
      "worker expired. nothing waved. continue observation.",
    ],
    glass: [
      "contact on glass: none detected. integrity 100%.",
      "acoustic event filed under: settling enclosure.",
      "the tap is not in the log. you may have imagined it.",
    ],
    denied: [
      "record missing. reclassified as user error.",
      "specimen count corrected. discrepancy was operator fault.",
      "no such worker. please disregard prior frame.",
    ],
    rewind: [
      "rewind integrity 100%. no anomaly on record.",
      "timeline verified clean. the event did not occur.",
      "archive shows worker expired normally. nothing else.",
    ],
  };

  function pick(list, salt) {
    if (!list || !list.length) return "";
    var i = Math.abs(Math.floor(salt)) % list.length;
    return list[i];
  }

  function Gaslight() {
    this.active = false;
    this.exact = false;
    this.el = null;
    this.stage = 0;
    this.anomaly = 0;
    this._noteCd = 0;       // seconds until the calm line may rotate
    this._noteSalt = 0;
    this._flash = 0;        // seconds remaining on a classification flash
    this._flashText = "";
    this._lastShockKey = "";
    this._specShown = 0;
    this._lastTime = 0;
  }

  Gaslight.prototype.init = function () {
    try {
      var mode = new URLSearchParams(window.location.search).get("mode");
      // Keep the clean Boops comparison lane pristine — no horror voice there.
      this.exact = mode === "exact";
    } catch (e) {
      this.exact = false;
    }
    if (this.exact) return;
    this.active = true;
    this._ensurePanel();
  };

  Gaslight.prototype._ensurePanel = function () {
    if (this.el || typeof document === "undefined") return;
    if (document.getElementById("containmentMonitor")) {
      this.el = document.getElementById("containmentMonitor");
      return;
    }
    var p = document.createElement("div");
    p.id = "containmentMonitor";
    p.setAttribute("data-stage", "0");
    p.setAttribute("aria-hidden", "true");
    p.innerHTML =
      '<div class="cm-head">' +
      '<span class="cm-dot"></span>' +
      '<span class="cm-title">OBSERVATION SYSTEM</span>' +
      '<span class="cm-rev" id="cmRev">rev 4</span>' +
      "</div>" +
      '<div class="cm-rows">' +
      '<div class="cm-row"><span>CONTAINMENT</span><b id="cmContain">SEALED</b></div>' +
      '<div class="cm-row"><span>SPECIMENS</span><b id="cmSpec">—</b></div>' +
      '<div class="cm-row"><span>ANOMALY</span><b id="cmAnom">NONE</b></div>' +
      '<div class="cm-row"><span>INTEGRITY</span><b id="cmIntegrity">100%</b></div>' +
      "</div>" +
      '<div class="cm-note" id="cmNote">all specimens nominal. please continue observation.</div>';
    document.body.appendChild(p);
    this.el = p;
  };

  // Derive the *truth* from the sim, then decide how hard to lie about it.
  Gaslight.prototype._observe = function (sim) {
    var boops = sim.boops || [];
    var weight = 0, denied = 0, glassLinked = 0, mimicNow = 0, pop = 0;
    for (var i = 0; i < boops.length; i++) {
      var b = boops[i];
      if (!b || b.dead) continue;
      pop++;
      var hs = b.hiddenState || "NORMAL";
      weight += STATE_WEIGHT[hs] || 0;
      if (hs === "DENIED") denied++;
      if (hs === "GLASS_LINKED") glassLinked++;
      if (hs === "MIMIC_READY" && (b.hiddenStateAge || 0) < 0.6) mimicNow++;
    }
    var crack = sim.glassCrack || 0;
    var pulse = sim.glassPulse || 0;
    // Normalized real anomaly magnitude (0..1).
    var density = pop > 0 ? weight / pop : 0;
    var anomaly = Math.min(1, density * 1.7 + crack * 0.6 + pulse * 0.18 + glassLinked * 0.3);
    return {
      pop: pop, denied: denied, glassLinked: glassLinked, mimicNow: mimicNow,
      crack: crack, pulse: pulse, anomaly: anomaly,
    };
  };

  function stageOf(o) {
    if (o.glassLinked > 0 || o.crack >= 0.5) return 5;
    if (o.anomaly >= 0.55) return 4;
    if (o.anomaly >= 0.34) return 3;
    if (o.anomaly >= 0.18) return 2;
    if (o.anomaly >= 0.07) return 1;
    return 0;
  }

  // Detect a fresh on-screen shock the monitor should immediately deny.
  Gaslight.prototype._shock = function (sim, o) {
    if (sim.rewindActive) return { kind: "rewind", key: "rewind" };
    if (o.mimicNow > 0) return { kind: "mimic", key: "mimic" };
    if (o.pulse > 0.55 && (o.glassLinked > 0 || o.crack > 0.3)) {
      return { kind: "glass", key: "glass:" + Math.round(sim.totalTime) };
    }
    if ((sim.rewindRedact || 0) > 0.4) return { kind: "denied", key: "redact" };
    return null;
  };

  Gaslight.prototype.update = function (sim) {
    if (!this.active || !sim) return;
    if (!this.el) { this._ensurePanel(); if (!this.el) return; }

    var now = sim.totalTime || 0;
    var dt = Math.max(0, Math.min(0.25, now - this._lastTime));
    this._lastTime = now;

    var o = this._observe(sim);
    this.anomaly = o.anomaly;
    var stage = stageOf(o);
    this.stage = stage;

    // Classification flash: the instant a shock is seen, contradict it.
    var shock = this._shock(sim, o);
    if (shock && shock.key !== this._lastShockKey) {
      this._lastShockKey = shock.key;
      this._flash = shock.kind === "rewind" ? 1.0 : 2.6;
      this._flashText = pick(CLASSIFY[shock.kind], now * 7 + this._noteSalt);
    }
    if (!shock) this._lastShockKey = "";
    if (this._flash > 0) this._flash -= dt;

    this._render(sim, o, stage);
  };

  Gaslight.prototype._render = function (sim, o, stage) {
    var el = this.el;
    if (el.getAttribute("data-stage") !== String(stage)) {
      el.setAttribute("data-stage", String(stage));
    }

    // Containment label: stays "SEALED" far too long, then turns serene.
    var contain = stage >= 5 ? "PERFECT" : stage >= 4 ? "OPTIMAL" : stage >= 3 ? "STABLE" : "SEALED";
    setText("cmContain", contain);

    // Specimen count lies: it quietly omits DENIED specimens, so the player's
    // memory ("there were more") never matches the record. Screenshot paranoia.
    var shown = Math.max(0, o.pop - (stage >= 2 ? o.denied : 0));
    setText("cmSpec", String(shown));

    // Anomaly readout is the central lie — almost always "NONE". The asterisk
    // (a footnote it never shows) only leaks during the suspicious middle.
    setText("cmAnom", (stage === 2 || stage === 3) ? "NONE*" : "NONE");

    // Integrity reads 100% even as the glass visibly cracks.
    setText("cmIntegrity", "100%");

    // Note line: classification flash wins; otherwise rotate calm reassurance.
    var note = document.getElementById("cmNote");
    if (note) {
      if (this._flash > 0 && this._flashText) {
        if (note.textContent !== this._flashText) note.textContent = this._flashText;
        note.classList.add("cm-classify");
      } else {
        note.classList.remove("cm-classify");
        this._noteCd -= Math.max(0, Math.min(0.25, (sim.totalTime || 0) - (this._noteAt || 0)));
        this._noteAt = sim.totalTime || 0;
        if (this._noteCd <= 0) {
          this._noteCd = 6 + (stage >= 4 ? 0 : 3);
          this._noteSalt++;
          var bank = REASSURE[Math.min(REASSURE.length - 1, stage)];
          note.textContent = pick(bank, (sim.totalTime || 0) * 0.3 + this._noteSalt);
        }
      }
    }
  };

  function setText(id, txt) {
    var el = document.getElementById(id);
    if (el && el.textContent !== txt) el.textContent = txt;
  }

  var instance = new Gaslight();
  WB.gaslight = instance;

  // Auto-init once the DOM is ready so neither entry point has to remember to.
  function boot() { instance.init(); }
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", boot);
    } else {
      boot();
    }
  }
})((window.WB = window.WB || {}));
