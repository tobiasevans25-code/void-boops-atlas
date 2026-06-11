/* WorldBox Boops — UI layer: god tools, camera input, inspect panel, perf
   overlay, toasts, save/load. Talks to the sim + renderer through their
   public APIs only. */
(function (WB) {
  "use strict";

  var SAVE_KEY = "wb:boops:save:v1";

  var U = {
    sim: null,
    render: null,
    tool: "inspect",
    dragging: false,
    moved: false,
    lastX: 0,
    lastY: 0,
    follow: null,
    perfOn: false,
    el: {},
    _toastT: 0,
    _rewindDraft: null,
  };

  U.init = function (sim, render) {
    this.sim = sim;
    this.render = render;
    var $ = function (id) {
      return document.getElementById(id);
    };
    this.el = {
      hud: $("hud"),
      perf: $("perf"),
      inspect: $("inspect"),
      toast: $("toast"),
      seedInput: $("seedInput"),
      toolbar: $("toolbar"),
      welcome: $("welcome"),
      insName: $("insName"),
      insForm: $("insForm"),
      insMood: $("insMood"),
      insState: $("insState"),
      insPers: $("insPers"),
      insEnergy: $("insEnergy"),
      insMeta: $("insMeta"),
      insAbout: $("insAbout"),
      insTalk: $("insTalk"),
      tabAbout: $("tabAbout"),
      tabTalk: $("tabTalk"),
      chatLog: $("chatLog"),
      chatForm: $("chatForm"),
      chatInput: $("chatInput"),
    };
    this.talkTab = false;
    this._lastSelId = null;
    this._wireTools();
    this._wireButtons();
    this._wireCanvas();
    this._wireKeys();
    this._wireInspector();
    this._ensureRewindUI();
  };

  U._wireInspector = function () {
    var self = this;
    this.el.tabAbout.addEventListener("click", function () {
      self._setTab(false);
    });
    this.el.tabTalk.addEventListener("click", function () {
      self._setTab(true);
    });
    this.el.chatForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var b = self.render.selected;
      var text = self.el.chatInput.value.trim();
      if (!b || b.dead || !text) return;
      self._chatPush("you", text);
      self.el.chatInput.value = "";
      var rep = WB.dialogue.reply(b, text);
      self._chatPush(b.name, rep);
      self.sim.spawnBubble(b, rep.length > 22 ? rep.slice(0, 20) + "…" : rep, 3);
    });
  };

  U._setTab = function (talk) {
    this.talkTab = talk;
    this.el.tabAbout.classList.toggle("active", !talk);
    this.el.tabTalk.classList.toggle("active", talk);
    this.el.insAbout.hidden = talk;
    this.el.insTalk.hidden = !talk;
    if (talk) this.el.chatInput.focus();
  };

  U._chatPush = function (who, text) {
    var line = document.createElement("div");
    line.className = "chat-line " + (who === "you" ? "chat-you" : "chat-boop");
    line.innerHTML = '<span class="chat-who"></span><span class="chat-txt"></span>';
    line.querySelector(".chat-who").textContent = who === "you" ? "you" : who;
    line.querySelector(".chat-txt").textContent = text;
    this.el.chatLog.appendChild(line);
    this.el.chatLog.scrollTop = this.el.chatLog.scrollHeight;
    // keep transcript bounded
    while (this.el.chatLog.childNodes.length > 40) {
      this.el.chatLog.removeChild(this.el.chatLog.firstChild);
    }
  };

  U._wireTools = function () {
    var self = this;
    var btns = document.querySelectorAll("[data-tool]");
    btns.forEach(function (b) {
      b.addEventListener("click", function () {
        self.tool = b.getAttribute("data-tool");
        btns.forEach(function (x) {
          x.classList.toggle("active", x === b);
        });
      });
    });
    var evs = document.querySelectorAll("[data-event]");
    evs.forEach(function (b) {
      b.addEventListener("click", function () {
        self.sim.triggerEvent(b.getAttribute("data-event"));
      });
    });
  };

  U._wireButtons = function () {
    var self = this;
    var sim = this.sim;
    var $ = function (id) {
      return document.getElementById(id);
    };
    $("btnPause").addEventListener("click", function () {
      sim.paused = !sim.paused;
      this.textContent = sim.paused ? "▶ Play" : "⏸ Pause";
    });
    $("btnSpeed").addEventListener("click", function () {
      sim.speed = sim.speed >= 3 ? 1 : sim.speed + 1;
      this.textContent = "⏩ " + sim.speed + "×";
    });
    $("btnNew").addEventListener("click", function () {
      var seed = (self.el.seedInput.value || "").trim() || WB.rng.randomSeedString();
      self.el.seedInput.value = seed;
      sim.init(seed);
      if (WB.director && WB.director.resetForWorld) WB.director.resetForWorld(seed);
      self.render.setSim(sim);
      self.render.selected = null;
      self.follow = null;
      self.toast("New world: " + seed);
    });
    $("btnSave").addEventListener("click", function () {
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify(sim.serialize()));
        self.toast("World saved to this device.");
      } catch (e) {
        self.toast("Couldn't save (storage blocked).");
      }
    });
    var abductBtn = $("btnAbduct");
    if (abductBtn) {
      abductBtn.addEventListener("click", function () {
        if (self.sim.boops.length < 2) { self.toast("Need at least 2 Boops first."); return; }
        self.sim.abductCd = 0; // trigger immediately next tick
        self.toast("An abduction is imminent…");
      });
    }
    $("btnLoad").addEventListener("click", function () {
      try {
        var raw = localStorage.getItem(SAVE_KEY);
        if (!raw) {
          self.toast("No saved world yet.");
          return;
        }
        if (sim.deserialize(JSON.parse(raw))) {
          self.render.setSim(sim);
          self.render.selected = null;
          self.el.seedInput.value = sim.seed;
          self.toast("World loaded.");
        }
      } catch (e) {
        self.toast("Couldn't load save.");
      }
    });
    $("btnLifecycle").addEventListener("click", function () {
      sim.lifecycle = !sim.lifecycle;
      this.classList.toggle("on", sim.lifecycle);
      this.textContent = "Lifecycle: " + (sim.lifecycle ? "on" : "off");
      self.toast(
        sim.lifecycle
          ? "Gentle aging on — old Boops return to the stars."
          : "Gentle aging off — Boops are immortal."
      );
    });
    $("btnFollow").addEventListener("click", function () {
      if (self.render.selected) {
        self.follow = self.follow ? null : self.render.selected;
        this.classList.toggle("on", !!self.follow);
      } else {
        self.toast("Select a Boop first, then follow.");
      }
    });

    var btnRewind = $("btnRewind");
    if (btnRewind) {
      btnRewind.addEventListener("click", function () {
        self._toggleRewind();
      });
    }
  };

  U._applyTool = function (cssX, cssY) {
    var w = this.render.screenToWorld(cssX, cssY);
    var tx = w.x | 0;
    var ty = w.y | 0;
    var sim = this.sim;
    if (this.tool === "inspect") {
      var b = this.render.pick(cssX, cssY);
      this.render.selected = b;
      if (!b) this.follow = null;
    } else if (this.tool === "spawn") {
      if (sim.world.walkable(tx, ty)) {
        var nb = sim.addBoop(w.x, w.y, null);
        if (nb) {
          for (var k = 0; k < 8; k++)
            sim.spawnParticle({ kind: "spark", x: w.x, y: w.y, vx: (sim.rnd() - 0.5) * 5, vy: (sim.rnd() - 0.5) * 5, life: 0.6, maxLife: 0.6, size: 2 });
        } else this.toast("Population is at capacity.");
      } else this.toast("Boops need land.");
    } else if (this.tool === "flower") {
      sim.world.plantFlowerAt(tx, ty);
      sim.world.plantFlowerAt(tx + 1, ty);
      sim.world.plantFlowerAt(tx, ty + 1);
    } else if (this.tool === "food") {
      for (var f = 0; f < 14; f++) {
        var a = sim.rnd() * Math.PI * 2;
        var r = sim.rnd() * 4;
        sim.world.plantFlowerAt((tx + Math.cos(a) * r) | 0, (ty + Math.sin(a) * r) | 0);
      }
    } else if (this.tool === "raise") {
      sim.world.raiseLower(w.x, w.y, 0.12, 3.5);
    } else if (this.tool === "lower") {
      sim.world.raiseLower(w.x, w.y, -0.12, 3.5);
    }
  };

  U._wireCanvas = function () {
    var self = this;
    var c = this.render.canvas;
    c.addEventListener("pointerdown", function (e) {
      self.dragging = true;
      self.moved = false;
      self.lastX = e.clientX;
      self.lastY = e.clientY;
      c.setPointerCapture(e.pointerId);
    });
    c.addEventListener("pointermove", function (e) {
      if (self.dragging) {
        var dx = e.clientX - self.lastX;
        var dy = e.clientY - self.lastY;
        if (Math.abs(dx) + Math.abs(dy) > 3) self.moved = true;
        if (self.moved) {
          self.render.panBy(dx, dy);
          self.follow = null;
        }
        self.lastX = e.clientX;
        self.lastY = e.clientY;
      } else {
        // hover highlight in inspect mode
        if (self.tool === "inspect") self.render.hover = self.render.pick(e.clientX, e.clientY);
      }
    });
    c.addEventListener("pointerup", function (e) {
      if (self.dragging && !self.moved) self._applyTool(e.clientX, e.clientY);
      self.dragging = false;
    });
    c.addEventListener(
      "wheel",
      function (e) {
        e.preventDefault();
        var factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
        self.render.zoomAt(e.clientX, e.clientY, factor);
      },
      { passive: false }
    );
  };

  U._wireKeys = function () {
    var self = this;
    var sim = this.sim;
    window.addEventListener("keydown", function (e) {
      if (e.target && e.target.tagName === "INPUT") return;
      switch (e.key) {
        case " ":
          e.preventDefault();
          sim.paused = !sim.paused;
          document.getElementById("btnPause").textContent = sim.paused ? "▶ Play" : "⏸ Pause";
          break;
        case "d":
        case "D":
          self.perfOn = !self.perfOn;
          self.el.perf.classList.toggle("show", self.perfOn);
          break;
        case "f":
        case "F":
          document.getElementById("btnFollow").click();
          break;
        case "r":
        case "R":
          self._toggleRewind();
          break;
        case "1": self._setTool("inspect"); break;
        case "2": self._setTool("spawn"); break;
        case "3": self._setTool("flower"); break;
        case "4": self._setTool("food"); break;
        case "5": self._setTool("raise"); break;
        case "6": self._setTool("lower"); break;
      }
    });
  };

  U._setTool = function (t) {
    this.tool = t;
    document.querySelectorAll("[data-tool]").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-tool") === t);
    });
  };

  U._ensureRewindUI = function () {
    var self = this;
    var toolbar = this.el.toolbar || document.getElementById("toolbar");
    if (toolbar && !document.getElementById("btnRewind")) {
      var simGroup = toolbar.querySelector('[aria-label="Simulation"]') || toolbar.children[2];
      if (simGroup) {
        var btn = document.createElement("button");
        btn.id = "btnRewind";
        btn.className = "ctl";
        btn.textContent = "⟲ Rewind";
        btn.title = "Rewind recent colony history (R)";
        simGroup.insertBefore(btn, document.getElementById("btnLifecycle"));
      }
    }

    var btnRewind = document.getElementById("btnRewind");
    if (btnRewind && !btnRewind._wired) {
      btnRewind._wired = true;
      btnRewind.addEventListener("click", function () {
        self._toggleRewind();
      });
    }

    if (!document.getElementById("rewindPanel")) {
      var panel = document.createElement("div");
      panel.id = "rewindPanel";
      panel.innerHTML =
        '<div class="rewind-head"><span>time-lapse scrubber</span><b id="rewindClock">0.0s</b></div>' +
        '<input id="rewindSlider" type="range" min="0" max="1" step="0.001" value="1" />' +
        '<div class="rewind-foot"><span class="gap">mimic wave redacted</span><span id="rewindCount">0 frames</span></div>';
      document.body.appendChild(panel);
    }

    this._rewindPanel = document.getElementById("rewindPanel");
    this._rewindSlider = document.getElementById("rewindSlider");
    this._rewindClock = document.getElementById("rewindClock");
    this._rewindCount = document.getElementById("rewindCount");

    if (this._rewindSlider && !this._rewindSlider._wired) {
      this._rewindSlider._wired = true;
      this._rewindSlider.addEventListener("input", function () {
        self._rewindDraft = self._scrubRewind(parseFloat(this.value));
      });
      this._rewindSlider.addEventListener("change", function () {
        self._commitRewind();
      });
      this._rewindSlider.addEventListener("pointerup", function () {
        self._commitRewind();
      });
    }
  };

  U._toggleRewind = function () {
    if (!this.sim || !this.sim.rewindFrames || this.sim.rewindFrames.length < 2) {
      this.toast("Need a little history first.");
      return;
    }
    if (this.sim.rewindActive) {
      this._commitRewind(true);
      return;
    }
    if (this.render.selected) this.render.selected = null;
    this.follow = null;
    this.sim.beginRewind();
    if (this._rewindPanel) this._rewindPanel.classList.add("show");
    if (this._rewindSlider) this._rewindSlider.value = "1";
    this._rewindDraft = this._scrubRewind(1);
    this.toast("Scrub the last few seconds.");
  };

  U._scrubRewind = function (frac) {
    if (!this.sim || !this.sim.rewindSeek) return null;
    var frame = this.sim.rewindSeek(frac);
    if (frame) {
      if (this._rewindClock) this._rewindClock.textContent = "-" + Math.max(0, this.sim.totalTime - frame.totalTime).toFixed(1) + "s";
      if (this._rewindCount) this._rewindCount.textContent = (this.sim.rewindVisibleCount ? this.sim.rewindVisibleCount() : 0) + " frames";
    }
    return frame;
  };

  U._commitRewind = function (forceClose) {
    if (!this.sim || !this.sim.rewindActive) return;
    var frame = this._rewindDraft || this.sim.rewindCurrent || null;
    if (frame && this.sim.commitRewind) this.sim.commitRewind(frame);
    this.sim.endRewind && this.sim.endRewind();
    if (this._rewindPanel) this._rewindPanel.classList.remove("show");
    this._rewindDraft = null;
    if (forceClose) this.toast("Timeline re-anchored.");
  };

  U.toast = function (msg) {
    var t = this.el.toast;
    if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    this._toastT = 3.2;
  };

  // Per-frame overlay refresh (called by main with timing info).
  U.frame = function (timing) {
    if (this.follow) this.render.focus(this.follow);
    if (WB.gaslight && WB.gaslight.update) WB.gaslight.update(this.sim);
    var s = this.sim.stats();
    var clock = this._clock(s.timeOfDay);
    var r = s.resources || {};
    this.el.hud.innerHTML =
      '<b>' + s.era + "</b> · Day " + s.day + " · " + clock +
      ' &nbsp; <span class="dim">pop</span> ' + s.pop + "/" + s.maxPop +
      ' &nbsp; <span class="dim">humans</span> ' + s.humans +
      ' &nbsp; <span class="dim">nests</span> ' + s.nests +
      (s.god ? ' &nbsp; <span class="god">✦ ' + s.god + "</span>" : "") +
      ' &nbsp; 🪵 ' + (r.wood || 0) + ' &nbsp; 🪨 ' + (r.stone || 0) +
      ' &nbsp; ⛏ ' + (r.iron || 0) + ' &nbsp; 🥇 ' + (r.gold || 0) +
      ' &nbsp; 💎 ' + ((r.diamond || 0) + (r.crystal || 0)) + ' &nbsp; 🧈 ' + (r.butter || 0) +
      ' &nbsp; 🐄 ' + (s.cows || 0) +
      (s.events.length ? ' &nbsp; <span class="ev">' + s.events.join(", ") + "</span>" : "");

    if (this.perfOn) {
      this.el.perf.innerHTML =
        "FPS " + timing.fps.toFixed(0) +
        "<br>frame " + timing.frameMs.toFixed(1) + " ms" +
        "<br>sim " + this.sim.simMs.toFixed(2) + " ms" +
        "<br>draw " + timing.drawMs.toFixed(2) + " ms" +
        "<br>boops " + s.pop +
        "<br>particles " + s.particles +
        "<br>quality " + (this.render.quality ? "high" : "lite") +
        "<br>zoom " + this.render.cam.zoom.toFixed(1);
    }

    var sel = this.render.selected;
    if (sel && !sel.dead) {
      this.el.inspect.classList.add("show");
      // selection changed → reset the chat transcript + auto-greet
      if (sel.id !== this._lastSelId) {
        this._lastSelId = sel.id;
        this.el.chatLog.innerHTML = "";
        this._chatPush(sel.name, WB.dialogue.greet(sel));
      }
      var form = WB.boops.EVO_NAMES[sel.evo] || "Boop";
      this.el.insName.textContent = sel.name;
      this.el.insForm.textContent = (sel.god ? "✦ god-touched · " : "") + form;
      this.el.insMood.textContent = sel.mood;
      this.el.insState.textContent = this._stateLabel(sel.state) + this._hiddenStateSuffix(sel.hiddenState);
      this.el.insPers.textContent = sel.persona;
      var eb = Math.max(0, Math.min(100, sel.energy)) | 0;
      this.el.insEnergy.style.width = eb + "%";
      // Show top memory in meta line if available; otherwise energy/age
      var topMem = WB.boops && WB.boops.topMemory ? WB.boops.topMemory(sel) : null;
      if (sel.hiddenState === "DENIED") {
        this.el.insMeta.textContent = "record missing · user error";
      } else if (topMem) {
        this.el.insMeta.textContent = "recalls · " + topMem.text;
      } else {
        this.el.insMeta.textContent = "energy " + eb + " · age " + (sel.age | 0) + "s";
      }
      // Show returned marker in form line
      if (sel.returned) {
        this.el.insForm.textContent = "✦ returned · " + (WB.boops.EVO_NAMES[sel.evo] || "Boop");
      }
    } else {
      this.el.inspect.classList.remove("show");
      this._lastSelId = null;
    }

    if (this._toastT > 0) {
      this._toastT -= timing.dt;
      if (this._toastT <= 0) this.el.toast.classList.remove("show");
    }

    if (this._rewindPanel && this._rewindPanel.classList.contains("show")) {
      var visible = this.sim.rewindVisibleCount ? this.sim.rewindVisibleCount() : (this.sim.rewindFrames ? this.sim.rewindFrames.length : 0);
      if (this._rewindCount) this._rewindCount.textContent = visible + " frames";
    }
  };

  U._stateLabel = function (st) {
    return st === "seekFood" ? "looking for food"
      : st === "rest"    ? "resting"
      : st === "social"  ? "socializing"
      : st === "play"    ? "playing"
      : st === "explore" ? "exploring"
      : "wandering";
  };

  U._hiddenStateSuffix = function (st) {
    if (!st || st === "NORMAL" || !WB.boops || !WB.boops.hiddenStateLabel) return "";
    return " · " + WB.boops.hiddenStateLabel(st);
  };

  U._clock = function (tod) {
    var hrs = (tod * 24 + 6) % 24; // offset so 0 ≈ early morning
    var h = Math.floor(hrs);
    var m = Math.floor((hrs - h) * 60);
    var ap = h < 12 ? "am" : "pm";
    var hh = h % 12 || 12;
    return hh + ":" + (m < 10 ? "0" : "") + m + ap;
  };

  U.dismissWelcome = function () {
    if (this.el.welcome) this.el.welcome.classList.add("hide");
  };

  WB.ui = U;
})((window.WB = window.WB || {}));
