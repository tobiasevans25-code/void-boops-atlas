/**
 * UI3D — bridges the existing HTML inspector/toolbar to the 3D simulation.
 *
 * Input:
 *   Pointer drag → OrbitControls handles rotate/pan (already wired by engine).
 *   Click (no significant drag) → raycast Boops via octree, then terrain.
 *   Scroll → OrbitControls zoom.
 *   Keyboard → Space pause/play, D debug, F follow, 1-6 tools.
 *
 * Inspector panel: same HTML elements as 2D (insName, insMood, insState,
 *   insPers, insEnergy, insMeta, chatLog, chatInput). Identical DOM bindings.
 *
 * Toolbar: same tool buttons. God tools (spawn, flower, food, raise, lower)
 *   do a terrain raycast to find the click tile, then delegate to sim/world.
 *
 * Boop picking: uses Octree.pickRay() with a 1.2-unit pick radius.
 *   raycaster is provided by engine.js.
 */

import * as THREE from 'three';
import { TILE, HEIGHT_SCALE } from './terrain3d.js';

const CHAT_MAX = 40; // matching 2D limit

export class UI3D {
  constructor(sim, renderer, camera, octree, terrain, raycaster) {
    this.sim       = sim;
    this.renderer  = renderer;
    this.camera    = camera;
    this.octree    = octree;
    this.terrain   = terrain;
    this.raycaster = raycaster;

    this.selected = null;
    this._tool    = 'inspect';
    this._dragging = false;
    this._pointerDownPos = { x: 0, y: 0 };
    this._follow  = false;
    this._chatLog = [];
    this._rewindDraft = null;
    this._directorChoiceVersion = -1;
    this._directorPhaseVersion = -1;
    this._directorShotVersion = -1;

    this._bindDOM();
    this._bindKeys();
    this._ensureRewindUI();
    this._ensureDirectorUI();
  }

  _bindDOM() {
    // Tool buttons
    document.querySelectorAll('.tool').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tool').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this._tool = btn.dataset.tool;
      });
    });

    // Event buttons
    document.querySelectorAll('.ev-btn').forEach(btn => {
      btn.addEventListener('click', () => this.sim.triggerEvent(btn.dataset.event));
    });
    const abductBtn = document.getElementById('btnAbduct');
    if (abductBtn) abductBtn.addEventListener('click', () => this.sim._startAbduction && this.sim._startAbduction());

    // Sim controls
    const btnPause = document.getElementById('btnPause');
    if (btnPause) btnPause.addEventListener('click', () => {
      this.sim.paused = !this.sim.paused;
      btnPause.textContent = this.sim.paused ? '▶ Play' : '⏸ Pause';
    });

    const btnSpeed = document.getElementById('btnSpeed');
    if (btnSpeed) btnSpeed.addEventListener('click', () => {
      const speeds = [1, 2, 3];
      this.sim.speed = speeds[(speeds.indexOf(this.sim.speed) + 1) % speeds.length];
      btnSpeed.textContent = '⏩ ' + this.sim.speed + '×';
    });

    const btnFollow = document.getElementById('btnFollow');
    if (btnFollow) btnFollow.addEventListener('click', () => {
      this._follow = !this._follow;
      btnFollow.classList.toggle('active', this._follow);
    });

    let btnRewind = document.getElementById('btnRewind');
    if (btnFollow && !btnRewind) {
      btnRewind = document.createElement('button');
      btnRewind.id = 'btnRewind';
      btnRewind.className = 'ctl';
      btnRewind.textContent = '⟲ Rewind';
      btnRewind.title = 'Rewind recent colony history (R)';
      btnFollow.parentElement.insertBefore(btnRewind, document.getElementById('btnLifecycle'));
    }
    if (btnRewind) btnRewind.addEventListener('click', () => this._toggleRewind());

    const btnLifecycle = document.getElementById('btnLifecycle');
    if (btnLifecycle) btnLifecycle.addEventListener('click', () => {
      this.sim.lifecycle = !this.sim.lifecycle;
      btnLifecycle.textContent = 'Lifecycle: ' + (this.sim.lifecycle ? 'on' : 'off');
    });

    const btnNew = document.getElementById('btnNew');
    if (btnNew) btnNew.addEventListener('click', () => this._newWorld());

    const btnSave = document.getElementById('btnSave');
    if (btnSave) btnSave.addEventListener('click', () => {
      localStorage.setItem('wb:boops:save:v1', JSON.stringify(this.sim.serialize()));
      this._toast('World saved.');
    });

    const btnLoad = document.getElementById('btnLoad');
    if (btnLoad) btnLoad.addEventListener('click', () => {
      const raw = localStorage.getItem('wb:boops:save:v1');
      if (raw) { try { this.sim.deserialize(JSON.parse(raw)); this._toast('World loaded.'); } catch (e) { this._toast('Load failed.'); } }
    });

    // Inspector tabs
    document.getElementById('tabAbout').addEventListener('click', () => this._switchTab('about'));
    document.getElementById('tabTalk').addEventListener('click', () => {
      this._switchTab('talk');
      if (this.selected && WB.dialogue) {
        const msg = WB.dialogue.greet(this.selected);
        this._addChat('them', msg);
        this.sim.spawnBubble(this.selected, msg.slice(0, 32), 2.8);
      }
    });

    // Chat form
    const chatForm = document.getElementById('chatForm');
    if (chatForm) chatForm.addEventListener('submit', e => {
      e.preventDefault();
      const inp = document.getElementById('chatInput');
      const txt = (inp.value || '').trim();
      if (!txt || !this.selected) return;
      this._addChat('you', txt);
      inp.value = '';
      if (WB.dialogue) {
        const reply = WB.dialogue.reply(this.selected, txt);
        setTimeout(() => this._addChat('them', reply), 400);
        this.sim.spawnBubble(this.selected, reply.slice(0, 32), 3.0);
      }
    });

    // Canvas pointer events
    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', e => {
      this._dragging = false;
      this._pointerDownPos = { x: e.clientX, y: e.clientY };
    });
    canvas.addEventListener('pointermove', e => {
      const dx = e.clientX - this._pointerDownPos.x;
      const dy = e.clientY - this._pointerDownPos.y;
      if (Math.hypot(dx, dy) > 5) this._dragging = true;
    });
    canvas.addEventListener('pointerup', e => {
      if (!this._dragging) this._onClick(e);
    });
  }

  _bindKeys() {
    document.addEventListener('keydown', e => {
      if (e.target.tagName === 'INPUT') return;
      switch (e.code) {
        case 'Space':  e.preventDefault(); this.sim.paused = !this.sim.paused; break;
        case 'KeyF':   this._follow = !this._follow; break;
        case 'KeyD':   document.getElementById('perf').classList.toggle('visible'); break;
        case 'KeyR':   this._toggleRewind(); break;
        case 'Digit1': this._setTool('inspect'); break;
        case 'Digit2': this._setTool('spawn');   break;
        case 'Digit3': this._setTool('flower');  break;
        case 'Digit4': this._setTool('food');    break;
        case 'Digit5': this._setTool('raise');   break;
        case 'Digit6': this._setTool('lower');   break;
      }
    });
  }

  _setTool(name) {
    this._tool = name;
    document.querySelectorAll('.tool').forEach(b => b.classList.toggle('active', b.dataset.tool === name));
  }

  _ensureRewindUI() {
    if (!document.getElementById('rewindPanel')) {
      const panel = document.createElement('div');
      panel.id = 'rewindPanel';
      panel.innerHTML =
        '<div class="rewind-head"><span>time-lapse scrubber</span><b id="rewindClock">0.0s</b></div>' +
        '<input id="rewindSlider" type="range" min="0" max="1" step="0.001" value="1" />' +
        '<div class="rewind-foot"><span class="gap">mimic wave redacted</span><span id="rewindCount">0 frames</span></div>';
      document.body.appendChild(panel);
    }
    this._rewindPanel = document.getElementById('rewindPanel');
    this._rewindSlider = document.getElementById('rewindSlider');
    this._rewindClock = document.getElementById('rewindClock');
    this._rewindCount = document.getElementById('rewindCount');
    if (this._rewindSlider && !this._rewindSlider._wired) {
      this._rewindSlider._wired = true;
      this._rewindSlider.addEventListener('input', () => {
        this._rewindDraft = this._scrubRewind(parseFloat(this._rewindSlider.value));
      });
      this._rewindSlider.addEventListener('change', () => this._commitRewind());
      this._rewindSlider.addEventListener('pointerup', () => this._commitRewind());
    }
  }

  _toggleRewind() {
    if (!this.sim || !this.sim.rewindFrames || this.sim.rewindFrames.length < 2) {
      this._toast('Need a little history first.');
      return;
    }
    if (this.sim.rewindActive) {
      this._commitRewind(true);
      return;
    }
    this.selected = null;
    this._follow = false;
    this.sim.beginRewind && this.sim.beginRewind();
    if (this._rewindPanel) this._rewindPanel.classList.add('show');
    if (this._rewindSlider) this._rewindSlider.value = '1';
    this._rewindDraft = this._scrubRewind(1);
    this._toast('Scrub the last few seconds.');
  }

  _scrubRewind(frac) {
    if (!this.sim || !this.sim.rewindSeek) return null;
    const frame = this.sim.rewindSeek(frac);
    if (frame) {
      if (this._rewindClock) this._rewindClock.textContent = '-' + Math.max(0, this.sim.totalTime - frame.totalTime).toFixed(1) + 's';
      if (this._rewindCount) this._rewindCount.textContent = (this.sim.rewindVisibleCount ? this.sim.rewindVisibleCount() : 0) + ' frames';
    }
    return frame;
  }

  _commitRewind(forceClose = false) {
    if (!this.sim || !this.sim.rewindActive) return;
    const frame = this._rewindDraft || this.sim.rewindCurrent || null;
    if (frame && this.sim.commitRewind) this.sim.commitRewind(frame);
    this.sim.endRewind && this.sim.endRewind();
    if (this._rewindPanel) this._rewindPanel.classList.remove('show');
    this._rewindDraft = null;
    if (forceClose) this._toast('Timeline re-anchored.');
  }

  _onClick(e) {
    const canvas = this.renderer.domElement;
    const rect   = canvas.getBoundingClientRect();
    const ndcX   = ((e.clientX - rect.left) / rect.width)  * 2 - 1;
    const ndcY   = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera({ x: ndcX, y: ndcY }, this.camera);
    const { origin, direction } = this.raycaster.ray;

    if (this._tool === 'inspect') {
      // Boop pick via octree
      const picked = this.octree.pickRay(
        origin.x, origin.y, origin.z,
        direction.x, direction.y, direction.z,
        2.2 // forgiving pick radius in world units
      ) || this._pickBoopScreen(e.clientX, e.clientY, rect)
        || this._pickBoopNearTerrain();
      if (picked) {
        this.selected = picked;
        this._updateInspector();
        document.getElementById('inspect').classList.add('open');
        this._follow = false;
      } else {
        this.selected = null;
        document.getElementById('inspect').classList.remove('open');
      }
      return;
    }

    // Terrain raycast for god tools
    const hits = this.raycaster.intersectObject(this._terrainMesh, false);
    if (!hits.length) return;
    const pt = hits[0].point;
    const W  = this.terrain.W, H = this.terrain.H;
    const tx = ((pt.x / TILE) + W / 2) | 0;
    const ty = ((pt.z / TILE) + H / 2) | 0;

    const world = this.sim.world;
    switch (this._tool) {
      case 'spawn':  { const b = this.sim.addBoop(tx + 0.5, ty + 0.5, null); if (b) this._toast(b.name + ' arrived!'); break; }
      case 'flower': world.plantFlowerAt(tx, ty); break;
      case 'food':   for (let k = 0; k < 5; k++) world.plantFlowerAt(tx + ((Math.random()*4-2)|0), ty + ((Math.random()*4-2)|0)); break;
      case 'raise':  world.raiseLower(tx, ty, 0.18, 3); break;
      case 'lower':  world.raiseLower(tx, ty, -0.18, 3); break;
    }
  }

  setTerrainMesh(mesh) { this._terrainMesh = mesh; }

  _pickBoopScreen(clientX, clientY, rect) {
    const W = this.terrain.W, H = this.terrain.H;
    const threshold = window.innerWidth <= 720 ? 34 : 24;
    const v = new THREE.Vector3();
    let best = null;
    let bestD = threshold;

    for (const b of this.sim.boops) {
      if (!b || b.dead || b.abducted) continue;
      const elev = this.terrain.elevAt(b.x, b.y);
      v.set(
        (b.x - W / 2) * TILE,
        elev * HEIGHT_SCALE + 0.75,
        (b.y - H / 2) * TILE
      );
      v.project(this.camera);
      if (v.z < -1 || v.z > 1) continue;
      const sx = rect.left + (v.x + 1) * 0.5 * rect.width;
      const sy = rect.top + (-v.y + 1) * 0.5 * rect.height;
      const d = Math.hypot(sx - clientX, sy - clientY);
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }

    return best;
  }

  _pickBoopNearTerrain() {
    if (!this._terrainMesh) return null;
    const hits = this.raycaster.intersectObject(this._terrainMesh, false);
    if (!hits.length) return null;

    const pt = hits[0].point;
    const W = this.terrain.W, H = this.terrain.H;
    const tx = (pt.x / TILE) + W / 2;
    const ty = (pt.z / TILE) + H / 2;
    const maxD = window.innerWidth <= 720 ? 18 : 14;
    let best = null;
    let bestD = maxD;

    for (const b of this.sim.boops) {
      if (!b || b.dead || b.abducted) continue;
      const d = Math.hypot(b.x - tx, b.y - ty);
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }

    return best;
  }

  _newWorld() {
    const seedEl = document.getElementById('seedInput');
    const seed   = (seedEl && seedEl.value.trim()) || WB.rng.randomSeedString();
    if (seedEl) seedEl.value = seed;
    this.sim.init(seed);
    if (WB.director && WB.director.resetForWorld) WB.director.resetForWorld(seed);
    this.selected = null;
    document.getElementById('inspect').classList.remove('open');
    this._toast('New world: ' + seed);
  }

  _switchTab(tab) {
    document.getElementById('insAbout').hidden = (tab !== 'about');
    document.getElementById('insTalk').hidden  = (tab !== 'talk');
    document.getElementById('tabAbout').classList.toggle('active', tab === 'about');
    document.getElementById('tabTalk').classList.toggle('active', tab === 'talk');
  }

  _addChat(who, msg) {
    this._chatLog.push({ who, msg });
    if (this._chatLog.length > CHAT_MAX) this._chatLog.shift();
    const log = document.getElementById('chatLog');
    if (!log) return;
    const line = document.createElement('div');
    line.className = 'chat-line ' + (who === 'you' ? 'chat-you' : 'chat-boop');
    const whoEl = document.createElement('span');
    whoEl.className = 'chat-who';
    whoEl.textContent = who === 'you' ? 'you' : (this.selected ? this.selected.name : 'boop');
    const txtEl = document.createElement('span');
    txtEl.className = 'chat-txt';
    txtEl.textContent = msg;
    line.append(whoEl, txtEl);
    log.appendChild(line);
    log.scrollTop = log.scrollHeight;
    while (log.children.length > CHAT_MAX) log.removeChild(log.firstChild);
  }

  _toast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.className = 'show';
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.className = '', 3200);
  }

  _updateInspector() {
    const b = this.selected;
    if (!b) return;
    const evoName = WB.boops ? WB.boops.EVO_NAMES[b.evo] : '';
    document.getElementById('insName').textContent = b.name;
    document.getElementById('insForm').textContent = evoName;
    document.getElementById('insMood').textContent = b.mood || '';
    let doing = b.state || '';
    if (b.state === 'work' && b.job) doing = b.job + (b.carry ? ' · hauling ' + b.carry.type : ' · gathering');
    if (b.hiddenState && b.hiddenState !== 'NORMAL' && WB.boops && WB.boops.hiddenStateLabel) {
      doing += ' · ' + WB.boops.hiddenStateLabel(b.hiddenState);
    }
    document.getElementById('insState').textContent = doing;
    let nature = b.persona || '';
    if (b.title) nature += ' · ' + b.title + (b.skill ? ' (lv' + b.skill + ')' : '');
    if (b.gifted) nature += ' · ✦sky-touched';
    document.getElementById('insPers').textContent = nature;

    const pct = Math.max(0, Math.min(100, b.energy | 0));
    const bar = document.getElementById('insEnergy');
    if (bar) { bar.style.width = pct + '%'; bar.style.background = pct < 30 ? '#d04040' : '#7dd3c0'; }

    // Existing meta line — born day + era (the inspector's quiet identity line)
    const meta = document.getElementById('insMeta');
    if (meta) {
      const day = WB.sim ? (Math.floor(WB.sim.totalTime / 95) + 1) : 1;
      const hidden = (b.hiddenState && b.hiddenState !== 'NORMAL' && WB.boops && WB.boops.hiddenStateLabel)
        ? ' · ' + WB.boops.hiddenStateLabel(b.hiddenState)
        : '';
      meta.textContent = 'born day ' + day + ' · ' + (WB.sim ? (WB.ERA_NAMES ? WB.ERA_NAMES[WB.sim.era] : '') : '') + hidden;
    }

    // Memory + friends rows — lazily created so the underlying HTML doesn't
    // have to change (and 2D's inspector stays untouched). Idempotent: rebuild
    // the contents each tick, but only create the DOM nodes once.
    this._ensureRichRows();
    const friendsEl = document.getElementById('insFriends');
    const memWrap   = document.getElementById('insMemList');
    if (friendsEl) {
      const fs = (b.friends || []).map(f => f.name).filter(Boolean);
      friendsEl.textContent = fs.length ? 'friends · ' + fs.join(', ') : 'friends · —';
    }
    if (memWrap) {
      if (b.hiddenState === 'DENIED') {
        memWrap.innerHTML = '';
        const empty = document.createElement('div');
        empty.className = 'ins-row dim';
        empty.textContent = 'log · missing';
        memWrap.appendChild(empty);
        return;
      }
      const mems = (b.memory || []).slice().sort((a, c) => c.importance - a.importance).slice(0, 3);
      memWrap.innerHTML = '';
      if (!mems.length) {
        const empty = document.createElement('div');
        empty.className = 'ins-row dim';
        empty.textContent = 'memory · still gathering days';
        memWrap.appendChild(empty);
      } else {
        for (const m of mems) {
          const row = document.createElement('div');
          row.className = 'ins-row';
          const dot = m.importance >= 4 ? '✦' : m.importance >= 2.5 ? '◆' : '·';
          row.textContent = dot + ' ' + (m.text || m.type);
          memWrap.appendChild(row);
        }
      }
    }
  }

  /**
   * Ensure the About pane has the additional "friends" + "memory" rows. Created
   * once and reused; safe to call every frame.
   */
  _ensureRichRows() {
    const about = document.getElementById('insAbout');
    if (!about) return;
    if (!document.getElementById('insFriends')) {
      const row = document.createElement('div');
      row.className = 'ins-row dim';
      row.id = 'insFriends';
      about.appendChild(row);
    }
    if (!document.getElementById('insMemList')) {
      const wrap = document.createElement('div');
      wrap.id = 'insMemList';
      wrap.style.cssText = 'margin-top:6px;padding-top:6px;border-top:1px solid rgba(255,255,255,0.08)';
      about.appendChild(wrap);
    }
  }

  _ensureDirectorUI() {
    if (!document.getElementById('directorPanel')) {
      const panel = document.createElement('div');
      panel.id = 'directorPanel';
      panel.innerHTML =
        '<div class="director-kicker">DAY ONE DIRECTOR</div>' +
        '<div class="director-title" id="directorPhase">establishing shot</div>' +
        '<div class="director-copy" id="directorCopy">Observation glass online. Colony routines are forming.</div>' +
        '<div class="branch-grid" id="branchGrid">' +
        '  <button data-branch="nurture"><b>Nurture</b><span>food, shelter, comfort</span></button>' +
        '  <button data-branch="test"><b>Test</b><span>pressure, proof, response</span></button>' +
        '  <button data-branch="contain"><b>Contain</b><span>seal, watch, restrict</span></button>' +
        '</div>' +
        '<div class="director-meters">' +
        '  <span>trust <b id="directorTrust">58%</b></span>' +
        '  <span>pressure <b id="directorPressure">24%</b></span>' +
        '</div>';
      document.body.appendChild(panel);
    }

    if (!document.getElementById('shotDock')) {
      const dock = document.createElement('div');
      dock.id = 'shotDock';
      dock.innerHTML =
        '<button data-shot="overhead" title="Observation overhead">Overhead</button>' +
        '<button data-shot="low" title="Low enclosure angle">Low</button>' +
        '<button data-shot="settlement" title="Settlement close-up">Village</button>' +
        '<button data-shot="glass" title="Glass boundary">Glass</button>' +
        '<button data-shot="surveillance" title="Full surveillance view">Wide</button>';
      document.body.appendChild(dock);
    }

    if (!document.getElementById('qualityDock')) {
      const dock = document.createElement('div');
      dock.id = 'qualityDock';
      dock.innerHTML =
        '<button data-quality="performance">Perf</button>' +
        '<button data-quality="balanced">Balanced</button>' +
        '<button data-quality="cinematic">Cinematic</button>';
      document.body.appendChild(dock);
    }

    document.querySelectorAll('[data-branch]').forEach(btn => {
      if (btn._directorWired) return;
      btn._directorWired = true;
      btn.addEventListener('click', () => {
        if (WB.director && WB.director.chooseBranch && WB.director.chooseBranch(btn.dataset.branch)) {
          const info = WB.director.branchInfo && WB.director.branchInfo();
          this._toast(info ? info.label + ' branch selected.' : 'Branch selected.');
        }
      });
    });
    document.querySelectorAll('[data-shot]').forEach(btn => {
      if (btn._directorWired) return;
      btn._directorWired = true;
      btn.addEventListener('click', () => {
        if (WB.director && WB.director.setShot) WB.director.setShot(btn.dataset.shot);
        this._follow = false;
      });
    });
    document.querySelectorAll('[data-quality]').forEach(btn => {
      if (btn._directorWired) return;
      btn._directorWired = true;
      btn.addEventListener('click', () => {
        if (WB.director && WB.director.setQualityProfile) WB.director.setQualityProfile(btn.dataset.quality);
      });
    });
  }

  _updateDirectorUI() {
    const d = WB.director;
    if (!d) return;
    const panel = document.getElementById('directorPanel');
    const phase = document.getElementById('directorPhase');
    const copy = document.getElementById('directorCopy');
    const trust = document.getElementById('directorTrust');
    const pressure = document.getElementById('directorPressure');
    const grid = document.getElementById('branchGrid');

    if (phase) phase.textContent = d.phaseLabel ? d.phaseLabel() : d.episodePhase;
    const info = d.branchInfo && d.branchInfo();
    if (copy) {
      if (info) copy.textContent = info.tone + ': ' + info.line;
      else if (d.episodePhase === 'choice') copy.textContent = 'Choose the first visible intervention. The colony will remember the shape of your control.';
      else copy.textContent = 'Observation glass online. Colony routines are forming.';
    }
    if (trust) trust.textContent = Math.round((d.playerTrust || 0) * 100) + '%';
    if (pressure) pressure.textContent = Math.round((d.containmentPressure || 0) * 100) + '%';
    if (grid) {
      grid.classList.toggle('locked', !!d.branchPath);
      grid.querySelectorAll('[data-branch]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.branch === d.branchPath);
      });
    }
    if (panel) panel.classList.toggle('choice-open', d.episodePhase === 'choice' && !d.branchPath);
    document.querySelectorAll('[data-shot]').forEach(btn => {
      btn.classList.toggle('active', d.shotPreset === btn.dataset.shot);
    });
    document.querySelectorAll('[data-quality]').forEach(btn => {
      btn.classList.toggle('active', d.qualityProfile === btn.dataset.quality);
    });
  }

  _applyDirectorShot(camera, controls) {
    const d = WB.director;
    if (!d || this._follow || this.sim.rewindActive) return;
    const W = this.terrain.W, H = this.terrain.H;
    const shot = d.shotPreset || 'overhead';
    const target = new THREE.Vector3(0, 0.8, 0);
    const pos = new THREE.Vector3(0, 62, (H / 2) * TILE * 1.25);

    if (shot === 'low') {
      pos.set(-18, 23, (H / 2) * TILE * 0.86);
      target.set(0, 2.2, -2);
    } else if (shot === 'settlement') {
      pos.set(-24, 30, 31);
      target.set(0, 2.8, 0);
    } else if (shot === 'glass') {
      pos.set(0, 21, (H / 2) * TILE * 1.08);
      target.set(0, 4.2, 0);
    } else if (shot === 'surveillance') {
      pos.set(0, 86, (H / 2) * TILE * 1.48);
      target.set(0, 0, 0);
    } else {
      pos.set(0, 66, (H / 2) * TILE * 1.18);
      target.set(0, 0.7, 0);
    }

    camera.position.lerp(pos, 0.035);
    controls.target.lerp(target, 0.04);
    camera.lookAt(controls.target);
  }

  /** Called every render frame: update HUD, inspector, follow camera. */
  frame(camera, controls, fps) {
    this._updateDirectorUI();
    this._applyDirectorShot(camera, controls);
    if (WB.gaslight && WB.gaslight.update) WB.gaslight.update(this.sim);
    // HUD
    const sim = this.sim;
    const s   = sim.stats ? sim.stats() : {};
    const hud = document.getElementById('hud');
    if (hud) {
      const tod = sim.timeOfDay < 0.5 ? (sim.timeOfDay * 24) | 0 : ((sim.timeOfDay * 24) | 0);
      const h   = (Math.floor(sim.timeOfDay * 24)).toString().padStart(2, '0');
      const m   = (Math.floor((sim.timeOfDay * 24 % 1) * 60)).toString().padStart(2, '0');
      const godSpan = s.god ? ` · <span class="hud-god">✦ ${s.god}</span>` : '';
      const r = s.resources || {};
      const res =
        `  <span class="hud-res">🪵 ${r.wood||0}</span>` +
        `  <span class="hud-res">🪨 ${r.stone||0}</span>` +
        `  <span class="hud-res">⛏ ${r.iron||0}</span>` +
        `  <span class="hud-res">🥇 ${r.gold||0}</span>` +
        `  <span class="hud-res">💎 ${(r.diamond||0)+(r.crystal||0)}</span>` +
        `  <span class="hud-res">🧈 ${r.butter||0}</span>` +
        `  <span class="hud-res">🐄 ${s.cows||0}</span>`;
      const mode = WB.modeLabel ? `<span class="void-mode-pill">${WB.modeLabel}</span> ` : '';
      const director = WB.director
        ? `  <span class="hud-res">scene ${WB.director.phaseLabel ? WB.director.phaseLabel() : WB.director.episodePhase}</span>` +
          (WB.director.branchPath ? `  <span class="hud-res">branch ${WB.director.branchPath}</span>` : '')
        : '';
      hud.innerHTML =
        mode +
        `<span class="hud-era">${s.era || ''}</span> · Day ${s.day || 1} · ${h}:${m}` +
        `  pop <b>${s.pop || 0}/${s.maxPop || 0}</b>` +
        `  humans ${s.humans || 0}` +
        `  nests ${s.nests || 0}` +
        godSpan + director + res;
    }

    // Inspector live update (if open)
    if (this.selected && !this.selected.dead) {
      this._updateInspector();
    } else if (this.selected && this.selected.dead) {
      this.selected = null;
      document.getElementById('inspect').classList.remove('open');
    }

    // Perf overlay
    const perf = document.getElementById('perf');
    if (perf && perf.classList.contains('visible')) {
      perf.textContent = `FPS ${fps | 0}  boops ${sim.boops.length}  particles ${sim.particles.length}`;
    }

    // Follow selected Boop
    if (this._follow && this.selected) {
      const b = this.selected;
      const W = this.terrain.W, H = this.terrain.H;
      const elev = this.terrain.elevAt(b.x, b.y);
      const tx = (b.x - W / 2) * TILE;
      const ty = elev * HEIGHT_SCALE + 1;
      const tz = (b.y - H / 2) * TILE;
      controls.target.lerp({ x: tx, y: ty, z: tz }, 0.08);
      controls.update();
    }

    if (this._rewindPanel && this._rewindPanel.classList.contains('show')) {
      const visible = this.sim.rewindVisibleCount ? this.sim.rewindVisibleCount() : (this.sim.rewindFrames ? this.sim.rewindFrames.length : 0);
      if (this._rewindCount) this._rewindCount.textContent = visible + ' frames';
    }
  }
}
