import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass }      from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass }      from 'three/addons/postprocessing/OutputPass.js';
import { createBackdropMaterial } from './scene-materials.js';
import { VoidPlanet } from './VoidPlanet.js?v=20260603-research1';
import { LockedGoldenPlanet } from './LockedGoldenPlanet.js?v=20260603-research1';
import { StaticRoomTemplate } from './StaticRoomTemplate.js?v=20260603-research1';

const HUB_CAMERA = new THREE.Vector3(0, 1.05, 15.4);
const HUB_LOOK = new THREE.Vector3(0, 0.6, 0);

const CAMERA_PASS_PLAN = [
  { id: 'cover',       duration: 0.78, pos: [ 0.30,  0.70,  1.20], look: [ 0.00, -0.25,  0.70] },
  { id: 'side-depth',  duration: 0.84, pos: [ 3.25,  0.30, -1.05], look: [ 0.95, -0.50,  0.15] },
  { id: 'overhead',    duration: 0.86, pos: [ 0.15,  2.95, -5.50], look: [ 0.00, -1.05,  0.35] },
  { id: 'traveler-pov',duration: 0.98, pos: [-0.22, -0.58, -1.90], look: [-0.04, -1.30, -0.85] },
  { id: 'broken-orbit',duration: 1.18, pos: [-2.80,  0.20, -0.80], look: [ 0.50, -0.40,  0.80] }
];

export class PlanetScene {
  constructor({ canvas, worlds, lockedWorld, onHover, onSelect, onLocked }) {
    this.canvas = canvas;
    this.worlds = worlds;
    this.lockedWorld = lockedWorld;
    this.onHover = onHover;
    this.onSelect = onSelect;
    this.onLocked = onLocked;

    this.clock = new THREE.Clock();
    this.pointer = new THREE.Vector2();
    this.pointerClient = { x: 0, y: 0 };
    this.dragState = {
      active: false,
      moved: false,
      suppressClick: false,
      pointerId: null,
      startX: 0,
      startY: 0,
      lastX: 0,
      lastY: 0
    };
    this.hubTilt = -0.06;
    this.hubTiltTarget = -0.06;
    this.hubYaw = 0;
    this.hubYawTarget = 0;
    this.raycaster = new THREE.Raycaster();
    this.hoveredPlanet = null;
    this.mode = 'hub';
    this.modeBlend = 0;
    this.selectedWorld = null;
    this.levels = { bass: 0, mid: 0, high: 0, level: 0 };
    this.lastUpdateTime = 0;
    this.cameraPass = {
      active: false,
      worldId: null,
      elapsed: 0,
      totalDuration: 0,
      beats: []
    };
    this.roomNav = {
      enabled: false,
      engaged: false,
      pointerActive: false,
      pointerMoved: false,
      suppressClick: false,
      pointerId: null,
      startX: 0,
      startY: 0,
      lastX: 0,
      lastY: 0,
      yaw: 0,
      pitch: 0,
      targetYaw: 0,
      targetPitch: 0,
      position: new THREE.Vector3(),
      targetPosition: new THREE.Vector3(),
      bounds: { x: 4.6, zMin: 1.8, zMax: 5.2, pitchMin: -0.4, pitchMax: 0.2, speed: 4.1 },
      move: { forward: false, back: false, left: false, right: false }
    };

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    // Linear color space so the EffectComposer / OutputPass handle the final conversion
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.55;  // further increased for less dark surrounding / better cosmos visibility (tweaked per feedback)

    this.scene = new THREE.Scene();
    // Atmospheric fog — denser + darker so distant bodies recede into the void
    this.scene.fog = new THREE.FogExp2(0x020205, 0.011);  // less dense so distant details are easier to see
    this.hubFogColor = this.scene.fog.color.clone();
    this.hubFogDensity = this.scene.fog.density;
    this.targetFogColor = this.scene.fog.color.clone();
    this.targetFogDensity = this.scene.fog.density;
    this.camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 160);
    this.camera.position.copy(HUB_CAMERA);
    this.lookTarget = HUB_LOOK.clone();
    this.backdrop = createBackdropMaterial('#04060f', '#2a1838');  // deeper space blue-purple for richer outer cosmos void, still dark but less "black hole" surrounding
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(80, 48, 48), this.backdrop));

    // — Post-processing — bloom makes emissive planets and stars glow like real light sources —
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.38,   // further raised for more glow and cosmos presence (tweaked)
      0.08,   // radius — tight but allows a soft corona halo on the planet surface
      0.54    // threshold — only planet surface + seal rings fire; stars stay crisp
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass()); // linear → sRGB + tone mapping

    this.hubGroup = new THREE.Group();
    this.roomGroup = new THREE.Group();
    this.scene.add(this.hubGroup);
    this.scene.add(this.roomGroup);

    // — Lighting — controlled, cinematic; very dark ambient for deep terminator shadow —
    // Minimal ambient so planets keep a genuine near-black dark side
    this.scene.add(new THREE.AmbientLight(0x05030e, 0.38));  // more ambient to lift overall darkness and cosmos feel

    // Primary directional "sun" — defines the lit hemisphere / terminator on every planet
    const sun = new THREE.DirectionalLight(0xfff1e0, 1.65);
    sun.position.set(-14, 8, 6);
    this.scene.add(sun);

    // Sacred core light — the golden core radiates real light into the system,
    // rim-lighting void planets as they pass near it
    this.coreLight = new THREE.PointLight(0xffc880, 9.5, 18, 2.0);
    this.coreLight.position.set(0, 0, 0);
    this.scene.add(this.coreLight);

    // Crimson accent fill — audio-reactive warm pulse (restrained)
    this.crimsonLight = new THREE.PointLight(0xff2d55, 8.5, 70, 1.7);
    this.crimsonLight.position.set(8, -1.2, 4);
    this.scene.add(this.crimsonLight);

    // Cool rim — subtle moonlit edge on the shadow hemisphere (restrained)
    const rim = new THREE.PointLight(0x3a72ff, 8, 50, 1.9);
    rim.position.set(-9, 6, -8);
    this.scene.add(rim);

    // Deep void accent pulsed by mid frequencies
    this.voidLight = new THREE.PointLight(0x1e003c, 11, 60, 1.4);
    this.voidLight.position.set(0, 3, -22);
    this.scene.add(this.voidLight);

    // — Planets —
    this.lockedPlanet = new LockedGoldenPlanet(lockedWorld);
    this.hubGroup.add(this.lockedPlanet.group);
    this.voidPlanets = worlds.map((world) => new VoidPlanet(world));
    this.voidPlanets.forEach((planet) => this.hubGroup.add(planet.group));
    // Rooms created lazily (on first enter) to avoid paying heavy per-world construction
    // cost (especially Emerald's 260+ motes, 18 crystals, 11 shards, multiple 1024px textures,
    // large horizon paints etc.) at initial page load. Only the hub planets + common shell
    // are created up front. This directly targets "Emerald loads super laggy on every fresh load".
    this.rooms = new Map();

    // — Void corridor rails (the "broken transit line" framing) —
    this.voidRails = createVoidRails();
    this.hubGroup.add(this.voidRails);

    // — Floating debris field —
    const { group: debrisGroup, items: debrisItems } = createDebrisField(worlds);
    this.debrisGroup = debrisGroup;
    this.debrisItems = debrisItems;
    this.hubGroup.add(debrisGroup);

    // — Lightning threads (flicker in opacity, not in scene's hubGroup so they persist) —
    const { group: lightGroup, threads: lightThreads } = createLightningThreads(worlds);
    this.lightningGroup = lightGroup;
    this.lightningThreads = lightThreads;
    this.hubGroup.add(lightGroup);

    // — Deep background structures (not in hubGroup — unaffected by hub scale/position) —
    this.deepStructures = createDeepStructures();
    this.scene.add(this.deepStructures);

    // — 3-D star particle fields — two depth layers create real parallax —
    this.starfield = createCinematicStarfield();
    this.scene.add(this.starfield);
    // Far layer: more numerous, smaller, dimmer, deeper — recedes behind the near field
    this.starfieldFar = createCinematicStarfield({
      count: 7000, rMin: 64, rRange: 26, size: 1.4, opacity: 0.32, bMin: 0.30, bRange: 0.42
    });
    this.scene.add(this.starfieldFar);
    this.starMat = this.starfield.material;
    this.starFarMat = this.starfieldFar.material;  // stored for subtle twinkle / brightness tweaks in update

    // — Dust —
    this.dust = createDustField();
    this.scene.add(this.dust);

    // Use hit spheres for reliable raycasting
    this.interactables = [
      this.lockedPlanet.hitSphere,
      ...this.voidPlanets.map((planet) => planet.hitSphere)
    ];

    canvas.addEventListener('pointermove', (event) => this.handlePointerMove(event));
    canvas.addEventListener('pointerdown', (event) => this.handlePointerDown(event));
    canvas.addEventListener('pointerup', (event) => this.handlePointerUp(event));
    canvas.addEventListener('pointercancel', () => {
      this.endDrag();
      this.endRoomNavigationPointer();
    });
    canvas.addEventListener('pointerleave', () => this.clearHover());
    canvas.addEventListener('click', (event) => this.handleClick(event));
    // Debounced to prevent stutter on window drag-resize (pairs with main.js card debounce)
    let rT = 0;
    window.addEventListener('resize', () => {
      clearTimeout(rT);
      rT = setTimeout(() => this.resize(), 60);
    });
  }

  setLevels(levels) {
    this.levels = levels;

    /* BOOPS HORROR: forward audio levels to any active layers (non-breaking) */
    if (this.__boopsLayers) {
      this.__boopsLayers.forEach(l => l.onAudioLevels && l.onAudioLevels(levels));
    }
  }

  getCurrentRoom() {
    if (!this.selectedWorld) return null;
    // Auto-ensure so any code path that grabs the current room gets the built environment.
    return this.ensureRoom(this.selectedWorld.id);
  }

  // Lazy room creation + build. Ensures the heavy per-world environment (shards, point clouds,
  // large canvas textures for Emerald mirror/crack/glyph, 260 motes etc.) is only paid
  // the first time that specific planet is entered in a session. Greatly reduces first-load
  // of the hub and "every new load" cost for Emerald until you actually descend.
  ensureRoom(worldId) {
    if (!worldId) return null;
    if (this.rooms.has(worldId)) {
      const r = this.rooms.get(worldId);
      r.ensureEnvironmentBuilt?.();
      return r;
    }
    const world = this.worlds.find((w) => w.id === worldId);
    if (!world) return null;
    const room = new StaticRoomTemplate(world);
    this.roomGroup.add(room.group);
    this.rooms.set(worldId, room);
    room.ensureEnvironmentBuilt?.();
    return room;
  }

  isInteractionActive(interactionId = null) {
    const room = this.getCurrentRoom();
    return Boolean(room?.isInteractionActive?.(interactionId));
  }

  async openWorldInteraction(interactionId) {
    const room = this.getCurrentRoom();
    if (!room?.openInteraction) return false;
    return room.openInteraction(interactionId);
  }

  closeWorldInteraction(interactionId = null) {
    const room = this.getCurrentRoom();
    return Boolean(room?.closeInteraction?.(interactionId, { reset: true }));
  }

  getDebugState() {
    return {
      mode: this.mode,
      selectedWorldId: this.selectedWorld?.id || null,
      camera: {
        x: Number(this.camera.position.x.toFixed(3)),
        y: Number(this.camera.position.y.toFixed(3)),
        z: Number(this.camera.position.z.toFixed(3))
      },
      roomNav: {
        enabled: this.roomNav.enabled,
        engaged: this.roomNav.engaged,
        x: Number(this.roomNav.position.x.toFixed(3)),
        y: Number(this.roomNav.position.y.toFixed(3)),
        z: Number(this.roomNav.position.z.toFixed(3)),
        yaw: Number(this.roomNav.yaw.toFixed(3)),
        pitch: Number(this.roomNav.pitch.toFixed(3))
      }
    };
  }

  startCameraPass(worldId) {
    const room = this.ensureRoom(worldId);  // ensures env built too
    if (!room?.cameraPosition || !room?.lookTarget) {
      this.stopCameraPass();
      return;
    }
    const beats = createCameraPassBeats(room.cameraPosition, room.lookTarget);
    this.cameraPass.active = beats.length > 0;
    this.cameraPass.worldId = worldId;
    this.cameraPass.elapsed = 0;
    this.cameraPass.beats = beats;
    this.cameraPass.totalDuration = beats.reduce((sum, beat) => sum + beat.duration, 0);
  }

  stopCameraPass() {
    this.cameraPass.active = false;
    this.cameraPass.worldId = null;
    this.cameraPass.elapsed = 0;
    this.cameraPass.totalDuration = 0;
    this.cameraPass.beats = [];
  }

  sampleCameraPass(delta) {
    const pass = this.cameraPass;
    if (!pass.active || pass.beats.length === 0) return null;
    pass.elapsed += delta;
    if (pass.elapsed >= pass.totalDuration) {
      this.stopCameraPass();
      return null;
    }

    let cursor = 0;
    let beatIndex = 0;
    for (; beatIndex < pass.beats.length; beatIndex++) {
      const span = pass.beats[beatIndex].duration;
      if (pass.elapsed <= cursor + span) break;
      cursor += span;
    }

    const current = pass.beats[Math.min(beatIndex, pass.beats.length - 1)];
    const next = pass.beats[Math.min(beatIndex + 1, pass.beats.length - 1)];
    const localT = clamp01((pass.elapsed - cursor) / Math.max(current.duration, 0.0001));
    const eased = smooth(localT);
    const position = current.position.clone().lerp(next.position, eased);
    const look = current.look.clone().lerp(next.look, eased);

    if (current.id === 'broken-orbit' || next.id === 'broken-orbit') {
      const orbitAngle = localT * Math.PI * 2;
      const swingX = Math.sin(orbitAngle) * 0.28;
      position.x += swingX;
      position.z += Math.cos(orbitAngle) * 0.16;
      look.x += swingX * 0.25;
    }

    return { position, look };
  }

  enterWorld(worldId) {
    this.mode = 'room';
    this.selectedWorld = this.worlds.find((world) => world.id === worldId) || null;
    // Ensure target room (and its heavy env) is built before activating.
    // Deactivate only rooms that were previously created.
    this.rooms.forEach((room, id) => {
      if (id !== worldId) room.setActive(false);
    });
    const targetRoom = this.ensureRoom(worldId);
    targetRoom?.setActive(true);
    this.voidPlanets.forEach((planet) => planet.setSelected(planet.world.id === worldId));
    if (this.selectedWorld?.fogColor) {
      this.targetFogColor = new THREE.Color(this.selectedWorld.fogColor);
      this.targetFogDensity = this.selectedWorld.fogDensity ?? 0.04;
    }
    this.configureRoomNavigation();
    this.startCameraPass(worldId);
    this.clearHover();

    /* BOOPS HORROR HOOK (additive, sandbox only - does not touch core room build) */
    if (window.__VoidBoops?.AtlasBoopsLayer && !this.__boopsLayers?.has(worldId)) {
      try {
        const Layer = window.__VoidBoops.AtlasBoopsLayer;
        const targetRoom = this.rooms.get(worldId) || this.ensureRoom(worldId);
        const layer = new Layer(targetRoom, worldId);
        if (!this.__boopsLayers) this.__boopsLayers = new Map();
        this.__boopsLayers.set(worldId, layer);
        if (targetRoom) targetRoom.__boopsLayer = layer; // for room.update() to see it
        console.log('[void-boops] Horror Boops layer attached to', worldId);
      } catch (e) { console.warn('[void-boops] layer spawn failed', e); }
    }
  }

  exitWorld() {
    const room = this.getCurrentRoom();
    room?.closeInteraction?.(null, { reset: true });
    this.stopCameraPass();
    this.mode = 'hub';
    this.selectedWorld = null;
    this.rooms.forEach((room) => room.setActive(false));
    this.voidPlanets.forEach((planet) => planet.setSelected(false));
    this.targetFogColor = this.hubFogColor.clone();
    this.targetFogDensity = this.hubFogDensity;
    this.resetRoomNavigation();
  }

  configureRoomNavigation() {
    const room = this.getCurrentRoom();
    const navConfig = room?.navigation;
    this.resetRoomNavigation();
    if (!navConfig?.enabled || !room?.cameraPosition || !room?.lookTarget) return;
    const dir = room.lookTarget.clone().sub(room.cameraPosition).normalize();
    const yaw = Math.atan2(dir.x, -dir.z);
    const pitch = Math.asin(dir.y);
    this.roomNav.enabled = true;
    this.roomNav.yaw = yaw;
    this.roomNav.pitch = pitch;
    this.roomNav.targetYaw = yaw;
    this.roomNav.targetPitch = pitch;
    this.roomNav.position.copy(room.cameraPosition);
    this.roomNav.targetPosition.copy(room.cameraPosition);
    this.roomNav.bounds = {
      x: navConfig.bounds?.x ?? 4.6,
      zMin: navConfig.bounds?.zMin ?? 1.8,
      zMax: navConfig.bounds?.zMax ?? 5.2,
      pitchMin: navConfig.pitchMin ?? -0.4,
      pitchMax: navConfig.pitchMax ?? 0.2,
      speed: navConfig.speed ?? 4.1
    };
  }

  resetRoomNavigation() {
    this.roomNav.enabled = false;
    this.roomNav.engaged = false;
    this.roomNav.pointerActive = false;
    this.roomNav.pointerMoved = false;
    this.roomNav.suppressClick = false;
    this.roomNav.pointerId = null;
    this.roomNav.move.forward = false;
    this.roomNav.move.back = false;
    this.roomNav.move.left = false;
    this.roomNav.move.right = false;
  }

  updateRoomNavigation(currentRoom, delta) {
    if (!currentRoom?.navigation?.enabled || !this.roomNav.enabled) {
      return null;
    }

    const moveZ = (this.roomNav.move.forward ? 1 : 0) - (this.roomNav.move.back ? 1 : 0);
    const moveX = (this.roomNav.move.right ? 1 : 0) - (this.roomNav.move.left ? 1 : 0);
    if (moveX || moveZ) {
      this.roomNav.engaged = true;
      this.stopCameraPass();
      const speed = this.roomNav.bounds.speed * delta;
      const forward = new THREE.Vector3(Math.sin(this.roomNav.targetYaw), 0, -Math.cos(this.roomNav.targetYaw));
      const right = new THREE.Vector3(Math.cos(this.roomNav.targetYaw), 0, Math.sin(this.roomNav.targetYaw));
      this.roomNav.targetPosition.addScaledVector(forward, moveZ * speed);
      this.roomNav.targetPosition.addScaledVector(right, moveX * speed);
    }

    this.roomNav.targetPosition.x = clamp(this.roomNav.targetPosition.x, -this.roomNav.bounds.x, this.roomNav.bounds.x);
    this.roomNav.targetPosition.z = clamp(this.roomNav.targetPosition.z, this.roomNav.bounds.zMin, this.roomNav.bounds.zMax);
    this.roomNav.position.lerp(this.roomNav.targetPosition, 0.16);
    this.roomNav.yaw += (this.roomNav.targetYaw - this.roomNav.yaw) * 0.18;
    this.roomNav.pitch += (this.roomNav.targetPitch - this.roomNav.pitch) * 0.18;

    if (!this.roomNav.engaged) {
      return {
        position: currentRoom.cameraPosition.clone(),
        look: currentRoom.lookTarget.clone()
      };
    }

    const cosPitch = Math.cos(this.roomNav.pitch);
    const direction = new THREE.Vector3(
      Math.sin(this.roomNav.yaw) * cosPitch,
      Math.sin(this.roomNav.pitch),
      -Math.cos(this.roomNav.yaw) * cosPitch
    );

    return {
      position: this.roomNav.position.clone(),
      look: this.roomNav.position.clone().addScaledVector(direction, 12)
    };
  }

  setNavigationKey(key, pressed) {
    const room = this.getCurrentRoom();
    if (!room?.navigation?.enabled || this.mode !== 'room') return false;
    const map = {
      w: 'forward',
      arrowup: 'forward',
      s: 'back',
      arrowdown: 'back',
      a: 'left',
      arrowleft: 'left',
      d: 'right',
      arrowright: 'right'
    };
    const direction = map[key];
    if (!direction) return false;
    this.roomNav.move[direction] = pressed;
    if (pressed) {
      this.roomNav.engaged = true;
      this.stopCameraPass();
    }
    return true;
  }

  update() {
    const time = this.clock.getElapsedTime();
    const delta = Math.min(0.05, Math.max(0.001, time - (this.lastUpdateTime || (time - 1 / 60))));
    this.lastUpdateTime = time;
    const { bass, mid, high, level } = this.levels;

    /* BOOPS HORROR LAYERS (additive, called every frame) */
    if (this.__boopsLayers) {
      this.__boopsLayers.forEach((layer) => {
        if (layer.update) layer.update(delta, time);
      });
    }

    this.modeBlend += ((this.mode === 'room' ? 1 : 0) - this.modeBlend) * 0.06;
    // Smoothly lerp fog toward per-world target
    this.scene.fog.color.lerp(this.targetFogColor, 0.04);
    this.scene.fog.density += (this.targetFogDensity - this.scene.fog.density) * 0.04;
    this.backdrop.uniforms.pulse.value = 0.22 + level * 0.55;
    this.lockedPlanet.update(time, level);
    this.crimsonLight.intensity = 7 + bass * 5;
    this.voidLight.intensity = 5 + mid * 5;
    this.coreLight.intensity = 8.5 + level * 3 + Math.sin(time * 0.6) * 0.5;

    this.voidPlanets.forEach((planet) => {
      planet.update(time, level + mid * 0.35);
    });

    // Animate debris — slow rotation + gentle bob
    this.debrisItems.forEach((item) => {
      item.mesh.rotation.x += item.rotX + bass * 0.001;
      item.mesh.rotation.y += item.rotY + level * 0.002;
      item.mesh.position.y += Math.sin(time * item.bobSpeed + item.phase) * 0.0008;
    });

    // Lightning threads — random flash, boosted on bass hits
    this.lightningThreads.forEach((thread) => {
      const bassFlash = bass > 0.6 && Math.random() < 0.35;
      const ambientFlash = Math.random() < 0.04;
      thread.material.opacity = (bassFlash || ambientFlash) ? 0.28 + bass * 0.55 : 0.0;
    });

    // Rail glow — subtle pulse tied to level
    this.voidRails.children.forEach((child) => {
      if (child.material?.emissiveIntensity !== undefined) {
        child.material.emissiveIntensity = 0.6 + level * 0.9 + Math.sin(time * 0.8) * 0.12;
      }
    });

    // Deep structure slow rotation + opacity breathe
    this.deepStructures.children.forEach((child, i) => {
      if (child.material?.opacity !== undefined) {
        child.material.opacity = 0.06 + Math.sin(time * 0.18 + i * 1.4) * 0.025;
      }
      child.rotation.z += 0.0003 * (i % 2 === 0 ? 1 : -1);
    });

    // Dust drift
    const positions = this.dust.geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      let x = positions.getX(i) - (0.01 + high * 0.03);
      let y = positions.getY(i) + Math.sin(time * 0.2 + i) * 0.0009;
      let z = positions.getZ(i);
      if (x < -24) x = 24;
      positions.setXYZ(i, x, y, z);
    }
    positions.needsUpdate = true;
    this.dust.material.opacity = 0.28 + high * 0.25;

    const currentRoom = this.getCurrentRoom();
    if (currentRoom) currentRoom.update(time, level);

    this.hubGroup.visible = this.modeBlend < 0.985;
    this.roomGroup.visible = this.modeBlend > 0.02;
    this.hubGroup.position.y = -this.modeBlend * 1.8;
    this.hubTilt += (this.hubTiltTarget - this.hubTilt) * 0.14;
    this.hubYaw += (this.hubYawTarget - this.hubYaw) * 0.14;
    this.hubGroup.rotation.x = this.hubTilt;
    this.hubGroup.rotation.y = this.hubYaw;
    this.hubGroup.scale.setScalar(1 - this.modeBlend * 0.18);

    const roomCamera = currentRoom?.cameraPosition || HUB_CAMERA;
    const roomLook = currentRoom?.lookTarget || HUB_LOOK;
    const navPose = this.updateRoomNavigation(currentRoom, delta);
    const targetRoomCamera = navPose?.position || roomCamera;
    const targetRoomLook = navPose?.look || roomLook;
    this.camera.position.lerpVectors(HUB_CAMERA, targetRoomCamera, smooth(this.modeBlend));
    this.lookTarget.lerpVectors(HUB_LOOK, targetRoomLook, smooth(this.modeBlend));

    // Cinematic camera drift — compound sine gives organic "floating in space" feel
    // Fades out when entering a room so it doesn't fight the room camera
    const hubWeight = 1 - smooth(this.modeBlend);
    this.camera.position.x += (Math.sin(time * 0.12) * 0.22 + Math.sin(time * 0.05) * 0.13) * hubWeight;
    this.camera.position.y += (Math.cos(time * 0.09) * 0.13 + Math.cos(time * 0.045) * 0.08) * hubWeight;

    if (currentRoom && this.cameraPass.active && this.cameraPass.worldId === this.selectedWorld?.id && !this.roomNav.engaged) {
      const passPose = this.sampleCameraPass(delta);
      if (passPose) {
        const roomWeight = smooth(this.modeBlend);
        const rampIn = smooth(Math.min(1, this.cameraPass.elapsed / 0.55));
        const mix = roomWeight * rampIn;
        this.camera.position.lerp(passPose.position, mix);
        this.lookTarget.lerp(passPose.look, mix);
      }
    }

    this.camera.lookAt(this.lookTarget);

    // Starfield very slow drift — near layer faster than far → parallax depth
    // Slightly increased for more living cosmos feel without being obvious
    this.starfield.rotation.y += 0.000072;
    this.starfield.rotation.x += 0.000028;
    this.starfieldFar.rotation.y += 0.000028;
    this.starfieldFar.rotation.x += 0.000011;

    // Subtle global twinkle / brightness breathing on stars for improved living cosmos visual (tweaked)
    if (this.starMat) {
      const t = Math.sin(time * 1.3) * 0.07 + Math.sin(time * 2.7) * 0.04;
      this.starMat.opacity = 0.78 + t;
    }
    if (this.starFarMat) {
      const tf = Math.sin(time * 0.9 + 1.5) * 0.05;
      this.starFarMat.opacity = 0.32 + tf;
    }

    // Bloom pulses with audio — restrained so manual glow layers dominate the spread
    this.bloomPass.strength = 0.38 + level * 0.18 + bass * 0.12;  // base raised for visibility

    this.composer.render();
  }

  handlePointerMove(event) {
    this.pointerClient.x = event.clientX;
    this.pointerClient.y = event.clientY;
    if (this.mode === 'room' && this.roomNav.enabled && this.roomNav.pointerActive) {
      const dx = event.clientX - this.roomNav.lastX;
      const dy = event.clientY - this.roomNav.lastY;
      this.roomNav.lastX = event.clientX;
      this.roomNav.lastY = event.clientY;
      if (Math.hypot(event.clientX - this.roomNav.startX, event.clientY - this.roomNav.startY) > 4) {
        this.roomNav.pointerMoved = true;
        this.roomNav.suppressClick = true;
        this.roomNav.engaged = true;
        this.stopCameraPass();
      }
      if (this.roomNav.pointerMoved) {
        this.roomNav.targetYaw += dx * 0.0048;
        this.roomNav.targetPitch = clamp(
          this.roomNav.targetPitch - dy * 0.0032,
          this.roomNav.bounds.pitchMin,
          this.roomNav.bounds.pitchMax
        );
        this.canvas.style.cursor = 'grabbing';
        return;
      }
    }
    if (this.mode === 'hub' && this.dragState.active) {
      const dx = event.clientX - this.dragState.lastX;
      const dy = event.clientY - this.dragState.lastY;
      this.dragState.lastX = event.clientX;
      this.dragState.lastY = event.clientY;
      if (Math.hypot(event.clientX - this.dragState.startX, event.clientY - this.dragState.startY) > 5) {
        this.dragState.moved = true;
        this.dragState.suppressClick = true;
        this.clearHover();
      }
      if (this.dragState.moved) {
        this.hubYawTarget += dx * 0.0085;
        this.hubTiltTarget = clamp(this.hubTiltTarget + dy * 0.0032, -0.34, 0.1);
        this.canvas.style.cursor = 'grabbing';
        return;
      }
    }
    if (this.mode === 'room') {
      const hit = this.pickRoomInteraction(event.clientX, event.clientY);
      this.canvas.style.cursor = hit ? 'pointer' : (this.roomNav.enabled ? 'grab' : 'default');
      return;
    }
    if (this.mode !== 'hub') return;
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    this.scene.updateMatrixWorld(true);
    const hit = this.raycaster.intersectObjects(this.interactables, false)[0];
    const next = hit?.object?.userData?.planet || null;
    document.body.dataset.hoverWorld = next?.world?.id || '';
    if (next === this.hoveredPlanet) return;
    this.hoveredPlanet = next;
    this.canvas.style.cursor = next ? 'pointer' : 'default';
    this.lockedPlanet.setHovered(next === this.lockedPlanet);
    this.voidPlanets.forEach((planet) => planet.setHovered(planet === next));
    this.onHover(next ? next.world : null, this.pointerClient);
  }

  clearHover() {
    if (this.dragState.active && this.dragState.moved) return;
    this.hoveredPlanet = null;
    this.canvas.style.cursor = 'default';
    this.lockedPlanet.setHovered(false);
    this.voidPlanets.forEach((planet) => planet.setHovered(false));
    document.body.dataset.hoverWorld = '';
    this.onHover(null, this.pointerClient);
  }

  handleClick(event) {
    if (this.mode === 'room' && this.roomNav.suppressClick) {
      this.roomNav.suppressClick = false;
      return;
    }
    if (this.dragState.suppressClick) {
      this.dragState.suppressClick = false;
      return;
    }
    if (this.mode === 'room') {
      void this.handleRoomInteractionClick(event);
      return;
    }
    if (this.mode !== 'hub') return;
    const target = event ? this.pickPlanet(event.clientX, event.clientY) : this.hoveredPlanet;
    document.body.dataset.lastPlanetClick = target?.world?.id || '';
    if (!target) return;
    if (target === this.lockedPlanet) {
      this.onLocked(this.lockedPlanet.world);
      return;
    }
    this.onSelect(target.world);
  }

  handlePointerDown(event) {
    if (event.button !== 0) return;
    if (this.mode === 'hub') {
      this.dragState.active = true;
      this.dragState.moved = false;
      this.dragState.suppressClick = false;
      this.dragState.pointerId = event.pointerId;
      this.dragState.startX = event.clientX;
      this.dragState.startY = event.clientY;
      this.dragState.lastX = event.clientX;
      this.dragState.lastY = event.clientY;
      this.canvas.style.cursor = 'grab';
      this.canvas.setPointerCapture?.(event.pointerId);
      return;
    }
    if (this.mode === 'room' && this.roomNav.enabled) {
      this.roomNav.pointerActive = true;
      this.roomNav.pointerMoved = false;
      this.roomNav.suppressClick = false;
      this.roomNav.pointerId = event.pointerId;
      this.roomNav.startX = event.clientX;
      this.roomNav.startY = event.clientY;
      this.roomNav.lastX = event.clientX;
      this.roomNav.lastY = event.clientY;
      this.canvas.style.cursor = 'grab';
      this.canvas.setPointerCapture?.(event.pointerId);
    }
  }

  handlePointerUp(event) {
    if (this.dragState.pointerId === event.pointerId) {
      this.endDrag();
    }
    if (this.roomNav.pointerId === event.pointerId) {
      this.endRoomNavigationPointer();
    }
  }

  endDrag() {
    if (!this.dragState.active) return;
    this.dragState.active = false;
    this.dragState.pointerId = null;
    this.canvas.style.cursor = this.hoveredPlanet ? 'pointer' : 'default';
  }

  endRoomNavigationPointer() {
    if (!this.roomNav.pointerActive) return;
    this.roomNav.pointerActive = false;
    this.roomNav.pointerMoved = false;
    this.roomNav.pointerId = null;
    this.canvas.style.cursor = this.roomNav.enabled ? 'grab' : 'default';
  }

  resize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.bloomPass.resolution.set(window.innerWidth, window.innerHeight);
    this.composer.setSize(window.innerWidth, window.innerHeight);
  }

  pickPlanet(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    this.scene.updateMatrixWorld(true);
    return this.raycaster.intersectObjects(this.interactables, false)[0]?.object?.userData?.planet || null;
  }

  pickRoomInteraction(clientX, clientY) {
    const room = this.getCurrentRoom();
    const interactables = room?.getInteractables?.();
    if (!interactables?.length) return null;
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    this.scene.updateMatrixWorld(true);
    return this.raycaster.intersectObjects(interactables, true)[0] || null;
  }

  async handleRoomInteractionClick(event) {
    const room = this.getCurrentRoom();
    if (!room?.toggleInteraction) return;
    const hit = event ? this.pickRoomInteraction(event.clientX, event.clientY) : null;
    const interactionId = hit?.object?.userData?.interactionId;
    if (!interactionId) return;
    try {
      await room.toggleInteraction(interactionId);
    } catch (err) {
      console.warn('[void] room interaction failed:', err);
    }
  }
}

// ─── Scene builder helpers ────────────────────────────────────────────────────

function createVoidRails() {
  const group = new THREE.Group();
  const railEmissive = new THREE.Color(0x8b1428);

  // Rail segments: [zFar, zNear] — each side creates thin box rails with gaps
  const segments = [
    [8.0, 5.2],
    [4.4, 1.0],
    // gap: 1.0 → -0.6
    [-0.6, -4.5],
    [-5.2, -9.2],
    // gap: -9.2 → -10.8
    [-10.8, -15.0],
    [-16.0, -19.5],
  ];

  for (const xSide of [-5.25, 5.25]) {
    segments.forEach(([z0, z1]) => {
      const len = Math.abs(z0 - z1);
      const zCenter = (z0 + z1) / 2;
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(0.03, 0.03, len),
        new THREE.MeshStandardMaterial({
          color: 0x120408,
          emissive: railEmissive,
          emissiveIntensity: 0.7,
          roughness: 0.25,
          metalness: 0.9,
          transparent: true,
          opacity: 0.72
        })
      );
      rail.position.set(xSide, 1.72, zCenter);
      group.add(rail);
    });
  }

  // Cross-struts at surviving segment midpoints
  const strutZ = [6.6, 2.7, -2.5, -7.2, -12.9, -17.8];
  strutZ.forEach((z, i) => {
    const strut = new THREE.Mesh(
      new THREE.BoxGeometry(10.72, 0.022, 0.022),
      new THREE.MeshStandardMaterial({
        color: 0x0e0308,
        emissive: new THREE.Color(0x5c0f1e),
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: 0.4,
        roughness: 0.4,
        metalness: 0.85
      })
    );
    strut.position.set(0, 1.72, z);
    group.add(strut);
  });

  return group;
}

function createDebrisField(worlds) {
  const group = new THREE.Group();
  const items = [];
  const colors = worlds.map((w) => new THREE.Color(w.color));

  const geoPool = [
    new THREE.OctahedronGeometry(0.052, 0),
    new THREE.TetrahedronGeometry(0.062, 0),
    new THREE.BoxGeometry(0.046, 0.028, 0.074),
    new THREE.OctahedronGeometry(0.038, 0),
  ];

  for (let i = 0; i < 52; i++) {
    const color = colors[i % colors.length];
    const geo = geoPool[i % geoPool.length];
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(color).multiplyScalar(0.1),
        emissive: color,
        emissiveIntensity: 0.55,
        roughness: 0.55,
        metalness: 0.28,
        transparent: true,
        opacity: 0.5
      })
    );
    // Scatter around the orbital space — avoid the center void
    const angle = (i / 52) * Math.PI * 2 + (i % 3) * 0.38;
    const dist = 4.8 + (i % 7) * 0.85;
    mesh.position.set(
      Math.cos(angle) * dist,
      ((i % 9) - 4) * 0.52,
      Math.sin(angle) * dist * 0.76
    );
    mesh.rotation.set(
      i * 0.7,
      i * 1.1,
      i * 0.4
    );
    items.push({
      mesh,
      rotX: ((i % 5) - 2) * 0.0014,
      rotY: ((i % 7) - 3) * 0.0019,
      bobSpeed: 0.28 + (i % 6) * 0.12,
      phase: i * 0.88
    });
    group.add(mesh);
  }

  return { group, items };
}

function createLightningThreads(worlds) {
  const group = new THREE.Group();
  const threads = [];

  // Radial threads from center outward toward orbit paths — suggest power conduits
  worlds.forEach((world, wi) => {
    const threadCount = 2;
    for (let t = 0; t < threadCount; t++) {
      const baseAngle = world.orbitOffset + t * Math.PI;
      const points = [];
      const segCount = 7;
      for (let j = 0; j <= segCount; j++) {
        const frac = j / segCount;
        const jitter = (j > 0 && j < segCount) ? ((j * 7 + wi * 13 + t * 5) % 10 - 4.5) * 0.08 : 0;
        points.push(new THREE.Vector3(
          Math.cos(baseAngle) * world.orbitRadius * frac + jitter,
          jitter * 0.4,
          Math.sin(baseAngle) * world.orbitRadius * frac * 0.72 + jitter * 0.3
        ));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(points);
      const thread = new THREE.Line(
        geo,
        new THREE.LineBasicMaterial({
          color: new THREE.Color(world.color),
          transparent: true,
          opacity: 0.0,
          blending: THREE.AdditiveBlending
        })
      );
      threads.push(thread);
      group.add(thread);
    }
  });

  return { group, threads };
}

function createDeepStructures() {
  const group = new THREE.Group();

  // Outer void station ring — barely visible through fog
  const outerRing = new THREE.Mesh(
    new THREE.TorusGeometry(14, 0.13, 8, 80),
    new THREE.MeshBasicMaterial({
      color: 0x8b1a2e,
      transparent: true,
      opacity: 0.07,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  outerRing.position.set(0, 0.5, -22);
  outerRing.rotation.x = Math.PI / 2.2;
  group.add(outerRing);

  // Tilted inner ring — suggests a second collapsed orbital structure
  const innerRing = new THREE.Mesh(
    new THREE.TorusGeometry(9, 0.07, 8, 60),
    new THREE.MeshBasicMaterial({
      color: 0x1a3a7a,
      transparent: true,
      opacity: 0.065,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  innerRing.position.set(-2.5, 1.2, -19);
  innerRing.rotation.x = Math.PI / 2.8;
  innerRing.rotation.y = 0.35;
  group.add(innerRing);

  // Faint dimensional rift line — horizontal slash across the deep background
  const riftGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-20, 1.4, -26),
    new THREE.Vector3(20, 1.4, -26)
  ]);
  group.add(new THREE.Line(
    riftGeo,
    new THREE.LineBasicMaterial({ color: 0xff1a35, transparent: true, opacity: 0.1 })
  ));

  // Broken vertical strut pair — distant wreckage silhouette
  for (const xSide of [-9, 9]) {
    const strut = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 6, 0.05),
      new THREE.MeshBasicMaterial({
        color: 0x4a0a1a,
        transparent: true,
        opacity: 0.07,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    strut.position.set(xSide, 0, -20);
    group.add(strut);
  }

  return group;
}

// Circular soft-edge sprite for Points — prevents WebGL from rendering them as hard squares
function createPointSprite(size = 32) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const h = size / 2;
  const g = ctx.createRadialGradient(h, h, 0, h, h, h);
  g.addColorStop(0,    'rgba(255,255,255,1.0)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.70, 'rgba(255,255,255,0.25)');
  g.addColorStop(1.0,  'rgba(255,255,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function createDustField() {
  const count = 2000;
  const positions = new Float32Array(count * 3);
  const colors    = new Float32Array(count * 3);
  // One particle per world color plus gold/cool white — variety adds depth
  const palette = [
    [1.00, 0.22, 0.36], // crimson
    [0.18, 0.80, 1.00], // azure
    [0.62, 0.48, 1.00], // violet
    [1.00, 0.85, 0.40], // gold
    [0.75, 0.85, 1.00], // cool white
  ];
  for (let i = 0; i < count; i++) {
    positions[i * 3]     = (Math.random() - 0.5) * 52;
    positions[i * 3 + 1] = (Math.random() - 0.2) * 18;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 38;
    const c = palette[i % palette.length];
    const b = 0.28 + Math.random() * 0.5;
    colors[i * 3]     = c[0] * b;
    colors[i * 3 + 1] = c[1] * b;
    colors[i * 3 + 2] = c[2] * b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color',    new THREE.BufferAttribute(colors, 3));
  return new THREE.Points(geo, new THREE.PointsMaterial({
    size: 1.8,
    sizeAttenuation: false,
    map: createPointSprite(16),
    alphaTest: 0.005,          // soft edge — looks cleaner in real browser
    vertexColors: true,
    transparent: true,
    opacity: 0.26,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  }));
}

// 4 800 stars distributed on a shell at r = 38–56, behind the planets,
// in front of the backdrop sphere. sizeAttenuation gives stars closer to
// the camera a slightly larger apparent size — free depth cue.
function createCinematicStarfield({ count = 5800, rMin = 38, rRange = 18, size = 3.0, opacity = 0.78, bMin = 0.68, bRange = 0.55 } = {}) {  // even more stars, larger, brighter for stronger cosmos feeling (tweaked per feedback)
  const positions = new Float32Array(count * 3);
  const colors    = new Float32Array(count * 3);
  const palette = [
    [0.72, 0.86, 1.00], // blue-white  (most common)
    [0.72, 0.86, 1.00],
    [0.72, 0.86, 1.00],
    [0.84, 0.92, 1.00], // cool white
    [1.00, 0.96, 0.82], // warm yellow
    [1.00, 0.78, 0.58], // orange
    [1.00, 1.00, 1.00], // pure white (rare)
  ];
  for (let i = 0; i < count; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi   = Math.acos(2 * Math.random() - 1);
    const r     = rMin + Math.random() * rRange;
    positions[i * 3]     = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
    positions[i * 3 + 2] = r * Math.cos(phi);
    const c = palette[Math.floor(Math.random() * palette.length)];
    const b = bMin + Math.random() * bRange;
    colors[i * 3]     = c[0] * b;
    colors[i * 3 + 1] = c[1] * b;
    colors[i * 3 + 2] = c[2] * b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color',    new THREE.BufferAttribute(colors, 3));
  // sizeAttenuation:false + circular sprite — crisp star points at any DPR.
  // The 3D positions still create real parallax as the camera drifts.
  return new THREE.Points(geo, new THREE.PointsMaterial({
    size,
    sizeAttenuation: false,
    map: createPointSprite(32),
    alphaTest: 0.005,          // soft edge — more natural in real browser
    vertexColors: true,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  }));
}

function smooth(value) {
  return value * value * (3 - 2 * value);
}

function clamp01(value) {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function createCameraPassBeats(baseCamera, baseLook) {
  return CAMERA_PASS_PLAN.map((beat) => ({
    id: beat.id,
    duration: beat.duration,
    position: new THREE.Vector3(
      baseCamera.x + beat.pos[0],
      baseCamera.y + beat.pos[1],
      baseCamera.z + beat.pos[2]
    ),
    look: new THREE.Vector3(
      baseLook.x + beat.look[0],
      baseLook.y + beat.look[1],
      baseLook.z + beat.look[2]
    )
  }));
}
