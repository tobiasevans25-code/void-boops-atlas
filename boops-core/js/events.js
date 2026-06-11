/* WorldBox Boops — cosmic world events. Gentle, readable, never cruel.
   Each event mutates shared `weather` state (read by the renderer for sky
   overlays) and/or spawns particles + touches the world. The manager
   auto-schedules events and also exposes trigger(name) for the god toolbar. */
(function (WB) {
  "use strict";

  var EVENTS = {
    rain: {
      label: "Rain",
      duration: 15,
      start: function (ctx) {
        ctx.toast("Rain drifts in — the flowers will drink.");
      },
      tick: function (ctx, dt, t, dur) {
        var ramp = Math.min(1, Math.min(t, dur - t) / 3);
        ctx.weather.rain = ramp;
        // extra flower growth while raining
        ctx.world.growFlowers(ctx.rnd, Math.ceil(6 * ramp));
        if (ctx.rnd() < 0.9) {
          ctx.spawnParticle({
            kind: "rain",
            x: ctx.cam.x + (ctx.rnd() - 0.5) * ctx.cam.viewW,
            y: ctx.cam.y - ctx.cam.viewH * 0.55,
            vx: -2,
            vy: 34,
            life: 1.1,
            maxLife: 1.1,
            size: 1,
          });
        }
      },
      end: function (ctx) {
        ctx.weather.rain = 0;
      },
    },

    meteorShower: {
      label: "Meteor Shower",
      duration: 9,
      start: function (ctx) {
        ctx.toast("A meteor shower lights the dark.");
        this._t = 0;
      },
      tick: function (ctx, dt) {
        this._t = (this._t || 0) + dt;
        if (this._t > 0.7) {
          this._t = 0;
          var tx = ctx.rnd() * ctx.world.w;
          var ty = ctx.rnd() * ctx.world.h;
          ctx.spawnParticle({
            kind: "meteor",
            x: tx - 8,
            y: ty - 10,
            vx: 9,
            vy: 12,
            life: 1.0,
            maxLife: 1.0,
            size: 3,
            tx: tx,
            ty: ty,
            onLand: function () {
              ctx.world.impact(tx | 0, ty | 0, 0.18);
              ctx.flash(0.5);
              ctx.shockwave(tx, ty);
              // nudge nearby Boops away (startled, unharmed)
              for (var i = 0; i < ctx.boops.length; i++) {
                var b = ctx.boops[i];
                var dx = b.x - tx;
                var dy = b.y - ty;
                var d = Math.hypot(dx, dy);
                if (d < 6) {
                  b.vx += (dx / (d || 1)) * 4;
                  b.vy += (dy / (d || 1)) * 4;
                }
              }
              // and send them running for a moment
              if (ctx.startle) ctx.startle(tx, ty, 9);
            },
          });
        }
      },
      end: function () {},
    },

    aurora: {
      label: "Aurora",
      duration: 17,
      start: function (ctx) {
        ctx.toast("An aurora settles the whole world.");
      },
      tick: function (ctx, dt, t, dur) {
        var ramp = Math.min(1, Math.min(t, dur - t) / 4);
        ctx.weather.aurora = ramp;
        // calm + small energy lift for everyone
        for (var i = 0; i < ctx.boops.length; i++) {
          ctx.boops[i].energy = Math.min(100, ctx.boops[i].energy + 1.2 * dt);
          ctx.boops[i].socialGlow = Math.max(ctx.boops[i].socialGlow, 0.4 * ramp);
        }
      },
      end: function (ctx) {
        ctx.weather.aurora = 0;
      },
    },

    starfall: {
      label: "Starfall",
      duration: 2.5,
      start: function (ctx) {
        ctx.toast("Starfall — new Boops arrive.");
        var n = 1 + ((ctx.rnd() * 3) | 0);
        for (var k = 0; k < n; k++) {
          var land = ctx.world.randomLand(ctx.rnd);
          if (!land) continue;
          for (var p = 0; p < 12; p++) {
            ctx.spawnParticle({
              kind: "spark",
              x: land.x + 0.5,
              y: land.y + 0.5,
              vx: (ctx.rnd() - 0.5) * 6,
              vy: (ctx.rnd() - 0.5) * 6,
              life: 0.8,
              maxLife: 0.8,
              size: 2,
            });
          }
          if (ctx.population() < ctx.maxPop) ctx.addBoop(land.x + 0.5, land.y + 0.5, null);
        }
      },
      tick: function () {},
      end: function () {},
    },

    stillNight: {
      label: "Still Night",
      duration: 12,
      start: function (ctx) {
        ctx.toast("A still night. Everything slows down.");
      },
      tick: function (ctx, dt, t, dur) {
        ctx.weather.calm = Math.min(1, Math.min(t, dur - t) / 3);
      },
      end: function (ctx) {
        ctx.weather.calm = 0;
      },
    },
  };

  // Alien abduction: a rare atmospheric event driven from sim._startAbduction().
  // The sim sets ctx.weather.ufo* fields; this event just manages the UFO phase
  // state machine and toasts. Duration is just the visible-UFO window (~9s);
  // the "waiting to return" phase is handled entirely in sim._abductionTick().
  EVENTS.alienAbduction = {
    label: "Alien Abduction",
    duration: 9,
    start: function (ctx) {
      ctx.toast("Something descends from the sky…");
      this._phase = "descend";
      this._pt = 0;
      // Target position comes from ctx.weather.ufoTargetX/Y (set by sim)
      this._tx = ctx.weather.ufoTargetX || ctx.cam.x;
      this._ty = ctx.weather.ufoTargetY || ctx.cam.y;
      // UFO starts off-screen above the target
      ctx.weather.ufoX = this._tx;
      ctx.weather.ufoY = this._ty - 25;
      ctx.weather.ufo = 0;
      ctx.weather.beam = 0;
    },
    tick: function (ctx, dt, t) {
      this._pt += dt;
      var tx = this._tx;
      var ty = this._ty - 4; // hover slightly above ground level
      if (t < 2.5) {
        // descend: approach target from above
        this._phase = "descend";
        var prog = t / 2.5;
        ctx.weather.ufoX = tx;
        ctx.weather.ufoY = (this._ty - 25) + (ty - (this._ty - 25)) * prog;
        ctx.weather.ufo = prog;
        ctx.weather.beam = 0;
      } else if (t < 4.5) {
        // hover over target
        this._phase = "hover";
        ctx.weather.ufoX = tx;
        ctx.weather.ufoY = ty;
        ctx.weather.ufo = 1;
        ctx.weather.beam = 0;
      } else if (t < 7) {
        // beam on — abduction happens (sim handles Boop removal)
        this._phase = "beam";
        ctx.weather.ufoX = tx;
        ctx.weather.ufoY = ty;
        ctx.weather.ufo = 1;
        ctx.weather.beam = Math.min(1, (t - 4.5) / 0.6);
        ctx.weather.beamTargetX = this._tx;
        ctx.weather.beamTargetY = this._ty;
      } else {
        // ascend and leave
        this._phase = "ascend";
        var aProgress = (t - 7) / 2;
        ctx.weather.ufoX = tx;
        ctx.weather.ufoY = ty - aProgress * 28;
        ctx.weather.ufo = 1 - aProgress;
        ctx.weather.beam = Math.max(0, ctx.weather.beam - dt * 2);
      }
    },
    end: function (ctx) {
      ctx.weather.ufo = 0;
      ctx.weather.beam = 0;
      ctx.weather.ufoX = 0;
      ctx.weather.ufoY = 0;
    },
  };

  var ORDER = ["rain", "meteorShower", "aurora", "starfall", "stillNight"];

  function Manager() {
    this.active = []; // {key, def, t}
    this.cooldown = 18; // seconds until first auto event
  }

  Manager.prototype.trigger = function (key, ctx) {
    var def = EVENTS[key];
    if (!def) return;
    var inst = { key: key, def: def, t: 0 };
    // give meteorShower its own private timer field via closure-safe copy
    var copy = Object.create(def);
    inst.def = copy;
    this.active.push(inst);
    copy.start(ctx);
  };

  Manager.prototype.update = function (dt, ctx) {
    // reset transient weather; events re-assert each tick
    ctx.weather.rain = 0;
    ctx.weather.aurora = 0;
    ctx.weather.calm = 0;
    ctx.weather.ufo = 0;
    ctx.weather.beam = 0;
    for (var i = this.active.length - 1; i >= 0; i--) {
      var e = this.active[i];
      e.t += dt;
      e.def.tick(ctx, dt, e.t, e.def.duration);
      if (e.t >= e.def.duration) {
        e.def.end(ctx);
        this.active.splice(i, 1);
      }
    }
    // auto-schedule
    this.cooldown -= dt;
    if (this.cooldown <= 0 && this.active.length === 0) {
      this.cooldown = 28 + ctx.rnd() * 26;
      var key = ORDER[(ctx.rnd() * ORDER.length) | 0];
      this.trigger(key, ctx);
    }
  };

  Manager.prototype.activeLabels = function () {
    return this.active.map(function (e) {
      return e.def.label;
    });
  };

  WB.Events = { Manager: Manager, EVENTS: EVENTS, ORDER: ORDER };
})((window.WB = window.WB || {}));
