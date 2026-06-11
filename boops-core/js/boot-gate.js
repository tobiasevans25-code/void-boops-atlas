/* WorldBox Boops — shared preboot gate.
   A tiny DOM terminal sequence that blocks the world until the player finishes
   the analog boot / CREATION_DIR vs NULL_VOID beat. The gate is intentionally
   DOM-only so it stays cheap and works for both 2D and 3D launch paths. */
(function (WB) {
  "use strict";

  if (WB.bootGate) return;

  var PROMISE = null;
  var RESOLVE = null;
  var READY = false;
  var ENGAGED = false;
  var CURRENT_ON_START = null;
  var TIMERS = [];

  var LINES = [
    { tag: "sys", text: "BOOT SECTOR // ANALOG BIOS" },
    { tag: "sys", text: "POST // video, memory, shell" },
    { tag: "dir", text: "[CREATION_DIR] > keep the shell intact" },
    { tag: "null", text: "[NULL_VOID] > the shell was borrowed" },
    { tag: "sys", text: "CLOCK DRIFT // 0.03%" },
    { tag: "dir", text: "[CREATION_DIR] > the world still answers" },
    { tag: "null", text: "[NULL_VOID] > the world was never sealed" },
    { tag: "sys", text: "SURGE // standby" },
  ];

  function clearTimers() {
    for (var i = 0; i < TIMERS.length; i++) clearTimeout(TIMERS[i]);
    TIMERS.length = 0;
  }

  function makeOverlay() {
    var overlay = document.getElementById("void-start");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "void-start";
      document.body.appendChild(overlay);
    }

    overlay.tabIndex = 0;
    overlay.setAttribute("role", "button");
    overlay.setAttribute("aria-label", "Begin the Boops boot sequence");
    overlay.className = "boot-gate";
    overlay.innerHTML = [
      '<div class="boot-terminal">',
      '  <div class="boot-header">',
      '    <div class="boot-title">ANALOG BOOT</div>',
      '    <div class="boot-sub">[CREATION_DIR] vs [NULL_VOID]</div>',
      "  </div>",
      '  <div class="boot-readouts" aria-hidden="true">',
      '    <span><i>BUS</i><b>0x01</b></span>',
      '    <span><i>CLK</i><b>14.3MHz</b></span>',
      '    <span><i>NOISE</i><b>low</b></span>',
      "  </div>",
      '  <div class="boot-screen">',
      '    <div class="boot-log" id="boot-log" aria-live="polite"></div>',
      '    <div class="boot-caret" id="boot-caret" aria-hidden="true">▌</div>',
      "  </div>",
      '  <div class="boot-progress"><span id="boot-progress-bar"></span></div>',
      '  <button id="void-start-button" type="button">Begin Signal</button>',
      '  <div id="void-start-status">Booting shell...</div>',
      "</div>",
    ].join("");

    return overlay;
  }

  function appendLine(logEl, entry) {
    if (!logEl) return;
    var row = document.createElement("div");
    row.className = "boot-line boot-line-" + entry.tag;
    row.textContent = entry.text;
    logEl.appendChild(row);
    logEl.scrollTop = logEl.scrollHeight;
  }

  function finishPrompt(overlay) {
    var statusEl = document.getElementById("void-start-status");
    var btn = document.getElementById("void-start-button");
    var caret = document.getElementById("boot-caret");
    if (statusEl) statusEl.textContent = "Press Enter or click to wake the shell.";
    if (btn) btn.disabled = false;
    if (caret) caret.style.opacity = "0";
    overlay.dataset.bootState = "ready";
    READY = true;
  }

  function engage(overlay) {
    if (ENGAGED) return;
    if (!READY) return;
    ENGAGED = true;
    clearTimers();

    var statusEl = document.getElementById("void-start-status");
    var btn = document.getElementById("void-start-button");
    if (statusEl) statusEl.textContent = "SURGE // exposing the terrarium";
    if (btn) btn.disabled = true;

    overlay.dataset.bootState = "surge";
    overlay.classList.add("boot-surge");
    document.body.classList.add("boot-surge-active");

    if (typeof CURRENT_ON_START === "function") {
      try {
        CURRENT_ON_START();
      } catch (err) {
        console.warn("[boot] onStart callback failed:", err);
      }
    }

    requestAnimationFrame(function () {
      if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
      setTimeout(function () {
        document.body.classList.remove("boot-surge-active");
      }, 120);
      if (RESOLVE) RESOLVE({ started: true });
      RESOLVE = null;
    });
  }

  function beginSequence(overlay) {
    var logEl = document.getElementById("boot-log");
    var btn = document.getElementById("void-start-button");
    var statusEl = document.getElementById("void-start-status");
    var progressBar = document.getElementById("boot-progress-bar");
    if (btn) btn.disabled = true;
    if (statusEl) statusEl.textContent = "Linking the analog bus...";
    overlay.dataset.bootState = "booting";

    clearTimers();
    if (logEl) logEl.innerHTML = "";

    var step = 0;
    function tick() {
      if (step >= LINES.length) {
        finishPrompt(overlay);
        return;
      }
      appendLine(logEl, LINES[step]);
      if (progressBar) {
        progressBar.style.width = Math.round(((step + 1) / LINES.length) * 100) + "%";
      }
      if (statusEl) statusEl.textContent = LINES[step].text;
      step++;
      TIMERS.push(setTimeout(tick, step < 3 ? 180 : 220));
    }
    tick();

    overlay.addEventListener("click", function onClick() {
      engage(overlay);
    }, { once: true });
    overlay.addEventListener("keydown", function onKey(e) {
      if (e.code === "Enter" || e.code === "Space") {
        e.preventDefault();
        engage(overlay);
      }
    }, { once: true });
  }

  function wait(opts) {
    opts = opts || {};
    if (PROMISE) return PROMISE;

    var overlay = makeOverlay();
    CURRENT_ON_START = typeof opts.onStart === "function" ? opts.onStart : null;

    PROMISE = new Promise(function (resolve) {
      RESOLVE = resolve;
    });

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", function () {
        beginSequence(overlay);
      }, { once: true });
    } else {
      beginSequence(overlay);
    }

    return PROMISE;
  }

  WB.bootGate = {
    wait: wait,
    isReady: function () { return READY; },
  };
})((window.WB = window.WB || {}));
