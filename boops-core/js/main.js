/* WorldBox Boops — bootstrap + main loop.
   Fixed-timestep simulation (30 Hz) decoupled from rAF rendering, with
   interpolation alpha for smooth motion. Auto-starts so the world is alive
   the instant the page opens (1-click ease). */
(function (WB) {
  "use strict";

  var WORLD_W = 132;
  var WORLD_H = 84;
  var FIXED = 1 / 30;
  var MAX_STEPS = 5;

  function boot() {
    var canvas = document.getElementById("stage");
    var world = new WB.World(WORLD_W, WORLD_H);
    var sim = new WB.Sim();
    sim.setWorld(world);

    var seed = WB.rng.randomSeedString();
    sim.init(seed);
    if (WB.Director) {
      WB.director = new WB.Director(sim);
      WB.director.resetForWorld(seed);
    }

    WB.render.init(canvas);
    WB.render.setSim(sim);
    WB.render.publishViewport();

    WB.sim = sim; // expose for external access (3D engine, debug)
    WB.ui.init(sim, WB.render);
    var seedInput = document.getElementById("seedInput");
    if (seedInput) seedInput.value = seed;

    window.addEventListener("resize", function () {
      WB.render.resize();
    });

    // fade the welcome hint shortly after load
    setTimeout(function () {
      WB.ui.dismissWelcome();
    }, 4200);

    var last = performance.now();
    var acc = 0;
    var fps = 60;

    function frame(now) {
      var frameMs = now - last;
      last = now;
      if (frameMs > 250) frameMs = 250; // tab was backgrounded
      acc += frameMs / 1000;

      var steps = 0;
      while (acc >= FIXED && steps < MAX_STEPS) {
        sim.step(FIXED);
        acc -= FIXED;
        steps++;
      }
      if (steps === MAX_STEPS) acc = 0; // avoid spiral of death

      var alpha = acc / FIXED;
      var d0 = performance.now();
      WB.render.draw(alpha);
      WB.render.publishViewport();
      var drawMs = performance.now() - d0;

      // smoothed fps
      var inst = 1000 / Math.max(1, frameMs);
      fps += (inst - fps) * 0.1;
      sim.fps = fps;

      WB.ui.frame({ fps: fps, frameMs: frameMs, drawMs: drawMs, dt: frameMs / 1000 });

      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  function waitForBoot() {
    if (WB.bootGate && WB.bootGate.wait) {
      return WB.bootGate.wait();
    }
    return Promise.resolve();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      waitForBoot().then(boot);
    });
  } else {
    waitForBoot().then(boot);
  }
})((window.WB = window.WB || {}));
