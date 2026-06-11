/**
 * WorldBox Boops — 3D Engine
 *
 * Architecture:
 *   • Three.js WebGLRenderer (antialiasing, shadows, sRGB output)
 *   • PerspectiveCamera + OrbitControls (damped, clamped)
 *   • Fixed-timestep simulation (30 Hz) decoupled from rAF render (target 60 fps)
 *     — same pattern as 2D main.js: accumulator-based with MAX_STEPS cap
 *   • Octree rebuilt each sim step for O(log n) neighbor + pick queries
 *   • Render pipeline: terrain → props → Boops → VFX → UI
 *
 * Coordinate system:
 *   World tile (tx, ty) with elevation e → Three.js (x, y, z):
 *     x = (tx − W/2) × TILE
 *     y = e × HEIGHT_SCALE                (up)
 *     z = (ty − H/2) × TILE
 *
 * Projection matrix (Three.js PerspectiveCamera):
 *   Standard OpenGL form: f=1/tan(fov/2), aspect=w/h, near/far clipping.
 *   Source: Lengyel, "Mathematics for 3D Game Programming" 4th ed §4.1
 *           https://www.songho.ca/opengl/gl_projectionmatrix.html
 *   Three.js computes and uploads this internally; we specify fov+aspect+near+far.
 *
 * Spatial partitioning: Octree (see octree.js) — AABB recursive subdivision,
 *   lazy split at 8 items/node, max depth 6. Used for Boop picking and
 *   findNeighbor queries (replaces the 2D spatial grid for 3D queries).
 *
 * Lighting:
 *   Directional sun + HemisphereLight (ambient) + fill + point lights.
 *   All PointLights use decay=2 (inverse-square, physically correct per PBRT §12.1).
 *   Shadow map: 2048² PCFSoft on the sun.
 *
 * Performance targets: ≥60 fps at 1080p with full population (260 Boops).
 *   Key techniques: InstancedMesh, frustumCulled=false with octree cull,
 *   shadow map capped at 2048², DPR capped at 1.5, terrain rebuild only on dirty.
 */

import * as THREE            from 'three';
import { OrbitControls }     from 'three/addons/controls/OrbitControls.js';
import { EffectComposer }    from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass }        from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass }   from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass }        from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass }        from 'three/addons/postprocessing/OutputPass.js';
import { Octree }            from './octree.js';
import { Terrain3D, TILE, HEIGHT_SCALE } from './terrain3d.js';
import { Sky3D }             from './sky3d.js';
import { Boops3D }           from './boops3d.js';
import { Props3D }           from './props3d.js';
import { Economy3D }         from './economy3d.js';
import { VFX3D }             from './vfx3d.js';
import { UI3D }              from './ui3d.js';
import {
  VOID_MODE,
  MODE_LABEL,
  VoidLayer3D,
  waitForVoidSignalStart,
} from '../void/voidLayer3d.js';

// ── Constants ───────────────────────────────────────────────────────────────

const FIXED_DT  = 1 / 30;   // simulation step (Hz)
const MAX_STEPS = 5;         // prevent spiral-of-death on slow frames
const WORLD_W   = 132;
const WORLD_H   = 84;
const MAX_POP   = 260;
const LOCK_CAMERA = true;

const QUALITY_PROFILES = {
  performance: { dpr: 0.82, bloom: 0.34, bloomRadius: 0.35, godRay: 0.56, glass: 0.86 },
  balanced:    { dpr: 1.00, bloom: 0.55, bloomRadius: 0.50, godRay: 1.00, glass: 1.00 },
  cinematic:   { dpr: 1.12, bloom: 0.72, bloomRadius: 0.64, godRay: 1.34, glass: 1.10 },
};

const GLASS_DISTORT_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
    uCrack: { value: 0 },
    uPulse: { value: 0 },
    uCenter: { value: new THREE.Vector2(0.5, 0.5) },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uCrack;
    uniform float uPulse;
    uniform vec2 uCenter;
    varying vec2 vUv;

    float rayMask(vec2 p, vec2 dir, float width) {
      vec2 n = normalize(dir);
      float dist = abs(p.x * n.y - p.y * n.x);
      float proj = dot(p, n);
      return smoothstep(width, 0.0, dist) * smoothstep(-0.18, 0.8, proj);
    }

    void main() {
      vec2 uv = vUv;
      vec2 p = uv - uCenter;
      float d = length(p);
      float inner = smoothstep(0.46, 0.06, d);
      vec2 n = d > 0.0001 ? p / d : vec2(0.0);

      float ray = 0.0;
      ray = max(ray, rayMask(p, vec2(1.0, 0.12), 0.004));
      ray = max(ray, rayMask(p, vec2(0.68, 0.74), 0.004));
      ray = max(ray, rayMask(p, vec2(-0.84, 0.28), 0.004));
      ray = max(ray, rayMask(p, vec2(-0.24, -0.96), 0.004));
      ray = max(ray, rayMask(p, vec2(0.15, -0.82), 0.004));

      float warp = uCrack * 0.028 * inner + ray * (0.017 + uPulse * 0.01);
      uv += n * warp;
      uv += vec2(-p.y, p.x) * (uPulse * 0.0022 + uCrack * 0.0014);

      vec4 c = texture2D(tDiffuse, uv);
      float edge = smoothstep(0.52, 0.95, d);
      c.rgb += vec3(0.02, 0.035, 0.05) * uCrack * (1.0 - edge);
      gl_FragColor = c;
    }
  `,
};

const GOD_RAY_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
    uTime: { value: 0 },
    uIntensity: { value: 0.18 },
    uWidth: { value: 0.08 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uTime;
    uniform float uIntensity;
    uniform float uWidth;
    varying vec2 vUv;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    void main() {
      vec2 uv = vUv;
      vec4 c = texture2D(tDiffuse, uv);
      float aspect = uResolution.x / max(1.0, uResolution.y);
      float x = abs((uv.x - 0.5) * aspect);
      float shaft = exp(-(x * x) / max(0.0001, uWidth * uWidth));
      float taper = smoothstep(1.02, 0.12, uv.y);
      float lane = 0.58 + 0.42 * sin(uv.y * 220.0 + uTime * 1.35 + hash(vec2(floor(uv.y * 96.0), 0.5)) * 6.2831853);
      float haze = shaft * taper * lane;
      float halo = exp(-x * 16.0) * (1.0 - uv.y) * 0.12;
      vec3 ray = vec3(1.0, 0.965, 0.9);

      c.rgb += ray * (haze * 0.22 + halo * 0.18) * uIntensity;
      c.rgb += vec3(0.03, 0.02, 0.015) * exp(-x * 35.0) * taper * uIntensity;
      gl_FragColor = c;
    }
  `,
};

// ── Setup ───────────────────────────────────────────────────────────────────

function initRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias:       true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25)); // cap for perf (postFX headroom)
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type    = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace  = THREE.SRGBColorSpace;
  renderer.toneMapping       = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  return renderer;
}

// Image-based lighting: a small sky→ground gradient, PMREM-filtered into an
// environment map so PBR materials (Boops, gems, ore, water) pick up realistic
// sky reflections + soft ambient. Generated once.
function makeEnvironment(renderer) {
  const c = document.createElement('canvas');
  c.width = 16; c.height = 128;
  const ctx = c.getContext('2d');
  // Dimmed tones so the IBL adds gentle reflections, not a bright wash
  // (r160 has no scene.environmentIntensity, so brightness is baked here).
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0.0,  '#56789f'); // zenith
  g.addColorStop(0.48, '#8a9bad'); // horizon haze
  g.addColorStop(0.5,  '#6b7358'); // ground line
  g.addColorStop(1.0,  '#3b4632'); // ground bounce
  ctx.fillStyle = g; ctx.fillRect(0, 0, 16, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromEquirectangular(tex);
  tex.dispose(); pmrem.dispose();
  return rt.texture;
}

function initCamera(W, H) {
  // fov=55°, near=0.5, far=1000 — far plane gives headroom for sky bodies
  // (sun/moon/stars sit ~420u from the camera; 1000 keeps them well inside)
  const cam = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.5, 1000);
  // Starting position: slight diagonal view from above
  cam.position.set(0, 62, (H / 2) * TILE * 1.25);
  cam.lookAt(0, 0, 0);
  return cam;
}

function initControls(camera, canvas) {
  const ctrl = new OrbitControls(camera, canvas);
  ctrl.enableDamping   = true;
  ctrl.dampingFactor   = 0.07;
  ctrl.minDistance     = 6;
  ctrl.maxDistance     = 200;
  ctrl.minPolarAngle   = 0.12;                // prevent going fully overhead
  ctrl.maxPolarAngle   = Math.PI * 0.5;       // up to the horizon (see sun/moon/stars)
  ctrl.panSpeed        = 0.8;
  ctrl.rotateSpeed     = 0.55;
  ctrl.zoomSpeed       = 1.1;
  if (LOCK_CAMERA) {
    ctrl.enableRotate = false;
    ctrl.enablePan = false;
    ctrl.enableZoom = false;
    ctrl.enableKeys = false;
  }
  ctrl.target.set(0, 0, 0);
  return ctrl;
}

// ── Simple Stats overlay ────────────────────────────────────────────────────
// Uses the built-in #perf div rather than stats.js to keep zero extra deps.
let _fps = 60;
function trackFPS(frameMs) {
  _fps += (1000 / Math.max(1, frameMs) - _fps) * 0.1;
}

// ── Boot ────────────────────────────────────────────────────────────────────

function boot({ voidMode = VOID_MODE, voidStartState = null } = {}) {
  const canvas = document.getElementById('stage');
  const renderer = initRenderer(canvas);
  const scene    = new THREE.Scene();
  const camera   = initCamera(WORLD_W, WORLD_H);
  const controls = initControls(camera, canvas);
  const raycaster = new THREE.Raycaster();
  WB.modeLabel = voidMode ? 'Void Live' : 'Exact Boops';

  // PBR image-based lighting (sky→ground gradient env map). Brightness is baked
  // dim in makeEnvironment since r160 lacks scene.environmentIntensity.
  scene.environment = makeEnvironment(renderer);

  // Initialise the shared simulation (uses same WB.* modules as 2D)
  const world = new WB.World(WORLD_W, WORLD_H);
  const sim   = new WB.Sim();
  sim.setWorld(world);
  WB.sim = sim; // expose globally

  const seed = (new URLSearchParams(location.search).get('seed')) ||
               WB.rng.randomSeedString();
  sim.init(seed);
  if (WB.Director) {
    WB.director = new WB.Director(sim);
    WB.director.resetForWorld(seed);
  }

  const seedEl = document.getElementById('seedInput');
  if (seedEl) seedEl.value = seed;

  // Seed input → new world
  const btnNew = document.getElementById('btnNew');
  // (handled by UI3D._newWorld)

  // ── Sub-systems ───────────────────────────────────────────────────────────

  const terrain  = new Terrain3D(scene, world);
  const sky      = new Sky3D(scene, renderer);
  const boops3d  = new Boops3D(scene, sky, MAX_POP);
  const props    = new Props3D(scene, world, terrain);
  const economy  = new Economy3D(scene, world, terrain, MAX_POP);
  const vfx      = new VFX3D(scene, camera, document.body);

  // Octree spans the whole world volume
  const octHalfSize = Math.max(WORLD_W, WORLD_H, 12) * TILE * 0.6;
  const octree = new Octree(0, HEIGHT_SCALE / 2, 0, octHalfSize);

  const ui = new UI3D(sim, renderer, camera, octree, terrain, raycaster);
  ui.setTerrainMesh(terrain.mesh);
  WB.ui = {
    toast: (msg) => ui._toast(msg),
  };

  // ── Postprocessing ─────────────────────────────────────────────────────────
  // MSAA + HDR target → scene render → subtle bloom (only bright things:
  // sun, gems, god halo, fireflies, UFO beam) → filmic tone-map output.
  const dbSize = renderer.getDrawingBufferSize(new THREE.Vector2());
  const hdrRT = new THREE.WebGLRenderTarget(dbSize.x, dbSize.y, {
    type: THREE.HalfFloatType, samples: 2,
  });
  const composer = new EffectComposer(renderer, hdrRT);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(window.innerWidth, window.innerHeight);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth * 0.5, window.innerHeight * 0.5), // half-res: cheaper, still soft
    0.55,  // strength
    0.5,   // radius
    0.85   // threshold — only the brightest pixels bloom
  );
  composer.addPass(bloom);
  const godRayPass = new ShaderPass(GOD_RAY_SHADER);
  composer.addPass(godRayPass);
  const glassPass = new ShaderPass(GLASS_DISTORT_SHADER);
  composer.addPass(glassPass);
  composer.addPass(new OutputPass()); // applies ACES tone-mapping + sRGB
  let qualityProfile = '';
  let qualityConfig = QUALITY_PROFILES.balanced;
  function updateQualityProfile(force = false) {
    const next = WB.director && WB.director.qualityProfile ? WB.director.qualityProfile : 'balanced';
    if (!force && next === qualityProfile) return;
    qualityProfile = QUALITY_PROFILES[next] ? next : 'balanced';
    qualityConfig = QUALITY_PROFILES[qualityProfile];
    bloom.strength = qualityConfig.bloom;
    bloom.radius = qualityConfig.bloomRadius;
    renderer.toneMappingExposure = qualityProfile === 'cinematic' ? 1.13 : qualityProfile === 'performance' ? 0.98 : 1.05;
    if (WB._3d) WB._3d.qualityProfile = qualityProfile;
  }
  updateQualityProfile(true);

  const voidLayer = voidMode
    ? new VoidLayer3D({ enabled: true, scene, camera, renderer, bloom, voidStartState })
    : null;

  // Expose 3D internals for debugging / inspection
  WB._3d = {
    camera,
    controls,
    scene,
    sky,
    terrain,
    boops3d,
    props,
    economy,
    vfx,
    octree,
    composer,
    bloom,
    voidLayer,
    mode: MODE_LABEL,
  };
  WB._3d.ui = ui;

  // ── Resize ────────────────────────────────────────────────────────────────

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
    bloom.setSize(window.innerWidth, window.innerHeight);
    godRayPass.material.uniforms.uResolution.value.set(window.innerWidth, window.innerHeight);
    glassPass.material.uniforms.uResolution.value.set(window.innerWidth, window.innerHeight);
    if (voidLayer) voidLayer.resize();
  });

  // ── Camera-aware pixel ratio ("zoom = definition") ────────────────────────
  // OrbitControls.minDistance=6, maxDistance=200. We bucket distance into 3
  // tiers and only call setPixelRatio when the tier changes, since changing
  // render-target sizes mid-frame allocates GPU memory.
  //
  // Choice of buckets matches perceptual zoom:
  //   d ≤ 16  → 1.5× : looking at a Boop's face. Want the sharpest possible.
  //   d ≤ 50  → 1.15×: village/scene view. Balanced.
  //   else    → 0.9× : world overview. Many tiny pixels — under-sample is fine.
  // The cap min(devicePixelRatio, 1.5) keeps Retina from oversampling past the
  // postFX budget (UnrealBloom at 0.5× scale already eats fill).
  const dprMax = Math.min(window.devicePixelRatio || 1, 1.5);
  let _dprTier = -1;
  function pickDpr(distance) {
    const q = qualityConfig && qualityConfig.dpr ? qualityConfig.dpr : 1;
    if (distance <= 16) return Math.min(dprMax, 1.5 * q);
    if (distance <= 50) return Math.min(dprMax, 1.15 * q);
    return Math.min(dprMax, 0.9 * q);
  }
  function tierOf(distance) {
    if (distance <= 16) return 2;
    if (distance <= 50) return 1;
    return 0;
  }
  function updateAdaptiveDpr() {
    const d = controls.getDistance();
    const tier = tierOf(d);
    if (tier === _dprTier) return;
    _dprTier = tier;
    const dpr = pickDpr(d);
    renderer.setPixelRatio(dpr);
    composer.setPixelRatio(dpr);
    // setPixelRatio doesn't always resize the bloom pass's internal targets in
    // r160; resizing them explicitly forces UnrealBloom to rebuild at new res.
    composer.setSize(window.innerWidth, window.innerHeight);
    bloom.setSize(window.innerWidth, window.innerHeight);
  }

  // ── Welcome ───────────────────────────────────────────────────────────────

  setTimeout(() => {
    const w = document.getElementById('welcome');
    if (w) w.style.opacity = '0';
    setTimeout(() => w && (w.style.display = 'none'), 600);
  }, 2200);

  // Update welcome tip for 3D controls
  const tip = document.querySelector('.welcome-tip');
  if (tip) tip.textContent = 'drag to orbit · scroll to zoom · right-drag to pan · click a Boop';

  // ── Game loop ─────────────────────────────────────────────────────────────

  let last = performance.now();
  let acc  = 0;

  function frame(now) {
    requestAnimationFrame(frame);

    const frameMs = Math.min(now - last, 100); // cap lag
    last = now;
    trackFPS(frameMs);
    acc += frameMs / 1000;

    // Fixed-timestep simulation steps (same as 2D main.js)
    let steps = 0;
    while (acc >= FIXED_DT && steps < MAX_STEPS) {
      sim.step(FIXED_DT);
      if (voidLayer) voidLayer.step(sim, FIXED_DT);

      // Rebuild octree from current Boop positions (cheap at 260 items)
      octree.clear();
      for (const b of sim.boops) {
        const elev = terrain.elevAt(b.x, b.y);
        octree.insert(
          (b.x - WORLD_W / 2) * TILE,
          elev * HEIGHT_SCALE + 0.5,
          (b.y - WORLD_H / 2) * TILE,
          b
        );
      }

      // Publish 2D viewport so event particles know where the camera is
      WB.viewport = {
        x:     camera.position.x / TILE + WORLD_W / 2,
        y:     camera.position.z / TILE + WORLD_H / 2,
        viewW: WORLD_W * 0.8,
        viewH: WORLD_H * 0.8,
      };

      acc -= FIXED_DT;
      steps++;
    }
    if (steps === MAX_STEPS) acc = 0;
    sim.fps = _fps;

    const alpha = acc / FIXED_DT;

    // ── Render ───────────────────────────────────────────────────────────────

    updateQualityProfile();
    controls.update();
    updateAdaptiveDpr();

    terrain.update();
    sky.update(sim, camera);
    if (voidLayer) voidLayer.update({ sim, frameDt: frameMs / 1000 });
    godRayPass.material.uniforms.uTime.value = sim.totalTime;
    godRayPass.material.uniforms.uIntensity.value = (0.08 + sim.daylight * 0.26) * qualityConfig.godRay;
    godRayPass.material.uniforms.uWidth.value = 0.065 + (1 - sim.daylight) * 0.015;
    glassPass.material.uniforms.uCrack.value = (sim.glassCrack || 0) * qualityConfig.glass;
    glassPass.material.uniforms.uPulse.value = (sim.glassPulse || 0) * qualityConfig.glass;
    boops3d.setAlpha(alpha);
    boops3d.update(sim.boops, terrain, camera, sim, FIXED_DT);
    props.update(sim, FIXED_DT);
    economy.update(sim, terrain, camera, alpha, FIXED_DT);
    vfx.update(sim, terrain, FIXED_DT);
    ui.frame(camera, controls, _fps);

    composer.render();
  }

  requestAnimationFrame(frame);
}

// ── Entry point ──────────────────────────────────────────────────────────────

async function start() {
  const voidStartState = await waitForVoidSignalStart({ enabled: VOID_MODE });
  boot({ voidMode: VOID_MODE, voidStartState });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', start);
} else {
  start();
}
