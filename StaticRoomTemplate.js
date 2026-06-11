import * as THREE from 'three';
import {
  createRadialTexture,
  createStaticTexture,
  createCrackTexture,
  createWaterSurfaceTexture,
  createSkyDomeMaterial,
  createHorizonSilhouetteTexture,
  createEmeraldMirrorTexture,
  createGlyphSignalTexture,
  createGlitchInterruptionTexture
} from './scene-materials.js';

export class StaticRoomTemplate {
  constructor(world) {
    this.world = world;
    this.group = new THREE.Group();
    this.group.visible = false;
    this.group.position.set(0, 0, -5.5);

    const accent = new THREE.Color(world.accent);
    const roomAccent = new THREE.Color(world.roomAccent);
    const roomColor = new THREE.Color(world.color);
    const rng = makeSeededRng(world.id);

    this.worldFx = {
      pulseMats: [],
      driftMeshes: [],
      emberState: null,
      dustState: null,
      shimmerBands: [],
      orbField: null,
      skyMaterial: null,
      waterMaterial: null,
      crackMaterial: null,
      reedSwayers: []
    };
    this.interactionMeshes = [];
    this.activeInteractionId = null;
    this.navigation = null;
    this.crimsonVideoElement = null;
    this.crimsonVideoTexture = null;
    this.crimsonVideoMaterial = null;
    this.crimsonVideoStandbyMaterial = null;
    this.crimsonVideoFrameMaterial = null;
    this.crimsonVideoGlowMaterial = null;

    // ── Ozone / sky dome — every world gets a translucent atmospheric shell so the
    // back of the scene reads as a planet sky, not a black box. The shader pulses
    // a horizon ozone ring tied to the audio level.
    if (world.skyAccent) {
      const sky = new THREE.Mesh(
        new THREE.SphereGeometry(28, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.62),
        createSkyDomeMaterial(world.skyAccent, world.horizonAccent || world.roomTint || '#080812')
      );
      sky.position.set(0, -1.0, -2.2);
      this.group.add(sky);
      this.worldFx.skyMaterial = sky.material;
    }

    // ── Distant horizon silhouette — wide painted strip just inside the back wall
    // so the room feels like it opens onto a planet skyline (ziggurats / city /
    // forest / etc., per world). Sits behind every room prop but in front of the
    // sky dome's painted gradient.
    if (world.skyAccent) {
      const horizonTex = createHorizonSilhouetteTexture(world, 2048, 512);
      horizonTex.wrapS = THREE.RepeatWrapping;
      const horizon = new THREE.Mesh(
        new THREE.PlaneGeometry(26, 6.5),
        new THREE.MeshBasicMaterial({
          map: horizonTex,
          transparent: true,
          opacity: 0.96,
          depthWrite: false
        })
      );
      horizon.position.set(0, 1.45, -10.95);
      this.group.add(horizon);
      this.worldFx.horizonMesh = horizon;
      this.worldFx.horizonTex = horizonTex;

      // Faint mirror reflection of the horizon onto the floor (just the bottom strip)
      const horizonReflect = new THREE.Mesh(
        new THREE.PlaneGeometry(26, 6.5),
        new THREE.MeshBasicMaterial({
          map: horizonTex,
          transparent: true,
          opacity: 0.18,
          depthWrite: false
        })
      );
      horizonReflect.position.set(0, -1.55, -10.95);
      horizonReflect.scale.y = -1;
      this.group.add(horizonReflect);
    }

    // ── Shell (room walls, ceiling, back) ────────────────────────────────────
    const shellMaterial = new THREE.MeshStandardMaterial({
      color: world.roomTint,
      roughness: 0.88,
      metalness: 0.08,
      emissive: roomAccent.clone().multiplyScalar(0.1),
      emissiveIntensity: 0.52,  // brighter walls for visibility
      side: THREE.BackSide
    });
    const shell = new THREE.Mesh(new THREE.BoxGeometry(13, 5.5, 18), shellMaterial);
    shell.position.set(0, 1.7, -2.2);
    this.group.add(shell);

    // ── Reflective floor ─────────────────────────────────────────────────────
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(13, 18),
      new THREE.MeshStandardMaterial({
        color: 0x0a0c12,
        roughness: 0.06,
        metalness: 0.92,
        emissive: roomAccent.clone().multiplyScalar(0.04),
        emissiveIntensity: 0.28  // slightly brighter floor for visibility
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, -1.02, -2.2);
    this.group.add(floor);

    // ── Floor grid lines ─────────────────────────────────────────────────────
    const gridMat = new THREE.MeshBasicMaterial({
      color: accent,
      transparent: true,
      opacity: 0.1,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    // Longitudinal lines (camera → portal)
    for (let x = -5.5; x <= 5.5; x += 2.2) {
      const line = new THREE.Mesh(new THREE.PlaneGeometry(0.018, 17), gridMat.clone());
      line.rotation.x = -Math.PI / 2;
      line.position.set(x, -1.01, -3.2);
      this.group.add(line);
    }
    // Cross-lines (left → right) — perspective spacing, denser near camera
    for (let ci = 0; ci < 6; ci++) {
      const z = -1.5 - ci * ci * 0.6;
      const line = new THREE.Mesh(new THREE.PlaneGeometry(12, 0.018), gridMat.clone());
      line.rotation.x = -Math.PI / 2;
      line.position.set(0, -1.01, z);
      this.group.add(line);
    }

    // ── Outer columns (structural frame) ─────────────────────────────────────
    const colMat = new THREE.MeshStandardMaterial({
      color: 0x0e1018,
      emissive: roomAccent.clone().multiplyScalar(0.05),
      roughness: 0.58,
      metalness: 0.32
    });
    for (const xSide of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.65, 4.2, 0.65), colMat.clone());
      col.position.set(xSide * 4.55, 1.05, -2.2);
      this.group.add(col);
    }

    // ── Inner depth columns — create hallway depth illusion ──────────────────
    const innerColMat = new THREE.MeshStandardMaterial({
      color: 0x0c0e15,
      emissive: roomAccent.clone().multiplyScalar(0.04),
      roughness: 0.65,
      metalness: 0.22
    });
    for (const xSide of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.38, 3.6, 0.38), innerColMat.clone());
      col.position.set(xSide * 2.6, 0.75, -6.5);
      this.group.add(col);
    }

    // ── Static scan panels ────────────────────────────────────────────────────
    const staticMap = createStaticTexture(world.accent);
    for (const xSide of [-1, 1]) {
      const panel = new THREE.Mesh(
        new THREE.PlaneGeometry(2.3, 1.65),
        new THREE.MeshBasicMaterial({
          map: staticMap,
          transparent: true,
          opacity: 0.3,
          blending: THREE.AdditiveBlending
        })
      );
      panel.position.set(xSide * 4.7, 1.8, -4.7);
      panel.rotation.y = xSide > 0 ? -Math.PI / 2.3 : Math.PI / 2.3;
      this.group.add(panel);
    }

    // ── Wall rupture cracks ───────────────────────────────────────────────────
    const crackMat = new THREE.MeshBasicMaterial({
      color: accent,
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    // Left wall diagonal crack
    const crackL = new THREE.Mesh(new THREE.PlaneGeometry(0.012, 3.4), crackMat.clone());
    crackL.position.set(-6.38, 1.9, -5.2);
    crackL.rotation.y = Math.PI / 2;
    crackL.rotation.z = -0.22;
    this.group.add(crackL);
    // Right wall crack (shorter, lower)
    const crackR = new THREE.Mesh(new THREE.PlaneGeometry(0.012, 2.1), crackMat.clone());
    crackR.position.set(6.38, 0.8, -7.5);
    crackR.rotation.y = -Math.PI / 2;
    crackR.rotation.z = 0.14;
    this.group.add(crackR);
    // Back wall horizontal hairline
    const crackBack = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 0.01), crackMat.clone());
    crackBack.position.set(1.2, 2.6, -11.0);
    this.group.add(crackBack);

    // ── Portal gate ───────────────────────────────────────────────────────────
    const portalTexture = createRadialTexture(world.accent, 'rgba(0,0,0,0)');
    this.portalGlow = new THREE.Mesh(
      new THREE.CircleGeometry(1.7, 48),
      new THREE.MeshBasicMaterial({
        map: portalTexture,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    this.portalGlow.position.set(0, 1.65, -10.75);
    this.group.add(this.portalGlow);

    // Portal core (rotating void shard)
    this.portalCore = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.15, 4),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(world.color).multiplyScalar(0.22),
        emissive: world.color,
        emissiveIntensity: 0.75,
        roughness: 0.38,
        metalness: 0.42
      })
    );
    this.portalCore.position.copy(this.portalGlow.position);
    this.group.add(this.portalCore);

    // Portal ring frame — dimensional gate surround
    this.portalRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.62, 0.048, 12, 64),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(world.color).multiplyScalar(0.08),
        emissive: world.color,
        emissiveIntensity: 0.6,
        roughness: 0.28,
        metalness: 0.65,
        transparent: true,
        opacity: 0.88
      })
    );
    this.portalRing.position.copy(this.portalGlow.position);
    this.group.add(this.portalRing);

    // Counter-rotating outer halo ring — adds dimensional depth to the gate
    this.portalRing2 = new THREE.Mesh(
      new THREE.TorusGeometry(1.94, 0.020, 10, 72),
      new THREE.MeshBasicMaterial({
        color: accent,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    this.portalRing2.position.copy(this.portalGlow.position);
    this.group.add(this.portalRing2);

    // ── Portal energy intake — particles spiral inward and get pulled into the gate
    const portalPos = this.portalGlow.position;
    const intakeCount = 60;  // reduced
    const intakePos = new Float32Array(intakeCount * 3);
    this.intake = [];
    for (let i = 0; i < intakeCount; i++) {
      const angle  = (i / intakeCount) * Math.PI * 2 + Math.random() * 0.6;
      const radius = 1.7 + Math.random() * 2.7;
      const zoff   = (Math.random() - 0.5) * 1.3;
      this.intake.push({
        angle,
        radius,
        reset: radius,
        speed: 0.006 + Math.random() * 0.011,
        spin:  0.010 + Math.random() * 0.022,
        zoff
      });
      intakePos[i * 3]     = portalPos.x + Math.cos(angle) * radius;
      intakePos[i * 3 + 1] = portalPos.y + Math.sin(angle) * radius;
      intakePos[i * 3 + 2] = portalPos.z + zoff;
    }
    const intakeGeo = new THREE.BufferGeometry();
    intakeGeo.setAttribute('position', new THREE.BufferAttribute(intakePos, 3));
    this.portalIntake = new THREE.Points(intakeGeo, new THREE.PointsMaterial({
      // Brightened accent so the spiral reads clearly even beside the glowing core
      color: accent.clone().lerp(new THREE.Color('#ffffff'), 0.4),
      size: 0.09,
      map: createRadialTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)', 64),
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    this.group.add(this.portalIntake);

    // ── Volumetric light shaft pouring from the gate toward the room (very faint)
    this.portalShaft = new THREE.Mesh(
      new THREE.ConeGeometry(1.45, 6.2, 32, 1, true),
      new THREE.MeshBasicMaterial({
        color: roomColor,
        transparent: true,
        opacity: 0.04,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      })
    );
    // Apex sits at the portal, mouth opens toward the camera (+z)
    this.portalShaft.rotation.x = -Math.PI / 2;
    this.portalShaft.position.set(portalPos.x, portalPos.y, portalPos.z + 3.1);
    this.group.add(this.portalShaft);

    // ── Ceiling lines ─────────────────────────────────────────────────────────
    const ceilMat = new THREE.MeshBasicMaterial({
      color: accent,
      transparent: true,
      opacity: 0.4,
      blending: THREE.AdditiveBlending
    });
    this.ceilingLine = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 0.08), ceilMat.clone());
    this.ceilingLine.position.set(0, 4.15, -4.5);
    this.group.add(this.ceilingLine);

    // Secondary ceiling line (deeper, narrower)
    this.ceilingLine2 = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 0.05), ceilMat.clone());
    this.ceilingLine2.position.set(0, 4.12, -7.8);
    this.group.add(this.ceilingLine2);

    // ── Lighting ──────────────────────────────────────────────────────────────
    // Cranked vs. the previous pass so the new terrain density actually reads —
    // unlit shelves / spires / silhouettes were eating the planet-color punch.
    this.keyLight = new THREE.PointLight(world.roomAccent, 14, 22, 1.8);
    this.keyLight.position.set(0, 2.4, -8.8);
    this.group.add(this.keyLight);

    this.hallLight = new THREE.PointLight(world.color, 8, 16, 1.9);
    this.hallLight.position.set(0, 0.6, -3.5);
    this.group.add(this.hallLight);

    // Under-floor reflected glow
    this.floorLight = new THREE.PointLight(world.color, 3.4, 9, 2.1);
    this.floorLight.position.set(0, -0.8, -5.5);
    this.group.add(this.floorLight);

    // Far-back horizon glow — picks up the new silhouette backdrop and ozone shell
    this.horizonLight = new THREE.PointLight(world.skyAccent || world.color, 4.5, 18, 2.0);
    this.horizonLight.position.set(0, 1.8, -10.4);
    this.group.add(this.horizonLight);

    // ── Room atmosphere micro-dust ────────────────────────────────────────────
    const dustCount = 80;  // reduced from 180 to lessen first-entry cost across all worlds
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3]     = (Math.random() - 0.5) * 11.5;
      dustPos[i * 3 + 1] = Math.random() * 5.2 - 0.8;
      dustPos[i * 3 + 2] = Math.random() * -16.5 - 0.5;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    this.roomDust = new THREE.Points(
      dustGeo,
      new THREE.PointsMaterial({
        color: accent,
        size: 0.032,
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    this.group.add(this.roomDust);

    // ── Per-world environmental structures (lazy) ────────────────────────────
    // Heavy work (Emerald: 260 motes + 80 dust + 18 crystals + 11 shards + 2x 1024px
    // mirror/crack textures + multiple 512px glyphs + Anunnaki structures + fog veils etc.)
    // is now deferred until first descend into that world. This fixes "Emerald still super
    // laggy on every fresh initial load" while keeping hub fast.
    this._buildArgs = { accent, roomAccent, roomColor, staticMap, rng };
    this._envBuilt = false;

    // ── Camera / look target ──────────────────────────────────────────────────
    this.cameraPosition = new THREE.Vector3(0, 1.35, 3.15);
    this.lookTarget = new THREE.Vector3(0, 1.5, -9.4);
  }

  ensureEnvironmentBuilt() {
    if (this._envBuilt || !this._buildArgs) return;
    const { accent, roomAccent, roomColor, staticMap, rng } = this._buildArgs;
    this.buildWorldEnvironment(accent, roomAccent, roomColor, staticMap, rng);
    this._envBuilt = true;
    this._buildArgs = null; // release
  }

  setActive(flag) {
    this.group.visible = flag;
    if (!flag) this.closeInteraction(null, { reset: true });
  }

  getInteractables() {
    return this.interactionMeshes;
  }

  isInteractionActive(interactionId = null) {
    if (!this.activeInteractionId) return false;
    return interactionId ? this.activeInteractionId === interactionId : true;
  }

  async openInteraction(interactionId) {
    if (interactionId !== 'crimson-video' || !this.crimsonVideoElement) return false;
    if (this.isInteractionActive(interactionId)) {
      if (this.crimsonVideoElement.paused) {
        try {
          await this.crimsonVideoElement.play();
        } catch (err) {
          console.warn('[void] crimson video resume failed:', err);
          return false;
        }
      }
      return true;
    }

    this.activeInteractionId = interactionId;
    if (this.crimsonVideoStandbyMaterial) this.crimsonVideoStandbyMaterial.opacity = 0;
    if (this.crimsonVideoMaterial) this.crimsonVideoMaterial.opacity = 1;
    if (this.crimsonVideoFrameMaterial) this.crimsonVideoFrameMaterial.emissiveIntensity = 0.95;
    if (this.crimsonVideoGlowMaterial) this.crimsonVideoGlowMaterial.opacity = 0.58;
    try {
      this.crimsonVideoElement.currentTime = 0;
      await this.crimsonVideoElement.play();
      return true;
    } catch (err) {
      console.warn('[void] crimson video play failed:', err);
      this.closeInteraction(interactionId, { reset: true });
      return false;
    }
  }

  closeInteraction(interactionId = null, { reset = true } = {}) {
    if (interactionId && interactionId !== 'crimson-video') return false;
    if (!this.crimsonVideoElement) return false;
    if (interactionId && this.activeInteractionId && this.activeInteractionId !== interactionId) return false;
    if (!this.activeInteractionId && !interactionId) return false;

    this.activeInteractionId = null;
    this.crimsonVideoElement.pause();
    if (reset) {
      try {
        this.crimsonVideoElement.currentTime = 0;
      } catch (err) {
        console.warn('[void] crimson video reset failed:', err);
      }
    }
    if (this.crimsonVideoMaterial) this.crimsonVideoMaterial.opacity = 0;
    if (this.crimsonVideoStandbyMaterial) this.crimsonVideoStandbyMaterial.opacity = 0.24;
    if (this.crimsonVideoFrameMaterial) this.crimsonVideoFrameMaterial.emissiveIntensity = 0.34;
    if (this.crimsonVideoGlowMaterial) this.crimsonVideoGlowMaterial.opacity = 0.22;
    return true;
  }

  async toggleInteraction(interactionId) {
    if (this.isInteractionActive(interactionId)) {
      this.closeInteraction(interactionId, { reset: true });
      return { active: false };
    }
    const opened = await this.openInteraction(interactionId);
    return { active: opened };
  }

  buildWorldEnvironment(accent, roomAccent, roomColor, staticMap, rng) {
    switch (this.world.id) {
      case 'crimson-void':
        this.buildCrimsonEnvironment(accent, roomAccent, rng);
        break;
      case 'azure-gate':
        this.buildAzureEnvironment(accent, roomColor, rng);
        break;
      case 'glass-void':
        this.buildGlassEnvironment(accent, roomColor, rng);
        break;
      case 'dark-static':
        this.buildStaticEnvironment(accent, roomAccent, staticMap, rng);
        break;
      case 'emerald-void':
        this.buildEmeraldEnvironment(accent, roomAccent, rng);
        break;
      case 'fractured-void':
        this.buildFracturedEnvironment(accent, roomAccent, rng);
        break;
      case 'midnight-layer':
        this.buildMidnightEnvironment(accent, roomAccent, rng);
        break;
      case 'false-azure':
        this.buildFalseAzureEnvironment(accent, roomAccent, rng);
        break;
      default:
        break;
    }
  }

  buildCrimsonEnvironment(accent, roomAccent, rng) {
    // ── Crimson reflective water / black-red mirror liquid ─────────────────
    // Thin metallic layer just above the base floor. The base floor below
    // catches its specular bounce so the world reads as a shallow lake of
    // mirrored crimson glass.
    const waterTint = new THREE.Color('#220409');
    const waterMat = new THREE.MeshStandardMaterial({
      color: waterTint,
      roughness: 0.04,
      metalness: 0.96,
      emissive: new THREE.Color('#5c0414'),
      emissiveIntensity: 0.32,
      emissiveMap: createWaterSurfaceTexture('#ff3a5c', 512),
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(13.2, 18.2, 1, 1), waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, -0.992, -2.2);
    this.group.add(water);
    this.worldFx.waterMaterial = waterMat;

    // ── Glowing crack network across the floor ───────────────────────────
    const crackTex = createCrackTexture('#ff3a4f', 'rgba(255,80,90,0.55)', 1024);
    const crackMat = new THREE.MeshBasicMaterial({
      map: crackTex,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const crackPlane = new THREE.Mesh(new THREE.PlaneGeometry(13.2, 18.2), crackMat);
    crackPlane.rotation.x = -Math.PI / 2;
    crackPlane.position.set(0, -0.988, -2.2);
    this.group.add(crackPlane);
    this.worldFx.crackMaterial = crackMat;

    // ── Obsidian terrain shelves — raised landforms break up the flat floor ─
    const shelfMat = new THREE.MeshStandardMaterial({
      color: 0x05020a,
      emissive: new THREE.Color('#380715'),
      emissiveIntensity: 0.22,
      roughness: 0.78,
      metalness: 0.36
    });
    const shelves = [
      { x: -3.4, y: -0.78, z: -3.8, sx: 2.7, sy: 0.45, sz: 2.0, rot: 0.18 },
      { x:  3.2, y: -0.84, z: -4.9, sx: 2.9, sy: 0.32, sz: 2.3, rot: -0.12 },
      { x: -2.7, y: -0.62, z: -7.6, sx: 2.4, sy: 0.78, sz: 2.6, rot: 0.32 },
      { x:  3.6, y: -0.72, z: -8.6, sx: 2.6, sy: 0.55, sz: 2.4, rot: -0.24 },
      { x:  0.1, y: -0.94, z: -6.4, sx: 1.8, sy: 0.20, sz: 1.8, rot: 0.05 }
    ];
    const shelfMeshes = [];
    for (const s of shelves) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(s.sx, s.sy, s.sz), shelfMat.clone());
      shelf.position.set(s.x, s.y, s.z);
      shelf.rotation.y = s.rot;
      this.group.add(shelf);
      shelfMeshes.push(shelf);

      // Rim glow on each shelf — bright crimson edge line where shelf meets water
      const rim = new THREE.Mesh(
        new THREE.BoxGeometry(s.sx * 1.02, 0.02, s.sz * 1.02),
        new THREE.MeshBasicMaterial({
          color: accent,
          transparent: true,
          opacity: 0.45,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      rim.position.set(s.x, s.y + s.sy / 2 + 0.012, s.z);
      rim.rotation.y = s.rot;
      this.group.add(rim);
      this.worldFx.pulseMats.push({ mat: rim.material, base: 0.34, speed: 0.6 + rng() * 0.7, phase: rng() * Math.PI * 2 });
    }

    const plateCount = 20;
    const plateMat = new THREE.MeshStandardMaterial({
      color: 0x060207,
      emissive: new THREE.Color('#4f0614'),
      emissiveIntensity: 0.18,
      roughness: 0.72,
      metalness: 0.54,
      transparent: true,
      opacity: 0.92
    });
    const fracturedPlates = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), plateMat, plateCount);
    const plateDummy = new THREE.Object3D();
    for (let i = 0; i < plateCount; i++) {
      plateDummy.position.set((rng() - 0.5) * 10.8, -0.92 + rng() * 0.12, -1.7 - rng() * 10.2);
      plateDummy.rotation.set((rng() - 0.5) * 0.08, rng() * Math.PI, (rng() - 0.5) * 0.05);
      plateDummy.scale.set(0.55 + rng() * 1.8, 0.035 + rng() * 0.07, 0.38 + rng() * 1.45);
      plateDummy.updateMatrix();
      fracturedPlates.setMatrixAt(i, plateDummy.matrix);
    }
    fracturedPlates.instanceMatrix.needsUpdate = true;
    this.group.add(fracturedPlates);

    // ── Lava pool patches embedded in shelves (bright emissive disks) ──────
    for (let i = 0; i < 6; i++) {
      const pool = new THREE.Mesh(
        new THREE.CircleGeometry(0.22 + rng() * 0.4, 18),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color('#ff5230'),
          transparent: true,
          opacity: 0.7,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      const s = shelves[i % shelves.length];
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(s.x + (rng() - 0.5) * s.sx * 0.6, s.y + s.sy / 2 + 0.018, s.z + (rng() - 0.5) * s.sz * 0.6);
      this.group.add(pool);
      this.worldFx.pulseMats.push({ mat: pool.material, base: 0.55, speed: 1.1 + rng(), phase: rng() * Math.PI * 2 });
    }

    // ── Obsidian spires — jagged dark cones at varying heights ──────────────
    const spikeMat = new THREE.MeshStandardMaterial({
      color: 0x0a0205,
      emissive: roomAccent.clone().multiplyScalar(0.16),
      roughness: 0.86,
      metalness: 0.18
    });
    for (let i = 0; i < 32; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const tall = i % 5 === 0;
      const height = tall ? 2.6 + rng() * 1.4 : 0.9 + rng() * 1.6;
      const radius = tall ? 0.18 + rng() * 0.18 : 0.22 + rng() * 0.28;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(radius, height, 6, 1), spikeMat.clone());
      const x = side * (1.4 + rng() * 4.6) + (rng() - 0.5) * 0.8;
      const z = -2.0 - rng() * 9.2;
      const baseY = -0.98 + height / 2;
      spike.position.set(x, baseY, z);
      spike.rotation.x = (rng() - 0.5) * 0.18;
      spike.rotation.z = (rng() - 0.5) * 0.18;
      this.group.add(spike);

      // Tip glow on tall spires
      if (tall) {
        const tip = new THREE.Mesh(
          new THREE.SphereGeometry(radius * 0.55, 10, 10),
          new THREE.MeshBasicMaterial({
            color: accent,
            transparent: true,
            opacity: 0.85,
            blending: THREE.AdditiveBlending,
            depthWrite: false
          })
        );
        tip.position.set(x, baseY + height / 2, z);
        this.group.add(tip);
        this.worldFx.pulseMats.push({ mat: tip.material, base: 0.6, speed: 1.2 + rng() * 0.8, phase: rng() * Math.PI * 2 });
      }
    }

    // ── Ziggurat silhouettes — 3-tier dark pyramids in the back ─────────────
    const zigMat = new THREE.MeshStandardMaterial({
      color: 0x05010a,
      emissive: new THREE.Color('#5c0414'),
      emissiveIntensity: 0.18,
      roughness: 0.92,
      metalness: 0.12
    });
    const zigSpots = [
      { x: -4.5, z: -9.8 },
      { x:  4.6, z: -10.4 },
      { x:  0.0, z: -11.6 }
    ];
    for (const z of zigSpots) {
      const baseY = -0.95;
      const t1 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.3, 2.4), zigMat.clone());
      t1.position.set(z.x, baseY + 0.65, z.z);
      const t2 = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.0, 1.7), zigMat.clone());
      t2.position.set(z.x + (rng() - 0.5) * 0.1, baseY + 1.8, z.z);
      const t3 = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.7, 1.1), zigMat.clone());
      t3.position.set(z.x + (rng() - 0.5) * 0.1, baseY + 2.65, z.z);
      const cap = new THREE.Mesh(
        new THREE.ConeGeometry(0.5, 0.7, 4, 1),
        new THREE.MeshStandardMaterial({
          color: 0x080109,
          emissive: accent,
          emissiveIntensity: 0.5,
          roughness: 0.4,
          metalness: 0.6
        })
      );
      cap.position.set(t3.position.x, baseY + 3.35, z.z);
      cap.rotation.y = Math.PI / 4;
      this.group.add(t1, t2, t3, cap);
      this.worldFx.pulseMats.push({ mat: cap.material, base: 0.4, speed: 0.45 + rng() * 0.3, phase: rng() * Math.PI * 2 });

      // Glowing rim line on the top tier (lit altar)
      const altar = new THREE.Mesh(
        new THREE.BoxGeometry(1.15, 0.02, 1.15),
        new THREE.MeshBasicMaterial({
          color: accent,
          transparent: true,
          opacity: 0.55,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      altar.position.set(t3.position.x, baseY + 3.02, z.z);
      this.group.add(altar);
      this.worldFx.pulseMats.push({ mat: altar.material, base: 0.4, speed: 0.6 + rng() * 0.4, phase: rng() * Math.PI * 2 });
    }

    // ── Floating dark-red orb field ────────────────────────────────────────
    const orbCount = 22;
    const orbGeo = new THREE.SphereGeometry(0.12, 12, 12);
    const orbs = [];
    for (let i = 0; i < orbCount; i++) {
      const orb = new THREE.Mesh(
        orbGeo,
        new THREE.MeshBasicMaterial({
          color: new THREE.Color('#ff3050').lerp(new THREE.Color('#2a0205'), 0.25),
          transparent: true,
          opacity: 0.78,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      const ang = rng() * Math.PI * 2;
      const ring = 1.5 + rng() * 4.2;
      const baseY = 0.4 + rng() * 2.6;
      orb.position.set(Math.cos(ang) * ring, baseY, -3.0 - rng() * 7.2);
      orb.scale.setScalar(0.55 + rng() * 1.4);
      this.group.add(orb);
      orbs.push({
        mesh: orb,
        baseY,
        amp: 0.08 + rng() * 0.16,
        speed: 0.3 + rng() * 0.6,
        phase: rng() * Math.PI * 2,
        bobX: 0.02 + rng() * 0.06,
        baseX: orb.position.x
      });
    }
    this.worldFx.orbField = orbs;

    // ── Crimson flora: thorn blooms (small spiky clusters on shelves) ──────
    for (let i = 0; i < 16; i++) {
      const shelf = shelves[i % shelves.length];
      const cluster = new THREE.Group();
      const sx = shelf.x + (rng() - 0.5) * shelf.sx * 0.7;
      const sz = shelf.z + (rng() - 0.5) * shelf.sz * 0.7;
      const sy = shelf.y + shelf.sy / 2 + 0.02;
      for (let s = 0; s < 5; s++) {
        const thorn = new THREE.Mesh(
          new THREE.ConeGeometry(0.04, 0.22 + rng() * 0.18, 5, 1),
          new THREE.MeshStandardMaterial({
            color: 0x0a0205,
            emissive: accent,
            emissiveIntensity: 0.45,
            roughness: 0.4,
            metalness: 0.3
          })
        );
        const a = (s / 5) * Math.PI * 2;
        thorn.position.set(Math.cos(a) * 0.07, 0.11, Math.sin(a) * 0.07);
        thorn.rotation.z = (rng() - 0.5) * 0.6;
        thorn.rotation.x = (rng() - 0.5) * 0.6;
        cluster.add(thorn);
      }
      cluster.position.set(sx, sy, sz);
      this.group.add(cluster);
    }

    // ── Blood-glass flowers — translucent emissive nodes ───────────────────
    for (let i = 0; i < 7; i++) {
      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.012, 0.018, 0.45 + rng() * 0.3, 5),
        new THREE.MeshStandardMaterial({ color: 0x140207, roughness: 0.6, metalness: 0.4 })
      );
      const bloom = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.085 + rng() * 0.05, 0),
        new THREE.MeshStandardMaterial({
          color: new THREE.Color('#3a060f'),
          emissive: new THREE.Color('#ff324a'),
          emissiveIntensity: 0.85,
          roughness: 0.18,
          metalness: 0.5,
          transparent: true,
          opacity: 0.92
        })
      );
      const x = (rng() - 0.5) * 8.5;
      const z = -2.4 - rng() * 8.2;
      const baseY = -0.78;
      stem.position.set(x, baseY + 0.22, z);
      bloom.position.set(x, baseY + 0.5 + rng() * 0.18, z);
      this.group.add(stem, bloom);
      this.worldFx.pulseMats.push({ mat: bloom.material, base: 0.7, speed: 0.8 + rng() * 0.6, phase: rng() * Math.PI * 2 });
      this.worldFx.driftMeshes.push({ mesh: bloom, baseY: bloom.position.y, amp: 0.018, speed: 0.5 + rng() * 0.4, phase: rng() * Math.PI * 2 });
    }

    // ── Ember moss patches — small glow disks on shelves ───────────────────
    for (let i = 0; i < 9; i++) {
      const shelf = shelves[i % shelves.length];
      const moss = new THREE.Mesh(
        new THREE.CircleGeometry(0.18 + rng() * 0.22, 14),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color('#ff7842'),
          transparent: true,
          opacity: 0.36,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      moss.rotation.x = -Math.PI / 2;
      moss.position.set(shelf.x + (rng() - 0.5) * shelf.sx * 0.8, shelf.y + shelf.sy / 2 + 0.013, shelf.z + (rng() - 0.5) * shelf.sz * 0.8);
      this.group.add(moss);
      this.worldFx.pulseMats.push({ mat: moss.material, base: 0.3, speed: 0.7 + rng() * 0.8, phase: rng() * Math.PI * 2 });
    }

    // ── Obsidian vein roots — jagged dark lines spreading across the water ──
    for (let i = 0; i < 8; i++) {
      const len = 1.4 + rng() * 2.4;
      const root = new THREE.Mesh(
        new THREE.PlaneGeometry(len, 0.03),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color('#180207'),
          transparent: true,
          opacity: 0.72,
          depthWrite: false
        })
      );
      root.rotation.x = -Math.PI / 2;
      root.rotation.z = rng() * Math.PI;
      root.position.set((rng() - 0.5) * 6.5, -0.985, -2.2 - rng() * 8.0);
      this.group.add(root);
    }

    // ── Ash-petal reeds — thin vertical lines, sway with audio ─────────────
    const reedMat = new THREE.MeshStandardMaterial({
      color: 0x05010a,
      emissive: new THREE.Color('#ff5a72'),
      emissiveIntensity: 0.4,
      roughness: 0.3,
      metalness: 0.5,
      transparent: true,
      opacity: 0.88
    });
    for (let i = 0; i < 22; i++) {
      const h = 0.55 + rng() * 0.85;
      const reed = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, h, 5), reedMat.clone());
      const x = (rng() - 0.5) * 9.6;
      const z = -2.4 - rng() * 8.4;
      reed.position.set(x, -0.98 + h / 2, z);
      this.group.add(reed);
      this.worldFx.reedSwayers.push({ mesh: reed, baseTilt: 0, phase: rng() * Math.PI * 2, speed: 0.6 + rng() * 0.9, amp: 0.08 + rng() * 0.12 });
    }

    // ── Ash convection — denser ember field, warmer color ──────────────────
    const emberCount = 120;  // reduced for faster entry
    const positions = new Float32Array(emberCount * 3);
    const state = [];
    for (let i = 0; i < emberCount; i++) {
      const x = (rng() - 0.5) * 11.2;
      const y = -0.9 + rng() * 3.8;
      const z = -1.2 - rng() * 11.4;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      state.push({
        rise: 0.0026 + rng() * 0.0044,
        sway: 0.0012 + rng() * 0.0025,
        phase: rng() * Math.PI * 2
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const embers = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        color: new THREE.Color('#ffaa4e'),
        size: 0.045,
        map: createRadialTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)', 64),
        transparent: true,
        opacity: 0.82,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    this.group.add(embers);
    this.worldFx.emberState = { points: embers, state };

    // ── Crimson terrain accent lights ───────────────────────────────────────
    const lava1 = new THREE.PointLight(0xff3a4f, 4, 9, 1.8);
    lava1.position.set(-2.8, -0.4, -5.0);
    this.group.add(lava1);
    const lava2 = new THREE.PointLight(0xff5a3a, 3.4, 8, 1.9);
    lava2.position.set(3.0, -0.4, -7.6);
    this.group.add(lava2);
    const ziggLight = new THREE.PointLight(0xff2030, 3.2, 8, 2.2);
    ziggLight.position.set(0, 1.8, -10.8);
    this.group.add(ziggLight);

    // No-return pits — dark sink discs with a hot crimson rim just off the main route.
    const pitSpots = [
      { x: -4.7, z: -6.9, r: 0.88 },
      { x: 4.9, z: -9.4, r: 1.05 },
      { x: 0.0, z: -12.1, r: 1.22 }
    ];
    pitSpots.forEach((spot, index) => {
      const pit = new THREE.Mesh(
        new THREE.CircleGeometry(spot.r, 28),
        new THREE.MeshBasicMaterial({
          color: 0x010102,
          transparent: true,
          opacity: 0.92,
          depthWrite: false
        })
      );
      pit.rotation.x = -Math.PI / 2;
      pit.position.set(spot.x, -0.982, spot.z);
      this.group.add(pit);

      const rim = new THREE.Mesh(
        new THREE.RingGeometry(spot.r * 0.9, spot.r * 1.08, 40),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color('#ff3a54'),
          transparent: true,
          opacity: 0.36,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      rim.rotation.x = -Math.PI / 2;
      rim.position.set(spot.x, -0.978, spot.z);
      this.group.add(rim);
      this.worldFx.pulseMats.push({ mat: rim.material, base: 0.28, speed: 0.72 + index * 0.18, phase: rng() * Math.PI * 2 });
    });

    // Rupture spheres suspended above the throne-world shelves.
    for (let i = 0; i < 4; i++) {
      const rupture = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.22 + rng() * 0.18, 2),
        new THREE.MeshStandardMaterial({
          color: 0x130109,
          emissive: new THREE.Color('#ff3e5f'),
          emissiveIntensity: 0.72,
          roughness: 0.28,
          metalness: 0.42,
          transparent: true,
          opacity: 0.92
        })
      );
      rupture.position.set((rng() - 0.5) * 6.8, 1.5 + rng() * 1.8, -4.0 - rng() * 6.4);
      this.group.add(rupture);
      this.worldFx.driftMeshes.push({
        mesh: rupture,
        baseY: rupture.position.y,
        amp: 0.08 + rng() * 0.08,
        speed: 0.38 + rng() * 0.36,
        phase: rng() * Math.PI * 2,
        rotY: (rng() - 0.5) * 0.008
      });
    }

    // Storm ceiling slashes — subtle red weather above the basin.
    for (let i = 0; i < 5; i++) {
      const storm = new THREE.Mesh(
        new THREE.PlaneGeometry(4.6 + rng() * 2.8, 0.12 + rng() * 0.06),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color('#ff586d'),
          transparent: true,
          opacity: 0.14,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      storm.position.set((rng() - 0.5) * 6.5, 3.6 + rng() * 0.5, -4.2 - rng() * 5.4);
      storm.rotation.set((rng() - 0.5) * 0.08, 0, (rng() - 0.5) * 0.24);
      this.group.add(storm);
      this.worldFx.pulseMats.push({ mat: storm.material, base: 0.12, speed: 0.5 + rng() * 0.35, phase: rng() * Math.PI * 2 });
    }

    const stormSegments = 18;
    const stormGeo = new THREE.BufferGeometry();
    const stormPos = new Float32Array(stormSegments * 6);
    for (let i = 0; i < stormSegments; i++) {
      const base = i * 6;
      const x = (rng() - 0.5) * 9.8;
      const y = 3.25 + rng() * 0.9;
      const z = -3.6 - rng() * 7.8;
      stormPos[base] = x;
      stormPos[base + 1] = y;
      stormPos[base + 2] = z;
      stormPos[base + 3] = x + (rng() - 0.5) * 1.7;
      stormPos[base + 4] = y + (rng() - 0.5) * 0.55;
      stormPos[base + 5] = z - (0.5 + rng() * 1.8);
    }
    stormGeo.setAttribute('position', new THREE.BufferAttribute(stormPos, 3));
    const stormWire = new THREE.LineSegments(
      stormGeo,
      new THREE.LineBasicMaterial({
        color: 0xff526a,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    this.group.add(stormWire);
    this.worldFx.pulseMats.push({ mat: stormWire.material, base: 0.16, speed: 0.85, phase: rng() * Math.PI * 2 });

    // Research-inspired extra gothic spire clusters + suspended red orbs.
    for (let i = 0; i < 5; i++) {
      const spire = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.09, 1.8 + rng() * 1.4, 5),
        new THREE.MeshStandardMaterial({
          color: 0x050203,
          emissive: new THREE.Color('#ff2a3a'),
          emissiveIntensity: 0.35,
          roughness: 0.7
        })
      );
      spire.position.set((rng() - 0.5) * 9.5, 0.6 + rng() * 1.2, -3.5 - rng() * 7);
      this.group.add(spire);
      this.worldFx.driftMeshes.push({ mesh: spire, baseY: spire.position.y, amp: 0.01, speed: 0.2 + rng() * 0.2, phase: rng() * Math.PI * 2 });
    }
    for (let i = 0; i < 4; i++) {
      const orb = new THREE.Mesh(
        new THREE.SphereGeometry(0.11 + rng() * 0.06, 12, 12),
        new THREE.MeshBasicMaterial({ color: 0xff2240, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending })
      );
      orb.position.set((rng() - 0.5) * 8, 1.8 + rng() * 2.2, -2 - rng() * 6);
      this.group.add(orb);
      this.worldFx.pulseMats.push({ mat: orb.material, base: 0.7, speed: 1.2 + rng() * 0.6, phase: rng() * Math.PI * 2 });
    }

    this.buildCrimsonVideoSurface(accent, roomAccent);

    // Adjust camera so we sit lower and look out across the terrain like a shore
    this.cameraPosition = new THREE.Vector3(0, 0.95, 3.55);
    this.lookTarget     = new THREE.Vector3(0, 0.5, -9.6);
    this.navigation = {
      enabled: true,
      bounds: { x: 4.6, zMin: 1.9, zMax: 5.4 },
      pitchMin: -0.42,
      pitchMax: 0.18,
      speed: 4.2
    };
  }

  buildCrimsonVideoSurface(accent, roomAccent) {
    const surfaceRig = new THREE.Group();
    surfaceRig.position.set(3.2, 1.15, -8.45);
    surfaceRig.rotation.y = -0.58;
    this.group.add(surfaceRig);

    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x090108,
      emissive: new THREE.Color('#650a1a'),
      emissiveIntensity: 0.34,
      roughness: 0.26,
      metalness: 0.75
    });
    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.54, 1.64, 0.14), frameMat);
    surfaceRig.add(frame);
    this.crimsonVideoFrameMaterial = frameMat;

    const bezel = new THREE.Mesh(
      new THREE.PlaneGeometry(2.34, 1.44),
      new THREE.MeshStandardMaterial({
        color: 0x020103,
        emissive: new THREE.Color('#1e0208'),
        emissiveIntensity: 0.24,
        roughness: 0.55,
        metalness: 0.2
      })
    );
    bezel.position.z = 0.071;
    surfaceRig.add(bezel);

    const standby = new THREE.Mesh(
      new THREE.PlaneGeometry(2.16, 1.24),
      new THREE.MeshBasicMaterial({
        map: createStaticTexture(this.world.accent),
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false
      })
    );
    standby.position.z = 0.073;
    surfaceRig.add(standby);
    this.crimsonVideoStandbyMaterial = standby.material;

    const video = document.createElement('video');
    video.src = 'tracks/undetermined-remastered.mp4';
    video.preload = 'auto';
    video.loop = true;
    video.controls = false;
    video.playsInline = true;
    video.muted = false;
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.load();
    this.crimsonVideoElement = video;

    const videoTexture = new THREE.VideoTexture(video);
    videoTexture.colorSpace = THREE.SRGBColorSpace;
    videoTexture.minFilter = THREE.LinearFilter;
    videoTexture.magFilter = THREE.LinearFilter;
    videoTexture.generateMipmaps = false;
    this.crimsonVideoTexture = videoTexture;

    const videoSurface = new THREE.Mesh(
      new THREE.PlaneGeometry(2.14, 1.22),
      new THREE.MeshBasicMaterial({
        map: videoTexture,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        toneMapped: false
      })
    );
    videoSurface.position.z = 0.074;
    surfaceRig.add(videoSurface);
    this.crimsonVideoMaterial = videoSurface.material;

    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.22, 1.30),
      new THREE.MeshBasicMaterial({
        color: roomAccent.clone().lerp(new THREE.Color('#ffffff'), 0.22),
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    glow.position.z = 0.0735;
    surfaceRig.add(glow);
    this.crimsonVideoGlowMaterial = glow.material;

    const hitMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 1.7),
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false
      })
    );
    hitMesh.position.z = 0.11;
    hitMesh.userData.interactionId = 'crimson-video';
    surfaceRig.add(hitMesh);
    this.interactionMeshes.push(hitMesh);
  }

  buildAzureEnvironment(accent, roomColor, rng) {
    // Conductive blackwater — wider, more reflective, with caustic emissive
    this.waterPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(13.2, 18.2),
      new THREE.MeshStandardMaterial({
        color: 0x010810,
        roughness: 0.05,
        metalness: 0.95,
        emissive: roomColor.clone().multiplyScalar(0.18),
        emissiveMap: createWaterSurfaceTexture('#2fc9ff', 512),
        emissiveIntensity: 0.4,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1
      })
    );
    this.waterPlane.rotation.x = -Math.PI / 2;
    this.waterPlane.position.set(0, -0.992, -2.2);
    this.group.add(this.waterPlane);

    // Obsidian shoreline — dark glassy rocks emerging from the blackwater
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x020610,
      emissive: roomColor.clone().multiplyScalar(0.08),
      roughness: 0.22,
      metalness: 0.78
    });
    for (let i = 0; i < 14; i++) {
      const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(0.18 + rng() * 0.38, 0), rockMat.clone());
      const side = i % 2 === 0 ? -1 : 1;
      rock.position.set(side * (1.6 + rng() * 4.2), -0.85 + rng() * 0.18, -2.4 - rng() * 9.6);
      rock.rotation.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI);
      rock.scale.y = 0.6 + rng() * 0.6;
      this.group.add(rock);
    }

    // Azure gate architecture — two tall rings framing the back of the scene
    for (let i = 0; i < 2; i++) {
      const gateRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.5 + i * 0.3, 0.04, 12, 64),
        new THREE.MeshStandardMaterial({
          color: 0x040818,
          emissive: roomColor,
          emissiveIntensity: 0.5,
          roughness: 0.25,
          metalness: 0.72,
          transparent: true,
          opacity: 0.82
        })
      );
      gateRing.position.set((i === 0 ? -2.8 : 2.8), 0.6, -9.4);
      gateRing.rotation.y = i === 0 ? Math.PI / 2 : -Math.PI / 2;
      this.group.add(gateRing);
      this.worldFx.pulseMats.push({ mat: gateRing.material, base: 0.7, speed: 0.5 + i * 0.3, phase: i * 0.7 });
    }

    // Cloud-corridor banner — soft gold horizontal band high in the scene
    const cloud = new THREE.Mesh(
      new THREE.PlaneGeometry(11, 1.6),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#f6d99b'),
        transparent: true,
        opacity: 0.08,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    cloud.position.set(0, 3.4, -10.0);
    this.group.add(cloud);
    this.worldFx.pulseMats.push({ mat: cloud.material, base: 0.08, speed: 0.3, phase: 0 });

    const rippleMat = new THREE.MeshBasicMaterial({
      color: accent.clone().lerp(new THREE.Color('#d8fbff'), 0.2),
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    for (let i = 0; i < 3; i++) {
      const ripple = new THREE.Mesh(new THREE.TorusGeometry(0.86 + i * 0.48, 0.016, 8, 60), rippleMat.clone());
      ripple.rotation.x = -Math.PI / 2;
      ripple.position.set(0, -0.98, -8.8 - i * 0.55);
      this.group.add(ripple);
      this.worldFx.driftMeshes.push({ mesh: ripple, amp: 0.018 + i * 0.007, speed: 0.55 + i * 0.22, phase: i * 0.9, axis: 'scale' });
      this.worldFx.pulseMats.push({ mat: ripple.material, base: ripple.material.opacity, speed: 0.7 + i * 0.4, phase: i * 0.7 });
    }

    const zigguratMat = new THREE.MeshStandardMaterial({
      color: 0x090f1b,
      emissive: roomColor.clone().multiplyScalar(0.08),
      roughness: 0.86,
      metalness: 0.14
    });
    for (const side of [-1, 1]) {
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.8, 1.3), zigguratMat.clone());
      base.position.set(side * (2.4 + rng() * 1.2), -0.1, -10.2 - rng() * 0.7);
      const mid = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.1, 0.9), zigguratMat.clone());
      mid.position.set(base.position.x + side * 0.08, 1.18, base.position.z + 0.05);
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.75, 0.55), zigguratMat.clone());
      top.position.set(mid.position.x, 2.0, mid.position.z);
      this.group.add(base, mid, top);
      this.worldFx.driftMeshes.push({
        mesh: top,
        baseY: top.position.y,
        amp: 0.02,
        speed: 0.48 + rng() * 0.3,
        phase: rng() * Math.PI * 2
      });
    }

    // Additional standing-out designs for Azure (gate ruins, reefs, energy — crimson density)
    for (let i = 0; i < 7; i++) {
      const reef = new THREE.Mesh(
        new THREE.ConeGeometry(0.35 + rng() * 0.25, 1.1 + rng() * 0.6, 5),
        new THREE.MeshStandardMaterial({ color: 0x05121f, emissive: roomColor.clone().multiplyScalar(0.1), roughness: 0.6, metalness: 0.4 })
      );
      reef.position.set((rng()-0.5)*7.5, -0.85, -5.5 - rng()*6.5);
      reef.rotation.x = (rng()-0.5)*0.4;
      this.group.add(reef);
    }
    // Extra portal energy rings (standing out gate arcs)
    for (let i = 0; i < 4; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.4 + i*0.35, 0.018, 6, 48),
        new THREE.MeshBasicMaterial({ color: '#9fd4ff', transparent: true, opacity: 0.18 + i*0.04, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      ring.rotation.x = -Math.PI/2 + (rng()-0.5)*0.3;
      ring.position.set(0, -0.97, -7.2 - i*0.9);
      this.group.add(ring);
      this.worldFx.pulseMats.push({ mat: ring.material, base: 0.16 + i*0.04, speed: 0.8 + i*0.2, phase: i });
    }

    const dustCount = 70;  // reduced for entry perf
    const positions = new Float32Array(dustCount * 3);
    const state = [];
    for (let i = 0; i < dustCount; i++) {
      const x = (rng() - 0.5) * 11.3;
      const y = -0.6 + rng() * 4.8;
      const z = -1.0 - rng() * 12.0;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      state.push({ drift: 0.001 + rng() * 0.0018, phase: rng() * Math.PI * 2 });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const motes = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        color: new THREE.Color('#f6d99b'),
        size: 0.028,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    this.group.add(motes);
    this.worldFx.dustState = { points: motes, state, axis: 'gold' };

    // Kelp-root biome layer — dense shoreline growths to harden the terrain read.
    for (let i = 0; i < 18; i++) {
      const h = 0.85 + rng() * 1.6;
      const stalk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.018, 0.032, h, 6),
        new THREE.MeshStandardMaterial({
          color: 0x031628,
          emissive: roomColor.clone().multiplyScalar(0.22),
          roughness: 0.52,
          metalness: 0.38
        })
      );
      const side = i % 2 === 0 ? -1 : 1;
      stalk.position.set(side * (1.3 + rng() * 4.5), -0.98 + h / 2, -2.6 - rng() * 8.6);
      this.group.add(stalk);
      this.worldFx.reedSwayers.push({
        mesh: stalk,
        baseTilt: 0,
        phase: rng() * Math.PI * 2,
        speed: 0.35 + rng() * 0.55,
        amp: 0.05 + rng() * 0.08
      });

      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.07 + rng() * 0.05, 10, 10),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color('#d8fbff'),
          transparent: true,
          opacity: 0.65,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      bulb.position.set(stalk.position.x, stalk.position.y + h / 2 - 0.06, stalk.position.z);
      this.group.add(bulb);
      this.worldFx.pulseMats.push({ mat: bulb.material, base: 0.58, speed: 0.75 + rng() * 0.5, phase: rng() * Math.PI * 2 });
    }
  }

  buildGlassEnvironment(accent, roomColor, rng) {
    // Violet mirror floor — purple sheen over the base reflective floor
    const mirror = new THREE.Mesh(
      new THREE.PlaneGeometry(13.2, 18.2),
      new THREE.MeshStandardMaterial({
        color: 0x0d0820,
        roughness: 0.08,
        metalness: 0.94,
        emissive: roomColor.clone().multiplyScalar(0.15),
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1
      })
    );
    mirror.rotation.x = -Math.PI / 2;
    mirror.position.set(0, -0.992, -2.2);
    this.group.add(mirror);

    // Crystal fracture lines across the mirror floor (denser)
    for (let i = 0; i < 19; i++) {
      const len = 1.4 + rng() * 2.8;
      const frac = new THREE.Mesh(
        new THREE.PlaneGeometry(len, 0.024),
        new THREE.MeshBasicMaterial({
          color: accent,
          transparent: true,
          opacity: 0.42,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      frac.rotation.x = -Math.PI / 2;
      frac.rotation.z = rng() * Math.PI;
      frac.position.set((rng() - 0.5) * 6.5, -0.986, -2.4 - rng() * 8.4);
      this.group.add(frac);
      this.worldFx.pulseMats.push({ mat: frac.material, base: 0.32, speed: 0.7 + rng() * 0.8, phase: rng() * Math.PI * 2 });
    }

    // Tall prism towers in the back — vertical glass spires (denser, taller — Crimson density)
    for (let i = 0; i < 18; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const tower = new THREE.Mesh(
        new THREE.ConeGeometry(0.18 + rng() * 0.20, 2.8 + rng() * 1.8, 4, 1),
        new THREE.MeshStandardMaterial({
          color: 0x140828,
          emissive: roomColor,
          emissiveIntensity: 0.55,
          roughness: 0.10,
          metalness: 0.82,
          transparent: true,
          opacity: 0.92
        })
      );
      tower.position.set(side * (1.0 + rng() * 4.0), 0.4 + rng() * 0.5, -6.5 - rng() * 3.5);
      tower.rotation.y = rng() * Math.PI;
      this.group.add(tower);
      this.worldFx.pulseMats.push({ mat: tower.material, base: 0.55, speed: 0.5 + rng() * 0.4, phase: rng() * Math.PI * 2 });

      // Bright tip bead on every tower
      const tip = new THREE.Mesh(
        new THREE.SphereGeometry(0.07 + rng() * 0.04, 8, 8),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color('#dbc7ff'),
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      tip.position.copy(tower.position);
      tip.position.y += (2.8 + rng() * 1.8) / 2;
      this.group.add(tip);
      this.worldFx.pulseMats.push({ mat: tip.material, base: 0.7, speed: 0.9 + rng() * 0.6, phase: rng() * Math.PI * 2 });
    }

    const shardMat = new THREE.MeshStandardMaterial({
      color: 0x1c0f2e,
      emissive: roomColor.clone().multiplyScalar(0.15),
      roughness: 0.12,
      metalness: 0.72,
      transparent: true,
      opacity: 0.85
    });
    for (let i = 0; i < 22; i++) {
      const geoType = i % 2 === 0 ? new THREE.OctahedronGeometry(0.17 + rng() * 0.35, 0) : new THREE.TetrahedronGeometry(0.22 + rng() * 0.28, 0);
      const shard = new THREE.Mesh(geoType, shardMat.clone());
      const ring = 2.0 + rng() * 3.8;
      const ang = rng() * Math.PI * 2;
      shard.position.set(Math.cos(ang) * ring, -0.1 + rng() * 3.2, -6.0 - rng() * 5.0);
      shard.rotation.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI);
      this.group.add(shard);
      this.worldFx.driftMeshes.push({
        mesh: shard,
        baseY: shard.position.y,
        amp: 0.02 + rng() * 0.03,
        speed: 0.45 + rng() * 0.9,
        phase: rng() * Math.PI * 2,
        rotX: (rng() - 0.5) * 0.012,
        rotY: (rng() - 0.5) * 0.018
      });
    }

    for (let i = 0; i < 5; i++) {
      const band = new THREE.Mesh(
        new THREE.PlaneGeometry(8.5 - i * 1.1, 0.032),
        new THREE.MeshBasicMaterial({
          color: accent,
          transparent: true,
          opacity: 0.12 + i * 0.03,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      band.position.set(0, 0.15 + i * 0.56, -7.8 - i * 0.45);
      band.rotation.y = (i % 2 === 0 ? 1 : -1) * 0.18;
      this.group.add(band);
      this.worldFx.shimmerBands.push({ mesh: band, speed: 0.55 + i * 0.2, phase: i * 0.9 });
      this.worldFx.pulseMats.push({ mat: band.material, base: band.material.opacity, speed: 0.9 + i * 0.2, phase: i * 0.6 });
    }

    // Mirror-petal biome layer — floor crystals that read as flora analogs.
    for (let i = 0; i < 16; i++) {
      const petal = new THREE.Mesh(
        new THREE.CircleGeometry(0.12 + rng() * 0.22, 6),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color('#cdaeff'),
          transparent: true,
          opacity: 0.42,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      petal.rotation.x = -Math.PI / 2;
      petal.rotation.z = rng() * Math.PI;
      petal.position.set((rng() - 0.5) * 8.8, -0.985, -2.2 - rng() * 9.2);
      this.group.add(petal);
      this.worldFx.pulseMats.push({ mat: petal.material, base: 0.34, speed: 0.65 + rng() * 0.45, phase: rng() * Math.PI * 2 });
    }
  }

  buildStaticEnvironment(accent, roomAccent, staticMap, rng) {
    // Violet wire-root network on the floor — pulsing data conduits (denser)
    for (let i = 0; i < 36; i++) {
      const len = 1.4 + rng() * 2.6;
      const wire = new THREE.Mesh(
        new THREE.PlaneGeometry(len, 0.02),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color('#a98aff'),
          transparent: true,
          opacity: 0.5,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      wire.rotation.x = -Math.PI / 2;
      wire.rotation.z = rng() * Math.PI;
      wire.position.set((rng() - 0.5) * 7.2, -0.985, -2.0 - rng() * 9.0);
      this.group.add(wire);
      this.worldFx.pulseMats.push({ mat: wire.material, base: 0.35, speed: 1.8 + rng() * 1.6, phase: rng() * Math.PI * 2 });
    }

    // Pulse craters — concentric ring discs on the floor (more, more visible)
    for (let i = 0; i < 7; i++) {
      const cx = (rng() - 0.5) * 6.5;
      const cz = -3.5 - rng() * 6.0;
      for (let r = 0; r < 3; r++) {
        const radius = 0.4 + r * 0.32;
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(radius - 0.025, radius, 32),
          new THREE.MeshBasicMaterial({
            color: roomAccent,
            transparent: true,
            opacity: 0.4 - r * 0.08,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide
          })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(cx, -0.984, cz);
        this.group.add(ring);
        this.worldFx.pulseMats.push({ mat: ring.material, base: 0.3 - r * 0.06, speed: 1.2 + r * 0.4, phase: i + r * 0.6 });
      }
    }

    // Glitch terrain lines — angled wall scars (denser)
    for (let i = 0; i < 16; i++) {
      const scar = new THREE.Mesh(
        new THREE.PlaneGeometry(0.018, 1.6 + rng() * 1.4),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color('#c89aff'),
          transparent: true,
          opacity: 0.4,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      scar.position.set((rng() - 0.5) * 10, 1.2 + rng() * 1.6, -3.0 - rng() * 6.5);
      scar.rotation.z = (rng() - 0.5) * 0.6;
      this.group.add(scar);
      this.worldFx.pulseMats.push({ mat: scar.material, base: 0.28, speed: 2.2 + rng() * 1.6, phase: rng() * Math.PI * 2 });
    }

    const pylonMat = new THREE.MeshStandardMaterial({
      color: 0x080b12,
      emissive: roomAccent.clone().multiplyScalar(0.08),
      roughness: 0.92,
      metalness: 0.12
    });
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.7 + i * 0.35, 0.34), pylonMat.clone());
        pylon.position.set(side * (2.0 + i * 1.2), -0.2 + i * 0.1, -4.2 - i * 2.0);
        this.group.add(pylon);
      }
    }

    for (let i = 0; i < 4; i++) {
      const glitchCurtain = new THREE.Mesh(
        new THREE.PlaneGeometry(1.8 + rng() * 1.2, 1.4 + rng() * 1.0),
        new THREE.MeshBasicMaterial({
          map: staticMap,
          transparent: true,
          opacity: 0.18 + rng() * 0.12,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      glitchCurtain.position.set((rng() - 0.5) * 6.2, 1.1 + rng() * 1.8, -4.8 - rng() * 5.3);
      glitchCurtain.rotation.y = (rng() - 0.5) * 0.6;
      this.group.add(glitchCurtain);
      this.worldFx.pulseMats.push({
        mat: glitchCurtain.material,
        base: glitchCurtain.material.opacity,
        speed: 1.4 + rng() * 1.7,
        phase: rng() * Math.PI * 2
      });
    }

    const staticCount = 80;  // reduced for entry perf / lag fix in Dark Static
    const positions = new Float32Array(staticCount * 3);
    const state = [];
    for (let i = 0; i < staticCount; i++) {
      const x = (rng() - 0.5) * 11.0;
      const y = -0.7 + rng() * 4.9;
      const z = -1.0 - rng() * 12.5;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      state.push({ drift: 0.0012 + rng() * 0.0026, phase: rng() * Math.PI * 2 });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const motes = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        color: accent.clone().multiplyScalar(0.85),
        size: 0.024,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    this.group.add(motes);
    this.worldFx.dustState = { points: motes, state, axis: 'static' };

    // Signal monoliths — broken archive towers across the terrain.
    // Additional standing out: more glitch curtains + corrupted drone "nests" (density)
    for (let i = 0; i < 5; i++) {
      const nest = new THREE.Mesh(
        new THREE.SphereGeometry(0.45 + rng()*0.3, 6, 5),
        new THREE.MeshBasicMaterial({ color: 0x0a0812, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      nest.position.set((rng()-0.5)*8, 0.3 + rng()*1.8, -4 - rng()*6);
      this.group.add(nest);
      this.worldFx.pulseMats.push({ mat: nest.material, base: 0.28, speed: 1.2 + rng()*0.5, phase: rng()*9 });
    }
    for (let i = 0; i < 8; i++) {
      const h = 1.1 + rng() * 2.3;
      const monolith = new THREE.Mesh(
        new THREE.BoxGeometry(0.22 + rng() * 0.2, h, 0.22 + rng() * 0.24),
        new THREE.MeshStandardMaterial({
          color: 0x04060f,
          emissive: roomAccent.clone().multiplyScalar(0.14),
          roughness: 0.78,
          metalness: 0.24
        })
      );
      monolith.position.set((rng() - 0.5) * 8.2, -0.9 + h / 2, -2.8 - rng() * 8.8);
      monolith.rotation.y = (rng() - 0.5) * 0.45;
      this.group.add(monolith);
    }
  }

  buildEmeraldEnvironment(accent, roomAccent, rng) {
    const fractureGold = new THREE.Color('#c9a24a');
    const falseBlue = new THREE.Color('#4a9cff');
    this.worldFx.emeraldShards = [];
    this.worldFx.emeraldFog = [];
    this.worldFx.anunnaki = [];
    this.worldFx.falseGate = null;
    this.worldFx.glitchPlanes = [];
    this.worldFx.revealNode = null;
    this.worldFx.crystalFragments = [];

    // Deep mirror basin — unsettling reflective foundation (illusion floor)
    // Reduced to 512 for faster first-entry build (less main-thread hitch / glitching on fresh loads)
    const mirrorTex = createEmeraldMirrorTexture('#28d883', '#c9a24a', 512);
    const basin = new THREE.Mesh(
      new THREE.PlaneGeometry(14.4, 19.6),
      new THREE.MeshStandardMaterial({
        color: 0x010503,
        roughness: 0.22,
        metalness: 0.86,
        map: mirrorTex,
        emissive: roomAccent.clone().multiplyScalar(0.08),
        emissiveIntensity: 0.22,
        transparent: true,
        opacity: 0.94,
        depthWrite: true,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2
      })
    );
    basin.rotation.x = -Math.PI / 2;
    basin.position.set(0, -0.996, -2.6);
    this.group.add(basin);
    this.worldFx.waterMaterial = basin.material; // reuse for scroll hooks if any

    // Upper fracture plate — broken mirror crust with "holes" (gaps read as collapse)
    // Reduced res for faster first-entry construction to reduce glitching/hitching
    const crackTex = createCrackTexture('#3effaa', 'rgba(70,255,175,0.35)', 512);
    const crust = new THREE.Mesh(
      new THREE.PlaneGeometry(13.8, 18.8),
      new THREE.MeshBasicMaterial({
        map: crackTex,
        color: 0x020a07,
        transparent: true,
        opacity: 0.78,
        blending: THREE.NormalBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1
      })
    );
    crust.rotation.x = -Math.PI / 2;
    crust.position.set(0, -0.987, -2.55);
    this.group.add(crust);
    this.worldFx.crackMaterial = crust.material;

    // Scattered raised mirror shard plates (floating / tilted memory fragments)
    // Reduced count for faster first-entry construction on fresh loads (still reads as broken mirror field)
    for (let i = 0; i < 7; i++) {
      const w = 0.9 + rng() * 2.1;
      const d = 0.6 + rng() * 1.8;
      const shard = new THREE.Mesh(
        new THREE.PlaneGeometry(w, d),
        new THREE.MeshStandardMaterial({
          color: (rng() > 0.72 ? 0x0a1f2a : 0x020f0b),
          roughness: 0.18,
          metalness: 0.94,
          emissive: (rng() > 0.65 ? falseBlue : roomAccent).clone().multiplyScalar(0.12),
          emissiveIntensity: 0.18,
          transparent: true,
          opacity: 0.82 + rng() * 0.12,
          side: THREE.DoubleSide
        })
      );
      shard.rotation.x = -Math.PI / 2 + (rng() - 0.5) * 0.9;
      shard.rotation.y = (rng() - 0.5) * 1.8;
      shard.rotation.z = (rng() - 0.5) * 0.6;
      shard.position.set(
        (rng() - 0.5) * 11.2,
        -0.82 + rng() * 0.9,
        -2.8 - rng() * 9.5
      );
      this.group.add(shard);
      const isFalse = rng() > 0.58;
      this.worldFx.emeraldShards.push({
        mesh: shard,
        baseY: shard.position.y,
        amp: 0.012 + rng() * 0.022,
        speed: 0.22 + rng() * 0.38,
        phase: rng() * Math.PI * 2,
        rotX: (rng() - 0.5) * 0.0008,
        rotY: (rng() - 0.5) * 0.0016 + (isFalse ? 0.0006 : 0),
        rotZ: (rng() - 0.5) * 0.0009,
        isFalse,
        collapse: 0 // 0 normal, >0 collapsing
      });
    }

    // Emerald pressure fog layers — multi-depth interruption veils (trimmed for first-load perf)
    for (let i = 0; i < 4; i++) {
      const fw = 11 + i * 1.8;
      const fh = 7.5 + i * 0.6;
      const veil = new THREE.Mesh(
        new THREE.PlaneGeometry(fw, fh),
        new THREE.MeshBasicMaterial({
          color: (i % 3 === 0 ? fractureGold : accent),
          transparent: true,
          opacity: 0.022 + i * 0.008,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide
        })
      );
      veil.rotation.set(
        -0.65 + (rng() - 0.5) * 0.5,
        (rng() - 0.5) * 0.65,
        (rng() - 0.5) * 0.25
      );
      veil.position.set(
        (rng() - 0.5) * 7.5,
        1.8 + i * 0.55,
        -5.5 - i * 1.6 - rng() * 1.2
      );
      this.group.add(veil);
      this.worldFx.emeraldFog.push({
        mesh: veil,
        scroll: 0.0006 * (i + 1) * (rng() > 0.5 ? 1 : -1),
        phase: rng() * Math.PI * 2,
        baseOp: veil.material.opacity
      });
      // occasional glyph overlay on fog
      if (i % 2 === 1) {
        const glyphTex = createGlyphSignalTexture('#3effa6', 256);
        const glyphPlane = new THREE.Mesh(
          new THREE.PlaneGeometry(fw * 0.7, fh * 0.7),
          new THREE.MeshBasicMaterial({
            map: glyphTex,
            transparent: true,
            opacity: 0.07,
            blending: THREE.AdditiveBlending,
            depthWrite: false
          })
        );
        glyphPlane.position.copy(veil.position);
        glyphPlane.rotation.copy(veil.rotation);
        glyphPlane.position.y += 0.1;
        this.group.add(glyphPlane);
        this.worldFx.emeraldFog.push({ mesh: glyphPlane, scroll: 0.0003, phase: rng() * 9, baseOp: 0.07 });
      }
    }

    // Emerald-gold Anunnaki architectural echoes (broken relic fragments) — reduced for entry perf
    for (let i = 0; i < 3; i++) {
      const baseX = (rng() - 0.5) * 9.8;
      const baseZ = -4.2 - rng() * 7.5;
      const h = 1.1 + rng() * 1.6;
      // stepped plinth
      const p1 = new THREE.Mesh(
        new THREE.BoxGeometry(1.8 + rng() * 1.1, 0.18, 1.2 + rng() * 0.7),
        new THREE.MeshStandardMaterial({ color: 0x020b08, roughness: 0.7, metalness: 0.35, emissive: fractureGold.clone().multiplyScalar(0.06) })
      );
      p1.position.set(baseX, -0.85, baseZ);
      this.group.add(p1);
      this.worldFx.anunnaki.push({ mesh: p1, bob: 0.004 + rng() * 0.003, phase: rng() * 9 });

      const p2 = new THREE.Mesh(
        new THREE.BoxGeometry(1.2, 0.14, 0.9),
        new THREE.MeshStandardMaterial({ color: 0x01130d, roughness: 0.6, metalness: 0.5, emissive: fractureGold.clone().multiplyScalar(0.09) })
      );
      p2.position.set(baseX + (rng() - 0.5) * 0.3, -0.85 + 0.22, baseZ + (rng() - 0.5) * 0.2);
      this.group.add(p2);
      this.worldFx.anunnaki.push({ mesh: p2, bob: 0.003, phase: rng() * 7 });

      // vertical echo obelisk slice
      const ob = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, h, 0.18),
        new THREE.MeshStandardMaterial({ color: 0x010a07, roughness: 0.55, metalness: 0.62, emissive: roomAccent.clone().multiplyScalar(0.1) })
      );
      ob.position.set(baseX + (rng() - 0.5) * 0.8, -0.85 + h / 2 + 0.1, baseZ);
      this.group.add(ob);
      this.worldFx.anunnaki.push({ mesh: ob, bob: 0.0025, phase: rng() * 11 });

      // gold inlay strips (thin emissive)
      const inlay = new THREE.Mesh(
        new THREE.BoxGeometry(0.26, 0.04, 1.0),
        new THREE.MeshBasicMaterial({ color: fractureGold, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending })
      );
      inlay.position.set(baseX, -0.85 + h * 0.6, baseZ + 0.02);
      this.group.add(inlay);
      this.worldFx.pulseMats.push({ mat: inlay.material, base: 0.42, speed: 0.7 + rng() * 0.4, phase: rng() * 6 });
    }

    // Unstable reflection / false gate (warped portal that feels like a lie)
    const gateW = 2.8, gateH = 4.6;
    const gateTex = createEmeraldMirrorTexture('#3effa6', '#a8d4ff', 512);
    const gate = new THREE.Mesh(
      new THREE.PlaneGeometry(gateW, gateH),
      new THREE.MeshStandardMaterial({
        color: 0x020c0a,
        roughness: 0.12,
        metalness: 0.96,
        map: gateTex,
        emissive: falseBlue.clone().multiplyScalar(0.08),
        emissiveIntensity: 0.16,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide
      })
    );
    gate.rotation.y = (rng() - 0.5) * 0.7 + 0.2;
    gate.position.set(3.8 + rng() * 1.6, 1.1, -8.8 - rng() * 1.5);
    this.group.add(gate);
    this.worldFx.falseGate = gate;

    // Unstable rings around the false gate
    const ringMat = new THREE.MeshBasicMaterial({ color: '#c9a24a', transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const ring1 = new THREE.Mesh(new THREE.RingGeometry(1.35, 1.52, 48), ringMat);
    ring1.rotation.y = gate.rotation.y;
    ring1.position.copy(gate.position);
    ring1.position.z += 0.03;
    this.group.add(ring1);
    this.worldFx.pulseMats.push({ mat: ring1.material, base: 0.22, speed: 1.1, phase: 1.2 });

    const ring2 = new THREE.Mesh(new THREE.RingGeometry(1.6, 1.72, 48), new THREE.MeshBasicMaterial({ color: '#5dffc0', transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    ring2.rotation.y = gate.rotation.y;
    ring2.position.copy(gate.position);
    ring2.position.z += 0.06;
    this.group.add(ring2);
    this.worldFx.pulseMats.push({ mat: ring2.material, base: 0.12, speed: 0.6, phase: 3.8 });

    // Glyph signal inlays on floor + walls (hidden patterns that pulse)
    const glyphTex = createGlyphSignalTexture('#8dffbf', 512);
    for (let i = 0; i < 4; i++) {
      const gPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(2.8 + rng() * 1.6, 1.6 + rng() * 0.9),
        new THREE.MeshBasicMaterial({ map: glyphTex, transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      gPlane.rotation.x = -Math.PI / 2 + (rng() - 0.5) * 0.3;
      gPlane.rotation.z = (rng() - 0.5) * 1.6;
      gPlane.position.set((rng() - 0.5) * 8.5, -0.978, -3.5 - rng() * 7.2);
      this.group.add(gPlane);
      this.worldFx.pulseMats.push({ mat: gPlane.material, base: 0.07, speed: 0.55 + rng() * 0.6, phase: rng() * 9 });
    }

    // Floating crystal / memory fragments (small, high mirror, slow tumble) — reduced count
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x0a2a22,
      roughness: 0.08,
      metalness: 0.98,
      emissive: accent.clone().multiplyScalar(0.25),
      emissiveIntensity: 0.3
    });
    for (let i = 0; i < 10; i++) {
      const geo = rng() > 0.5 ? new THREE.OctahedronGeometry(0.07 + rng() * 0.09, 0) : new THREE.IcosahedronGeometry(0.06 + rng() * 0.07, 0);
      const cry = new THREE.Mesh(geo, crystalMat.clone());
      cry.position.set((rng() - 0.5) * 10.5, 0.4 + rng() * 2.8, -3.5 - rng() * 8.8);
      cry.rotation.set(rng() * 9, rng() * 9, rng() * 9);
      this.group.add(cry);
      this.worldFx.crystalFragments.push({
        mesh: cry,
        baseY: cry.position.y,
        amp: 0.018 + rng() * 0.022,
        speed: 0.3 + rng() * 0.55,
        phase: rng() * Math.PI * 2,
        rotSpeed: { x: (rng() - 0.5) * 0.0018, y: (rng() - 0.5) * 0.0024, z: (rng() - 0.5) * 0.0012 }
      });
    }

    // Glitch interruption planes (subtle, flash to break serenity)
    const glitchTex = createGlitchInterruptionTexture(128);
    for (let i = 0; i < 3; i++) {
      const gp = new THREE.Mesh(
        new THREE.PlaneGeometry(8 + rng() * 6, 3 + rng() * 2),
        new THREE.MeshBasicMaterial({
          map: glitchTex,
          transparent: true,
          opacity: 0.0,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      gp.rotation.set((rng() - 0.5) * 0.8, (rng() - 0.5) * 1.2, (rng() - 0.5) * 0.4);
      gp.position.set((rng() - 0.5) * 7, 1.4 + rng() * 1.5, -4 - rng() * 5);
      this.group.add(gp);
      this.worldFx.glitchPlanes.push({
        mesh: gp,
        nextFlash: 2.0 + rng() * 6.0,
        flashDur: 0.04 + rng() * 0.06,
        flashTimer: 0,
        baseX: gp.position.x,
        baseY: gp.position.y,
        baseZ: gp.position.z,
        jitter: 0.8 + rng() * 0.6
      });
    }

    // Reveal energy node — subtle "this was never Azure" correction focus
    const nodeCore = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.22, 1),
      new THREE.MeshBasicMaterial({ color: '#e8fff5', transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending })
    );
    nodeCore.position.set(-0.8 + rng() * 1.6, 0.6, -6.2);
    this.group.add(nodeCore);
    this.worldFx.revealNode = { core: nodeCore, phase: rng() * 20, satellites: [] };

    // orbiting correction shards around the node
    for (let s = 0; s < 5; s++) {
      const sat = new THREE.Mesh(
        new THREE.PlaneGeometry(0.12, 0.04),
        new THREE.MeshBasicMaterial({ color: fractureGold, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending })
      );
      sat.position.copy(nodeCore.position);
      this.group.add(sat);
      this.worldFx.revealNode.satellites.push({
        mesh: sat,
        radius: 0.55 + rng() * 0.35,
        speed: 0.6 + rng() * 0.8,
        phase: (s / 5) * Math.PI * 2 + rng() * 0.5,
        tilt: (rng() - 0.5) * 0.8
      });
    }

    // Legacy-ish root echoes + illusion pillars (kept light, rethemed)
    const rootMat = new THREE.MeshStandardMaterial({
      color: 0x010905,
      emissive: roomAccent.clone().multiplyScalar(0.14),
      roughness: 0.82,
      metalness: 0.22
    });
    for (let i = 0; i < 4; i++) {
      const root = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05 + rng() * 0.04, 0.09 + rng() * 0.06, 1.6 + rng() * 1.8, 5),
        rootMat.clone()
      );
      const side = i % 2 === 0 ? -1 : 1;
      root.position.set(side * (2.2 + rng() * 3.8), 0.05 + rng() * 0.4, -3.8 - rng() * 7.5);
      root.rotation.z = (rng() - 0.5) * 0.55;
      this.group.add(root);
    }

    // Distant false-shore pillars that read wrong (tall, thin, with blue fracture) — trimmed
    for (let i = 0; i < 3; i++) {
      const ph = 2.8 + rng() * 1.6;
      const pillar = new THREE.Mesh(
        new THREE.PlaneGeometry(0.18 + rng() * 0.22, ph),
        new THREE.MeshBasicMaterial({
          color: (rng() > 0.5 ? falseBlue : accent),
          transparent: true,
          opacity: 0.11,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      pillar.position.set((rng() - 0.5) * 9.5, 0.8, -9.8 - rng() * 1.8);
      pillar.rotation.y = (rng() - 0.5) * 0.6;
      this.group.add(pillar);
      this.worldFx.pulseMats.push({ mat: pillar.material, base: 0.09, speed: 0.28 + rng() * 0.3, phase: rng() * 5 });
    }

    // Atmospheric motes + crystal dust (denser, with glitch twinkle feel) — further reduced to minimize entry glitch/freeze on fresh loads
    const moteCount = 90;
    const motePos = new Float32Array(moteCount * 3);
    const moteState = [];
    for (let i = 0; i < moteCount; i++) {
      motePos[i * 3] = (rng() - 0.5) * 11.5;
      motePos[i * 3 + 1] = -0.7 + rng() * 5.2;
      motePos[i * 3 + 2] = -1.6 - rng() * 11.5;
      moteState.push({ drift: 0.0016 + rng() * 0.0038, phase: rng() * Math.PI * 2, twinkle: rng() * 4 });
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    const motes = new THREE.Points(
      moteGeo,
      new THREE.PointsMaterial({
        color: new THREE.Color('#a0ffcf'),
        size: 0.026,
        transparent: true,
        opacity: 0.38,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    this.group.add(motes);
    this.worldFx.dustState = { points: motes, state: moteState, axis: 'emerald' };

    // Extra high crystal dust layer — reduced for entry perf
    const dust2Count = 25;
    const d2pos = new Float32Array(dust2Count * 3);
    const d2state = [];
    for (let i = 0; i < dust2Count; i++) {
      d2pos[i * 3] = (rng() - 0.5) * 9.5;
      d2pos[i * 3 + 1] = 1.2 + rng() * 3.2;
      d2pos[i * 3 + 2] = -4 - rng() * 6;
      d2state.push({ drift: 0.0008 + rng() * 0.0016, phase: rng() * 9 });
    }
    const d2geo = new THREE.BufferGeometry();
    d2geo.setAttribute('position', new THREE.BufferAttribute(d2pos, 3));
    const dust2 = new THREE.Points(d2geo, new THREE.PointsMaterial({
      color: fractureGold,
      size: 0.018,
      transparent: true,
      opacity: 0.32,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    this.group.add(dust2);
    this.worldFx.emeraldDust2 = { points: dust2, state: d2state };

    // Warped cosmic ceiling / pressure cracks inside the sky dome (emerald specific reveal pressure)
    if (this.worldFx.skyMaterial) {
      const ceilingCrack = createCrackTexture('#a8ffcc', 'rgba(80,255,180,0.22)', 512);
      const warpCeil = new THREE.Mesh(
        new THREE.SphereGeometry(19, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.48),
        new THREE.MeshBasicMaterial({
          map: ceilingCrack,
          transparent: true,
          opacity: 0.16,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.BackSide
        })
      );
      warpCeil.position.set(0, 3.5, -3.8);
      warpCeil.rotation.x = -0.35;
      this.group.add(warpCeil);
      this.worldFx.emeraldCeiling = warpCeil;
      this.worldFx.pulseMats.push({ mat: warpCeil.material, base: 0.12, speed: 0.18, phase: 2.4 });
    }

    // Additional standing-out designs (Crimson-density equivalent for illusion world)
    // Memory echo "flowers" — glowing shard blooms on floor/ledges
    for (let i = 0; i < 9; i++) {
      const bloom = new THREE.Mesh(
        new THREE.CircleGeometry(0.18 + rng() * 0.22, 12),
        new THREE.MeshBasicMaterial({ color: new THREE.Color('#9dffb8'), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      bloom.rotation.x = -Math.PI / 2 + (rng() - 0.5) * 0.3;
      bloom.position.set((rng() - 0.5) * 10.5, -0.96 + rng() * 0.08, -2.5 - rng() * 9.2);
      this.group.add(bloom);
      this.worldFx.pulseMats.push({ mat: bloom.material, base: 0.48, speed: 0.9 + rng() * 0.6, phase: rng() * Math.PI * 2 });
    }
    // False shore relic pillars + correction glyphs (more vertical interest)
    for (let i = 0; i < 5; i++) {
      const ph = 1.8 + rng() * 1.4;
      const p = new THREE.Mesh(
        new THREE.PlaneGeometry(0.16 + rng() * 0.12, ph),
        new THREE.MeshBasicMaterial({ color: new THREE.Color('#4a9cff'), transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      p.position.set((rng() - 0.5) * 8.8, 0.6, -3.2 - rng() * 7.5);
      p.rotation.y = (rng() - 0.5) * 0.5;
      this.group.add(p);
      this.worldFx.pulseMats.push({ mat: p.material, base: 0.14, speed: 0.35 + rng() * 0.25, phase: rng() * 7 });
    }

    // Research-inspired: crystal spire towers + extra mirror planes (IMG_6330/1C02/94E8 Emerald concepts)
    for (let i = 0; i < 6; i++) {
      const sp = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.07, 1.6 + rng() * 1.1, 6),
        new THREE.MeshStandardMaterial({ color: 0x02180f, emissive: new THREE.Color('#3aff9a'), emissiveIntensity: 0.55, roughness: 0.3, metalness: 0.6 })
      );
      sp.position.set((rng() - 0.5) * 10, 0.3 + rng() * 1.8, -2.8 - rng() * 8);
      this.group.add(sp);
      this.worldFx.pulseMats.push({ mat: sp.material, base: 0.5, speed: 0.6 + rng() * 0.4, phase: rng() * Math.PI * 2 });
    }
    for (let m = 0; m < 2; m++) {
      const mir = new THREE.Mesh(
        new THREE.PlaneGeometry(2.8 + rng() * 1.4, 2.2 + rng() * 1.0),
        new THREE.MeshStandardMaterial({ color: 0x0a2a22, metalness: 0.95, roughness: 0.05 })
      );
      mir.rotation.x = -Math.PI / 2 + (rng() - 0.5) * 0.2;
      mir.position.set((rng() - 0.5) * 7, -0.98, -4 - rng() * 5);
      this.group.add(mir);
    }

  }

  buildFracturedEnvironment(accent, roomAccent, rng) {
    const shelfMat = new THREE.MeshStandardMaterial({
      color: 0x170d07,
      emissive: roomAccent.clone().multiplyScalar(0.08),
      roughness: 0.82,
      metalness: 0.2
    });
    // Many more shelves at varied heights — the world reads as a shattered plate (denser)
    for (let i = 0; i < 28; i++) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.9 + rng() * 1.8, 0.10 + rng() * 0.18, 0.6 + rng() * 1.0), shelfMat.clone());
      shelf.position.set((rng() - 0.5) * 9.5, -0.4 + rng() * 3.4, -2.8 - rng() * 9.0);
      shelf.rotation.set((rng() - 0.5) * 0.55, (rng() - 0.5) * 1.0, (rng() - 0.5) * 0.6);
      this.group.add(shelf);
      this.worldFx.driftMeshes.push({ mesh: shelf, baseY: shelf.position.y, amp: 0.030 + rng() * 0.022, speed: 0.35 + rng() * 0.45, phase: rng() * Math.PI * 2, rotY: (rng() - 0.5) * 0.003 });

      // Amber rim on a third of the shelves
      if (i % 3 === 0) {
        const rim = new THREE.Mesh(
          new THREE.BoxGeometry(shelf.geometry.parameters.width * 1.02, 0.02, shelf.geometry.parameters.depth * 1.02),
          new THREE.MeshBasicMaterial({
            color: accent,
            transparent: true,
            opacity: 0.55,
            blending: THREE.AdditiveBlending,
            depthWrite: false
          })
        );
        rim.position.copy(shelf.position);
        rim.position.y += shelf.geometry.parameters.height / 2 + 0.012;
        rim.rotation.copy(shelf.rotation);
        this.group.add(rim);
        this.worldFx.pulseMats.push({ mat: rim.material, base: 0.42, speed: 0.6 + rng() * 0.5, phase: rng() * Math.PI * 2 });
      }
    }

    // Ruined arch silhouette in the back — broken doorway frame
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 3.2, 0.24),
        new THREE.MeshStandardMaterial({
          color: 0x0c0703,
          emissive: roomAccent.clone().multiplyScalar(0.12),
          roughness: 0.86,
          metalness: 0.18
        })
      );
      post.position.set(side * 2.4, 0.6, -10.4);
      this.group.add(post);
    }
    const lintel = new THREE.Mesh(
      new THREE.BoxGeometry(5.2, 0.3, 0.3),
      new THREE.MeshStandardMaterial({
        color: 0x0a0602,
        emissive: roomAccent.clone().multiplyScalar(0.12),
        roughness: 0.86,
        metalness: 0.18
      })
    );
    lintel.position.set(0, 2.1, -10.4);
    lintel.rotation.z = 0.04;
    this.group.add(lintel);
    for (let i = 0; i < 5; i++) {
      const bridge = new THREE.Mesh(
        new THREE.PlaneGeometry(5.5 - i * 0.45, 0.026),
        new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      bridge.position.set(0, 0.2 + i * 0.46, -5.0 - i * 1.0);
      bridge.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.18;
      this.group.add(bridge);
      this.worldFx.pulseMats.push({ mat: bridge.material, base: bridge.material.opacity, speed: 0.9 + i * 0.16, phase: i * 0.5 });
    }

    // Fracture haze slashes — gives the broken plate world real depth planes.
    for (let i = 0; i < 6; i++) {
      const haze = new THREE.Mesh(
        new THREE.PlaneGeometry(6.2 - i * 0.6, 0.24),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color('#ffd3a1'),
          transparent: true,
          opacity: 0.07 + i * 0.012,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      haze.position.set(0, -0.35 + i * 0.55, -4.8 - i * 0.95);
      haze.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.09;
      this.group.add(haze);
      this.worldFx.pulseMats.push({ mat: haze.material, base: haze.material.opacity, speed: 0.45 + i * 0.16, phase: i * 0.8 });
    }

    // Additional standing-out: more void bridge chains + gravity split debris (extra density)
    for (let i = 0; i < 4; i++) {
      const chain = new THREE.Mesh(
        new THREE.PlaneGeometry(4.8 - i*0.3, 0.022),
        new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.12 + i*0.03, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      chain.position.set(0.2 + (i%2)*1.5, 0.55 + i*0.32, -6.5 - i*1.2);
      chain.rotation.z = (i%2 ? 0.22 : -0.15);
      this.group.add(chain);
    }
  }

  buildMidnightEnvironment(accent, roomAccent, rng) {
    // Blackwater hunting flats — barely-reflective dark mirror
    const flat = new THREE.Mesh(
      new THREE.PlaneGeometry(13.2, 18.2),
      new THREE.MeshStandardMaterial({
        color: 0x01030a,
        roughness: 0.18,
        metalness: 0.82,
        emissive: roomAccent.clone().multiplyScalar(0.08),
        emissiveMap: createWaterSurfaceTexture('#2e6eb2', 512),
        emissiveIntensity: 0.18,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1
      })
    );
    flat.rotation.x = -Math.PI / 2;
    flat.position.set(0, -0.992, -2.2);
    this.group.add(flat);
    this.worldFx.waterMaterial = flat.material;

    // Denser trunk forest
    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0x01050a,
      emissive: roomAccent.clone().multiplyScalar(0.06),
      roughness: 0.95,
      metalness: 0.04
    });
    for (let i = 0; i < 28; i++) {  // density for design arc
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.05 + rng() * 0.06, 0.09 + rng() * 0.08, 2.2 + rng() * 2.4, 6), trunkMat.clone());
      const side = i % 2 === 0 ? -1 : 1;
      trunk.position.set(side * (1.4 + rng() * 4.2), 0.05 + rng() * 0.9, -2.0 - rng() * 9.6);
      trunk.rotation.z = (rng() - 0.5) * 0.18;
      this.group.add(trunk);

      // Canopy disc on tall trunks
      if (i % 4 === 0) {
        const canopy = new THREE.Mesh(
          new THREE.CircleGeometry(0.6 + rng() * 0.5, 8),
          new THREE.MeshBasicMaterial({
            color: 0x010410,
            transparent: true,
            opacity: 0.62,
            depthWrite: false,
            side: THREE.DoubleSide
          })
        );
        canopy.position.set(trunk.position.x, trunk.position.y + 1.2, trunk.position.z);
        canopy.rotation.x = -Math.PI / 2 + (rng() - 0.5) * 0.3;
        canopy.rotation.z = rng() * Math.PI;
        this.group.add(canopy);
      }
    }

    // Stalker silhouettes — large dark shapes deeper in the woods
    for (let i = 0; i < 5; i++) {
      const stalker = new THREE.Mesh(
        new THREE.PlaneGeometry(0.85, 1.4),
        new THREE.MeshBasicMaterial({ color: 0x010205, transparent: true, opacity: 0.92, depthWrite: false, side: THREE.DoubleSide })
      );
      stalker.position.set((rng() - 0.5) * 7.5, 0.0, -7.5 - rng() * 2.5);
      this.group.add(stalker);

      // Eye pair on each stalker
      for (let e = 0; e < 2; e++) {
        const eye = new THREE.Mesh(
          new THREE.CircleGeometry(0.05, 10),
          new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
        );
        eye.position.set(stalker.position.x + (e === 0 ? -0.08 : 0.08), stalker.position.y + 0.4, stalker.position.z + 0.02);
        this.group.add(eye);
        this.worldFx.pulseMats.push({ mat: eye.material, base: 0.75, speed: 0.4 + rng() * 0.5, phase: rng() * Math.PI * 2 });
      }
    }

    // Scattered eye dots in deeper darkness (denser)
    for (let i = 0; i < 15; i++) {  // reduced for perf
      const eye = new THREE.Mesh(
        new THREE.CircleGeometry(0.04 + rng() * 0.035, 12),
        new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      eye.position.set((rng() - 0.5) * 10.2, 0.4 + rng() * 2.6, -4.0 - rng() * 7.0);
      this.group.add(eye);
      this.worldFx.pulseMats.push({ mat: eye.material, base: eye.material.opacity, speed: 0.55 + rng() * 0.6, phase: rng() * Math.PI * 2 });
    }

    // Ground mist belts — adds depth bands between foreground and forest.
    for (let i = 0; i < 4; i++) {
      const fogBand = new THREE.Mesh(
        new THREE.PlaneGeometry(10.8 - i * 1.2, 0.42 + i * 0.08),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color('#4a7ec6'),
          transparent: true,
          opacity: 0.06 + i * 0.015,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      fogBand.position.set(0, -0.78 + i * 0.28, -4.3 - i * 1.3);
      fogBand.rotation.x = -Math.PI / 2;
      this.group.add(fogBand);
      this.worldFx.pulseMats.push({ mat: fogBand.material, base: fogBand.material.opacity, speed: 0.42 + i * 0.12, phase: i * 0.9 });
    }

    // Additional standing-out designs for Midnight (more silent paw trails, blue-eye hollows, denser mist)
    for (let i = 0; i < 7; i++) {
      const trail = new THREE.Mesh(
        new THREE.PlaneGeometry(3.8 + rng()*1.2, 0.08),
        new THREE.MeshBasicMaterial({ color: 0x02060f, transparent: true, opacity: 0.45, depthWrite: false })
      );
      trail.rotation.x = -Math.PI/2 + (rng()-0.5)*0.15;
      trail.position.set((rng()-0.5)*7, -0.97, -3 - rng()*7);
      this.group.add(trail);
    }
  }

  buildFalseAzureEnvironment(accent, roomAccent, rng) {
    // Perfect water mirror — too clean, too still
    const mirror = new THREE.Mesh(
      new THREE.PlaneGeometry(13.2, 18.2),
      new THREE.MeshStandardMaterial({
        color: 0x021022,
        roughness: 0.03,
        metalness: 0.98,
        emissive: roomAccent.clone().multiplyScalar(0.12),
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1
      })
    );
    mirror.rotation.x = -Math.PI / 2;
    mirror.position.set(0, -0.992, -2.2);
    this.group.add(mirror);

    // Gold-thread vines — luminous horizontal lines weaving across the air
    for (let i = 0; i < 12; i++) {
      const len = 1.6 + rng() * 2.2;
      const vine = new THREE.Mesh(
        new THREE.PlaneGeometry(len, 0.014),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color('#ffe0a6'),
          transparent: true,
          opacity: 0.45,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      vine.position.set((rng() - 0.5) * 8.5, 0.5 + rng() * 2.4, -3.5 - rng() * 6.5);
      vine.rotation.z = (rng() - 0.5) * 0.6;
      vine.rotation.y = (rng() - 0.5) * 0.5;
      this.group.add(vine);
      this.worldFx.pulseMats.push({ mat: vine.material, base: 0.35, speed: 0.6 + rng() * 0.5, phase: rng() * Math.PI * 2 });
    }

    // Tall skyglass colonnade — pristine blue columns (denser for design)
    for (let i = 0; i < 16; i++) {
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const col = new THREE.Mesh(
          new THREE.CylinderGeometry(0.16, 0.16, 2.8, 16),
          new THREE.MeshStandardMaterial({
            color: 0x082238,
            emissive: roomAccent,
            emissiveIntensity: 0.32,
            roughness: 0.12,
            metalness: 0.8,
            transparent: true,
            opacity: 0.78
          })
        );
        col.position.set(side * 2.4, 0.4, -5.5 - i * 1.8);
        this.group.add(col);
        this.worldFx.pulseMats.push({ mat: col.material, base: 0.28, speed: 0.4, phase: i * 0.5 });
      }
    }
    }

    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x061827,
      emissive: roomAccent.clone().multiplyScalar(0.08),
      roughness: 0.18,
      metalness: 0.55,
      transparent: true,
      opacity: 0.74
    });
    for (let i = 0; i < 10; i++) {
      const platform = new THREE.Mesh(new THREE.BoxGeometry(1.2 + rng() * 1.4, 0.08, 0.7 + rng() * 0.9), glassMat.clone());
      platform.position.set((rng() - 0.5) * 8.6, -0.65 + rng() * 2.3, -2.8 - rng() * 8.5);
      platform.rotation.y = (rng() - 0.5) * 0.7;
      this.group.add(platform);
      this.worldFx.driftMeshes.push({ mesh: platform, baseY: platform.position.y, amp: 0.018 + rng() * 0.02, speed: 0.4 + rng() * 0.45, phase: rng() * Math.PI * 2 });
    }
    for (let i = 0; i < 4; i++) {
      const spiral = new THREE.Mesh(
        new THREE.TorusGeometry(0.7 + i * 0.42, 0.014, 8, 56),
        new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      spiral.rotation.x = -Math.PI / 2;
      spiral.position.set(0, -0.97, -7.0 - i * 0.55);
      this.group.add(spiral);
      this.worldFx.driftMeshes.push({ mesh: spiral, amp: 0.015 + i * 0.004, speed: 0.45 + i * 0.16, phase: i * 0.9, axis: 'scale' });
      this.worldFx.pulseMats.push({ mat: spiral.material, base: spiral.material.opacity, speed: 0.7 + i * 0.2, phase: i * 0.4 });
    }

    // Suspended false-biome lantern seeds.
    for (let i = 0; i < 14; i++) {
      const seed = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.08 + rng() * 0.06, 0),
        new THREE.MeshStandardMaterial({
          color: 0x0a2140,
          emissive: new THREE.Color('#ffe0a6'),
          emissiveIntensity: 0.72,
          roughness: 0.16,
          metalness: 0.72,
          transparent: true,
          opacity: 0.85
        })
      );
      seed.position.set((rng() - 0.5) * 8.8, 0.4 + rng() * 2.9, -3.0 - rng() * 7.8);
      this.group.add(seed);
      this.worldFx.driftMeshes.push({
        mesh: seed,
        baseY: seed.position.y,
        amp: 0.02 + rng() * 0.03,
        speed: 0.36 + rng() * 0.42,
        phase: rng() * Math.PI * 2,
        rotY: (rng() - 0.5) * 0.01
      });
    }

    // Additional standing-out: more perfect loop lanterns + cloud gardens (density + unique artificial feel)
    for (let i = 0; i < 6; i++) {
      const lantern = new THREE.Mesh(
        new THREE.SphereGeometry(0.12 + rng()*0.08, 8, 6),
        new THREE.MeshBasicMaterial({ color: 0xffe8a8, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      lantern.position.set((rng()-0.5)*7, 1.6 + rng()*1.2, -4 - rng()*5);
      this.group.add(lantern);
      this.worldFx.pulseMats.push({ mat: lantern.material, base: 0.32, speed: 1.1 + rng()*0.4, phase: rng()*8 });
    }
  }

  update(time, level) {
    /* BOOPS HORROR room degradation (additive hook) */
    let horror = 0;
    if (this.__boopsLayer && typeof this.__boopsLayer.getHorrorLevel === 'function') {
      horror = this.__boopsLayer.getHorrorLevel();
    }
    if (this.worldFx && this.worldFx.crackMaterial) {
      const baseOp = 0.78;
      this.worldFx.crackMaterial.opacity = baseOp + horror * 0.4;
      if (horror > 0.35 && this.worldFx.crackMaterial.map) {
        this.worldFx.crackMaterial.map.offset.x = ((time * 0.018) % 1) * (horror > 0.6 ? -1 : 1);
      }
    }
    // Additional subtle horror: horizon silhouettes get "extra wrong figures" when horror high
    if (this.worldFx.horizonTex && horror > 0.45) {
      // The texture is already there; we can hint at corruption via emissive or just note for future
      // For immediate visual: slightly pulse a "presence"
    }

    // Stronger psychological room horror (model + atmosphere)
    if (horror > 0.3) {
      // Desaturate / wrong hue shift on some room elements
      if (this.worldFx.waterMaterial) {
        const c = this.worldFx.waterMaterial.color;
        c.lerp(new THREE.Color(0x110a0a), horror * 0.08);
      }
      // Dust / motes slow and "watch" (if dustState exists)
      if (this.worldFx.dustState) {
        this.worldFx.dustState.forEach((p, i) => {
          if (p && p.rotation) {
            p.rotation.y += (horror * 0.002) * (i % 2 ? 1 : -1);
          }
        });
      }
    }

    if (this.crimsonVideoFrameMaterial) {
      const isLive = this.activeInteractionId === 'crimson-video';
      this.crimsonVideoFrameMaterial.emissiveIntensity = (isLive ? 0.84 : 0.28) + Math.sin(time * 1.2) * 0.05 + level * 0.08;
    }
    if (this.crimsonVideoGlowMaterial) {
      const isLive = this.activeInteractionId === 'crimson-video';
      this.crimsonVideoGlowMaterial.opacity = clamp01((isLive ? 0.38 : 0.16) + Math.sin(time * 1.4) * 0.04 + level * 0.1);
    }
    if (this.crimsonVideoStandbyMaterial && this.activeInteractionId !== 'crimson-video') {
      this.crimsonVideoStandbyMaterial.opacity = clamp01(0.18 + Math.sin(time * 1.05) * 0.05 + level * 0.08);
    }

    // Sky / ozone shell pulse
    if (this.worldFx.skyMaterial) {
      this.worldFx.skyMaterial.uniforms.pulse.value = 0.35 + level * 0.65 + Math.sin(time * 0.4) * 0.06;
      this.worldFx.skyMaterial.uniforms.time.value = time;
    }
    if (this.worldFx.horizonTex) {
      this.worldFx.horizonTex.offset.x = Math.sin(time * 0.03) * 0.008;
    }

    // Portal animation
    this.portalCore.rotation.y += 0.005 + level * 0.012;
    this.portalCore.rotation.x += 0.002 + level * 0.004;
    this.portalRing.rotation.z += 0.004 + level * 0.009;
    this.portalRing2.rotation.z -= 0.006 + level * 0.011;   // counter-rotate
    this.portalGlow.material.opacity = 0.18 + level * 0.18 + Math.sin(time * 0.9) * 0.045;
    this.portalRing.material.emissiveIntensity = 0.55 + level * 0.7 + Math.sin(time * 1.2) * 0.08;
    this.portalRing2.material.opacity = 0.28 + level * 0.22 + Math.sin(time * 1.5) * 0.06;

    // Energy intake — particles spiral inward, reset to the outer rim at the core
    const ip = this.portalIntake.geometry.attributes.position;
    const pc = this.portalGlow.position;
    for (let i = 0; i < this.intake.length; i++) {
      const p = this.intake[i];
      p.radius -= p.speed * (1 + level * 1.6);
      p.angle  += p.spin;
      if (p.radius < 0.22) p.radius = p.reset;
      const conv = p.radius / p.reset;            // 1 at rim → 0 at core
      ip.setXYZ(i,
        pc.x + Math.cos(p.angle) * p.radius,
        pc.y + Math.sin(p.angle) * p.radius,
        pc.z + p.zoff * conv                       // converge in z as it's pulled in
      );
    }
    ip.needsUpdate = true;
    this.portalIntake.material.opacity = 0.55 + level * 0.4;
    this.portalShaft.material.opacity  = 0.035 + level * 0.05 + Math.sin(time * 0.7) * 0.012;

    // Lighting flicker
    this.keyLight.intensity   = 12 + Math.sin(time * 0.7) * 1.0  + level * 4.2;
    this.hallLight.intensity  =  6 + Math.cos(time * 1.1) * 0.55 + level * 2.8;
    this.floorLight.intensity =  2.6 + level * 2.6 + Math.sin(time * 1.8) * 0.3;
    if (this.horizonLight) {
      this.horizonLight.intensity = 4.0 + level * 2.8 + Math.sin(time * 0.55) * 0.4;
    }

    // Ceiling lines
    this.ceilingLine.material.opacity = 0.26 + level * 0.22;
    this.ceilingLine2.material.opacity = 0.16 + level * 0.18;

    // Room dust rises slowly, resets when it escapes the ceiling
    const dp = this.roomDust.geometry.attributes.position;
    for (let i = 0; i < dp.count; i++) {
      let y = dp.getY(i) + 0.0018 + level * 0.002;
      let x = dp.getX(i) + Math.sin(time * 0.12 + i * 0.31) * 0.001;
      if (y > 4.5) y = -0.8;
      dp.setXY(i, x, y);
    }
    dp.needsUpdate = true;
    this.roomDust.material.opacity = 0.2 + level * 0.15;

    // World-specific pulse layers
    for (let i = 0; i < this.worldFx.pulseMats.length; i++) {
      const p = this.worldFx.pulseMats[i];
      p.mat.opacity = clamp01(p.base + Math.sin(time * p.speed + p.phase) * 0.05 + level * 0.08);
    }

    // Floating structures / rings / shards
    for (let i = 0; i < this.worldFx.driftMeshes.length; i++) {
      const d = this.worldFx.driftMeshes[i];
      if (d.axis === 'scale') {
        const s = 1 + Math.sin(time * d.speed + d.phase) * d.amp;
        d.mesh.scale.setScalar(s);
      } else {
        d.mesh.position.y = d.baseY + Math.sin(time * d.speed + d.phase) * d.amp;
      }
      if (d.rotX) d.mesh.rotation.x += d.rotX + level * 0.0018;
      if (d.rotY) d.mesh.rotation.y += d.rotY + level * 0.0022;
    }

    // Crimson ember convection
    if (this.worldFx.emberState) {
      const ep = this.worldFx.emberState.points.geometry.attributes.position;
      for (let i = 0; i < ep.count; i++) {
        const info = this.worldFx.emberState.state[i];
        let y = ep.getY(i) + info.rise * (1 + level * 1.9);
        let x = ep.getX(i) + Math.sin(time * 1.1 + info.phase + i * 0.03) * info.sway;
        if (y > 3.4) {
          y = -0.95;
          x = (Math.sin(i * 7.91 + time * 0.2) * 0.5) * 10.4;
        }
        ep.setXY(i, x, y);
      }
      ep.needsUpdate = true;
      this.worldFx.emberState.points.material.opacity = clamp01(0.58 + level * 0.35);
    }

    // Azure gold dust / Dark static motes
    if (this.worldFx.dustState) {
      const sd = this.worldFx.dustState;
      const sp = sd.points.geometry.attributes.position;
      for (let i = 0; i < sp.count; i++) {
        const info = sd.state[i];
        const drift = info.drift * (1 + level * 0.8);
        let x = sp.getX(i) + Math.cos(time * 0.55 + info.phase + i * 0.01) * drift;
        let y = sp.getY(i) + Math.sin(time * 0.44 + info.phase) * drift * 0.6;
        if (x > 5.8) x = -5.8;
        if (x < -5.8) x = 5.8;
        if (y > 4.4) y = -0.7;
        if (y < -0.7) y = 4.4;
        sp.setXY(i, x, y);
      }
      sp.needsUpdate = true;
      const base = sd.axis === 'gold' ? 0.52 : sd.axis === 'emerald' ? 0.42 : 0.34;
      sd.points.material.opacity = clamp01(base + level * 0.25);
    }

    // Glass shimmer bands
    for (let i = 0; i < this.worldFx.shimmerBands.length; i++) {
      const s = this.worldFx.shimmerBands[i];
      s.mesh.position.x = Math.sin(time * s.speed + s.phase) * 0.7;
    }

    // Azure surface motion
    if (this.waterPlane) {
      this.waterPlane.material.emissiveIntensity = 0.25 + Math.sin(time * 0.5) * 0.05 + level * 0.16;
      this.waterPlane.material.opacity = clamp01(0.3 + Math.sin(time * 0.4) * 0.02 + level * 0.08);
    }

    // Crimson floating orbs — slow bob + lateral drift
    if (this.worldFx.orbField) {
      for (let i = 0; i < this.worldFx.orbField.length; i++) {
        const o = this.worldFx.orbField[i];
        o.mesh.position.y = o.baseY + Math.sin(time * o.speed + o.phase) * o.amp;
        o.mesh.position.x = o.baseX + Math.cos(time * o.speed * 0.6 + o.phase) * o.bobX;
        o.mesh.material.opacity = clamp01(0.55 + Math.sin(time * 1.2 + o.phase) * 0.15 + level * 0.18);
      }
    }

    // Crimson water — emissive map scroll + intensity pulse
    if (this.worldFx.waterMaterial?.emissiveMap) {
      this.worldFx.waterMaterial.emissiveMap.offset.x = time * 0.018;
      this.worldFx.waterMaterial.emissiveMap.offset.y = time * 0.012;
      const waterBase = this.world.id === 'emerald-void' ? 0.34 : 0.28;
      const waterPulse = this.world.id === 'emerald-void' ? 0.42 : 0.32;
      this.worldFx.waterMaterial.emissiveIntensity = waterBase + level * waterPulse + Math.sin(time * 0.7) * 0.05;
    }

    // Fracture overlays — additive pulse with the active world signal
    if (this.worldFx.crackMaterial) {
      const crackBase = this.world.id === 'emerald-void' ? 0.48 : 0.6;
      const crackPulse = this.world.id === 'emerald-void' ? 0.24 : 0.32;
      this.worldFx.crackMaterial.opacity = clamp01(crackBase + level * crackPulse + Math.sin(time * 0.9) * 0.06);
      if (this.worldFx.crackMaterial.map) {
        this.worldFx.crackMaterial.map.wrapS = THREE.RepeatWrapping;
        this.worldFx.crackMaterial.map.wrapT = THREE.RepeatWrapping;
        this.worldFx.crackMaterial.map.offset.x = this.world.id === 'emerald-void' ? time * 0.004 : time * 0.006;
        this.worldFx.crackMaterial.map.offset.y = Math.sin(time * 0.2) * (this.world.id === 'emerald-void' ? 0.005 : 0.003);
      }
    }

    // Reed sway (Crimson + any other world that uses them)
    for (let i = 0; i < this.worldFx.reedSwayers.length; i++) {
      const r = this.worldFx.reedSwayers[i];
      r.mesh.rotation.z = r.baseTilt + Math.sin(time * r.speed + r.phase) * r.amp * (1 + level * 0.8);
      r.mesh.rotation.x = Math.cos(time * r.speed * 0.7 + r.phase) * r.amp * 0.4;
    }

    // ── Emerald Void specific: illusion fracture, memory shards, fog, glitch, reveal ──
    if (this.world.id === 'emerald-void') {
      // Floating memory shards — slow drift + rotation + occasional collapse twitch
      if (this.worldFx.emeraldShards) {
        for (let i = 0; i < this.worldFx.emeraldShards.length; i++) {
          const s = this.worldFx.emeraldShards[i];
          const t = time * s.speed + s.phase;
          s.mesh.position.y = s.baseY + Math.sin(t) * s.amp + (s.collapse > 0 ? s.collapse * -0.6 : 0);
          if (s.rotX) s.mesh.rotation.x += s.rotX + level * 0.0009;
          if (s.rotY) s.mesh.rotation.y += s.rotY + level * 0.0014;
          if (s.rotZ) s.mesh.rotation.z += s.rotZ;
          // subtle false-blue flicker on "was Azure" shards
          if (s.isFalse && s.mesh.material.emissive) {
            const flick = Math.sin(time * 3.2 + i) * 0.5 + 0.5;
            s.mesh.material.emissiveIntensity = 0.12 + flick * 0.09 + level * 0.06;
          }
          // rare collapse interrupt (reality correcting)
          if (s.collapse > 0) {
            s.collapse = Math.max(0, s.collapse - 0.018);
            if (Math.random() < 0.06) s.mesh.rotation.y += (Math.random() - 0.5) * 0.3;
          } else if (Math.random() < 0.0008) {
            s.collapse = 0.6 + Math.random() * 0.8; // start a twitch
          }
        }
      }

      // Fog veils — slow scroll + gentle opacity breathe (pressure)
      if (this.worldFx.emeraldFog) {
        for (let i = 0; i < this.worldFx.emeraldFog.length; i++) {
          const f = this.worldFx.emeraldFog[i];
          if (f.mesh && f.mesh.material) {
            f.mesh.position.x += Math.sin(time * 0.1 + f.phase) * 0.0006 + (f.scroll || 0);
            const breath = Math.sin(time * 0.4 + f.phase * 1.3) * 0.012 + level * 0.02;
            f.mesh.material.opacity = clamp01((f.baseOp || 0.05) + breath);
            if (f.mesh.material.map) {
              f.mesh.material.map.offset.x = (time * (f.scroll || 0.0004)) % 1;
            }
          }
        }
      }

      // Anunnaki relic bob + faint gold pulse
      if (this.worldFx.anunnaki) {
        for (let i = 0; i < this.worldFx.anunnaki.length; i++) {
          const a = this.worldFx.anunnaki[i];
          if (a.mesh) {
            a.mesh.position.y = a.mesh.position.y + Math.sin(time * 0.7 + a.phase) * (a.bob || 0.003);
            if (a.mesh.material && a.mesh.material.emissive) {
              const g = 0.06 + Math.sin(time * 1.1 + a.phase) * 0.025 + level * 0.03;
              a.mesh.material.emissiveIntensity = Math.max(0.02, g);
            }
          }
        }
      }

      // False gate unstable warp + ring pulse (already some via pulseMats, add extra)
      if (this.worldFx.falseGate && this.worldFx.falseGate.material) {
        const g = this.worldFx.falseGate;
        g.rotation.y += 0.0003 + level * 0.0006;
        // slight UV drift on mirror for "unstable reflection"
        if (g.material.map) {
          g.material.map.offset.x = Math.sin(time * 0.07) * 0.004;
          g.material.map.offset.y = Math.cos(time * 0.05) * 0.0025;
        }
        g.material.emissiveIntensity = 0.14 + Math.sin(time * 2.1) * 0.06 + level * 0.09;
      }

      // Glitch interruption flashes (timed, short, spatial jitter)
      if (this.worldFx.glitchPlanes) {
        for (let i = 0; i < this.worldFx.glitchPlanes.length; i++) {
          const gl = this.worldFx.glitchPlanes[i];
          gl.flashTimer = Math.max(0, gl.flashTimer - 0.016);
          if (gl.flashTimer <= 0 && time > gl.nextFlash) {
            gl.flashTimer = gl.flashDur;
            gl.nextFlash = time + 1.8 + Math.random() * 5.5;
            // random spatial pop
            gl.mesh.position.x = gl.baseX + (Math.random() - 0.5) * gl.jitter;
            gl.mesh.position.y = gl.baseY + (Math.random() - 0.5) * gl.jitter * 0.6;
            gl.mesh.position.z = gl.baseZ + (Math.random() - 0.5) * 0.4;
          }
          if (gl.flashTimer > 0) {
            const t = gl.flashTimer / gl.flashDur;
            gl.mesh.material.opacity = 0.65 * (1 - (1 - t) * (1 - t));
            gl.mesh.position.x += (Math.random() - 0.5) * 0.03;
          } else {
            gl.mesh.material.opacity = 0.0;
            // return to rest slowly
            gl.mesh.position.x += (gl.baseX - gl.mesh.position.x) * 0.2;
            gl.mesh.position.y += (gl.baseY - gl.mesh.position.y) * 0.2;
          }
        }
      }

      // Reveal node — core pulse + satellites converge / eject (correction moment)
      if (this.worldFx.revealNode) {
        const rn = this.worldFx.revealNode;
        const pulse = 0.55 + Math.sin(time * 1.6 + rn.phase) * 0.35 + level * 0.3;
        if (rn.core && rn.core.material) {
          rn.core.material.opacity = pulse * 0.7;
          rn.core.scale.setScalar(0.7 + pulse * 0.6);
        }
        if (rn.satellites) {
          for (let s = 0; s < rn.satellites.length; s++) {
            const sat = rn.satellites[s];
            const ang = time * sat.speed + sat.phase;
            const r = sat.radius * (0.7 + Math.sin(time * 0.8 + s) * 0.3);
            sat.mesh.position.x = rn.core.position.x + Math.cos(ang) * r;
            sat.mesh.position.y = rn.core.position.y + Math.sin(ang * 0.7 + sat.tilt) * r * 0.6 + Math.sin(time * 2.4 + s) * 0.03;
            sat.mesh.position.z = rn.core.position.z + Math.sin(ang * 0.9) * r * 0.4;
            sat.mesh.rotation.z = ang * 1.2;
            sat.mesh.material.opacity = 0.35 + Math.sin(ang * 3 + s) * 0.2 + level * 0.15;
          }
        }
      }

      // Crystal fragments — individual tumble + twinkle + audio bob
      if (this.worldFx.crystalFragments) {
        for (let i = 0; i < this.worldFx.crystalFragments.length; i++) {
          const c = this.worldFx.crystalFragments[i];
          const t = time * c.speed + c.phase;
          c.mesh.position.y = c.baseY + Math.sin(t) * c.amp;
          c.mesh.rotation.x += c.rotSpeed.x + level * 0.0007;
          c.mesh.rotation.y += c.rotSpeed.y + level * 0.0011;
          c.mesh.rotation.z += c.rotSpeed.z;
          if (c.mesh.material) {
            const tw = 0.22 + Math.sin(t * 2.8 + i) * 0.12 + level * 0.1;
            c.mesh.material.emissiveIntensity = tw;
          }
        }
      }

      // Secondary high dust (gold flecks) — slow rise + horizontal drift
      if (this.worldFx.emeraldDust2) {
        const d2 = this.worldFx.emeraldDust2;
        const p = d2.points.geometry.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const st = d2.state[i];
          let y = p.getY(i) + 0.0009 + level * 0.0016;
          let x = p.getX(i) + Math.cos(time * 0.22 + st.phase + i * 0.02) * st.drift * 2.2;
          let z = p.getZ(i) + Math.sin(time * 0.17 + st.phase) * 0.0006;
          if (y > 4.2) { y = 0.9 + Math.random() * 0.6; x = (Math.random() - 0.5) * 8.5; }
          p.setXYZ(i, x, y, z);
        }
        p.needsUpdate = true;
        d2.points.material.opacity = clamp01(0.26 + level * 0.18 + Math.sin(time * 0.9) * 0.06);
      }

      // Warped ceiling slow twist + pressure pulse
      if (this.worldFx.emeraldCeiling) {
        this.worldFx.emeraldCeiling.rotation.z = Math.sin(time * 0.03) * 0.018;
        this.worldFx.emeraldCeiling.rotation.x = -0.35 + Math.cos(time * 0.05) * 0.01;
      }
    }
  }
}

function makeSeededRng(seedText) {
  let seed = hashText(seedText || 'static-room');
  return () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 0x100000000;
  };
}

function hashText(text) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
