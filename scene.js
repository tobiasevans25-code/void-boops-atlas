// scene.js — Statiic Season Void Planet V2
// 3D scene: dark planet, orbiting orbs, crimson dust, reflective floor,
// lone silhouette on the ground, all reactive to music when playing.

import * as THREE from 'three';
import { bands, sampleBands } from './music.js';
import { buildBackgroundMaterial, createRadialTexture } from './scene-materials.js';

let scene, camera, renderer;
let planet, planetMat, particles, particlesMat, floor;
let backgroundMat, floorAuraMat, watcherShadowMat;
let crimsonKey, grainCanvas, grainCtx;
let silhouette;
let particlePositions, particleVelocities;
let grainFrame = 0;
const orbs = [];
const clock = new THREE.Clock();
const cameraStartPos = new THREE.Vector3(0, 0.9, 5.2);
const lookTarget = new THREE.Vector3(0, 0.3, 0);
const BASE = { fov: 35, planetEmissive: 0.18, orbEmissive: 0.5, particleOpacity: 0.55, keyIntensity: 35 };
const TUNING = {
  pixelRatioCap: 1.35, fogDensity: 0.052, particleCount: 800, particleBoundsX: 10,
  particleBoundsYMin: -3, particleBoundsYMax: 6, particleBoundsZ: 5, particleSpeedBoost: 1.8, grainEvery: 2
};
const reactive = { bass: 0, mid: 0, high: 0, level: 0, bassHit: 0 };

export function initScene() {
  const canvas = document.getElementById('scene-canvas');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, TUNING.pixelRatioCap));
  renderer.setClearColor(0x050505, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.28;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050505);
  scene.fog = new THREE.FogExp2(0x050505, 0.034);
  camera = new THREE.PerspectiveCamera(BASE.fov, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.copy(cameraStartPos);
  camera.lookAt(lookTarget);
  createBackgroundGlow();
  createLights();
  createPlanet();
  createOrbs();
  createParticles();
  createFloor();
  createSilhouette();
  setupGrainCanvas();
  window.addEventListener('resize', onResize);
}

export function animateScene() {
  const delta = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;
  sampleBands();
  updateReactiveState(delta);
  const { bass, mid, high, level, bassHit } = reactive;
  if (planet) {
    planet.rotation.y = elapsed * (Math.PI * 2 / 90);
    planet.rotation.z = Math.sin(elapsed * 0.08) * 0.02;
  }
  if (planetMat) planetMat.emissiveIntensity = BASE.planetEmissive + bass * 0.42 + level * 0.12;
  if (backgroundMat) {
    backgroundMat.uniforms.time.value = elapsed;
    backgroundMat.uniforms.pulse.value = 0.18 + bass * 0.24 + high * 0.16;
  }

  for (const orb of orbs) {
    const data = orb.userData;
    const angle = elapsed * data.orbitSpeed + data.orbitPhase;
    orb.position.x = Math.cos(angle) * data.orbitRadius;
    orb.position.z = Math.sin(angle) * data.orbitRadius;
    orb.position.y =
      data.baseY +
      Math.sin(elapsed * data.verticalSpeed + data.orbitPhase) * data.verticalAmp +
      mid * data.reactOffset;
    orb.material.emissiveIntensity = BASE.orbEmissive + mid * 0.78 + bassHit * 0.18;
    orb.scale.setScalar(data.baseScale * (1 + mid * 0.1 + bassHit * 0.03));
  }

  if (particles) {
    const positionAttr = particles.geometry.attributes.position;
    const drift = delta * 60 * (1 + high * TUNING.particleSpeedBoost + level * 0.35);
    for (let i = 0; i < TUNING.particleCount; i++) {
      const index = i * 3;
      let x = particlePositions[index] + particleVelocities[index] * drift;
      let y = particlePositions[index + 1] + particleVelocities[index + 1] * drift;
      let z = particlePositions[index + 2] + particleVelocities[index + 2] * drift;
      if (x < -TUNING.particleBoundsX) {
        x = TUNING.particleBoundsX;
        y = (Math.random() - 0.3) * 9;
        z = (Math.random() - 0.5) * 10;
      } else if (x > TUNING.particleBoundsX) {
        x = -TUNING.particleBoundsX;
      }

      if (y < TUNING.particleBoundsYMin) y = TUNING.particleBoundsYMax;
      if (y > TUNING.particleBoundsYMax) y = TUNING.particleBoundsYMin;
      if (Math.abs(z) > TUNING.particleBoundsZ) z = -z * 0.92;
      particlePositions[index] = x;
      particlePositions[index + 1] = y;
      particlePositions[index + 2] = z;
    }
    positionAttr.needsUpdate = true;
  }
  if (particlesMat) particlesMat.opacity = clamp(BASE.particleOpacity + high * 0.24 + level * 0.08, 0, 0.92);
  if (floorAuraMat) floorAuraMat.opacity = 0.12 + bass * 0.06 + level * 0.05;
  if (watcherShadowMat) watcherShadowMat.opacity = 0.3 + level * 0.04;
  if (crimsonKey) {
    crimsonKey.intensity = BASE.keyIntensity + bass * 14 + bassHit * 12;
    crimsonKey.position.x = 4.2 + Math.sin(elapsed * 0.22) * 0.12;
    crimsonKey.position.z = 2.5 + Math.cos(elapsed * 0.19) * 0.14;
  }
  const driftPhase = elapsed * (Math.PI * 2 / 40);
  camera.position.x = cameraStartPos.x + Math.sin(driftPhase) * 0.18 + bassHit * 0.018;
  camera.position.y = cameraStartPos.y + Math.cos(driftPhase * 0.7) * 0.06 + level * 0.01;
  camera.position.z = cameraStartPos.z + Math.sin(elapsed * 0.11) * 0.12 - bass * 0.05;
  camera.fov = BASE.fov + bass * 1.05 + bassHit * 0.7;
  camera.updateProjectionMatrix();
  lookTarget.y = 0.3 + mid * 0.03;
  camera.lookAt(lookTarget);
  grainFrame++;
  if (grainFrame % TUNING.grainEvery === 0) drawGrain();
  if (grainCanvas) grainCanvas.style.opacity = `${0.08 + high * 0.06}`;
  renderer.render(scene, camera);
}

export function activateScene() {
  document.getElementById('scene-canvas').classList.add('active');
}

function updateReactiveState(delta) {
  const attack = Math.min(1, delta * 8);
  const release = Math.min(1, delta * 3.2);
  reactive.bass = approach(reactive.bass, bands.bass, bands.bass > reactive.bass ? attack : release);
  reactive.mid = approach(reactive.mid, bands.mid, bands.mid > reactive.mid ? attack : release);
  reactive.high = approach(reactive.high, bands.high, bands.high > reactive.high ? attack : release);
  reactive.level = approach(reactive.level, bands.level, bands.level > reactive.level ? attack : release);
  const bassExcess = Math.max(0, reactive.bass - reactive.level * 0.72 - 0.12);
  reactive.bassHit = Math.max(bassExcess * 1.8, reactive.bassHit - delta * 1.8);
}

function createBackgroundGlow() {
  const geometry = new THREE.SphereGeometry(40, 32, 32);
  backgroundMat = buildBackgroundMaterial();
  scene.add(new THREE.Mesh(geometry, backgroundMat));
}

function createLights() {
  scene.add(new THREE.AmbientLight(0x2a1111, 0.52));
  crimsonKey = new THREE.PointLight(0xa51d24, 48, 28, 1.45);
  crimsonKey.position.set(4.2, -0.8, 2.5);
  scene.add(crimsonKey);
  const rim = new THREE.PointLight(0x742126, 14, 22, 1.7);
  rim.position.set(-3.5, 2.2, -3.5);
  scene.add(rim);
}

function createPlanet() {
  const geometry = new THREE.SphereGeometry(1.6, 128, 128);
  const position = geometry.attributes.position;
  const vertex = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    vertex.fromBufferAttribute(position, i);
    const noise =
      Math.sin(vertex.x * 4.2) * Math.cos(vertex.y * 5.8) * Math.sin(vertex.z * 4.7) * 0.035 +
      Math.sin(vertex.x * 11) * Math.cos(vertex.y * 13) * 0.012;
    vertex.multiplyScalar(1 + noise);
    position.setXYZ(i, vertex.x, vertex.y, vertex.z);
  }
  geometry.computeVertexNormals();
  planetMat = new THREE.MeshStandardMaterial({
    color: 0x261d1d,
    roughness: 0.82,
    metalness: 0.16,
    emissive: 0x170608,
    emissiveIntensity: 0.3
  });
  planet = new THREE.Mesh(geometry, planetMat);
  planet.position.set(0, 0.6, 0);
  planet.rotation.x = 0.35;
  scene.add(planet);
}

function createOrbs() {
  const geometry = new THREE.SphereGeometry(1, 32, 32);
  for (let i = 0; i < 6; i++) {
    const size = 0.08 + Math.random() * 0.11;
  const material = new THREE.MeshStandardMaterial({
      color: 0x141010,
      roughness: 0.28,
      metalness: 0.78,
      emissive: 0x431114,
      emissiveIntensity: 0.7
    });
    const orb = new THREE.Mesh(geometry, material);
    orb.scale.setScalar(size);
    orb.userData = {
      baseScale: size,
      orbitRadius: 2.5 + Math.random() * 1.6,
      orbitSpeed: 0.045 + Math.random() * 0.07,
      orbitPhase: Math.random() * Math.PI * 2,
      baseY: 0.4 + (Math.random() - 0.5) * 0.8,
      verticalAmp: 0.15 + Math.random() * 0.3,
      verticalSpeed: 0.08 + Math.random() * 0.18,
      reactOffset: 0.02 + Math.random() * 0.04
    };
    orbs.push(orb);
    scene.add(orb);
  }
}

function createParticles() {
  const geometry = new THREE.BufferGeometry();
  particlePositions = new Float32Array(TUNING.particleCount * 3);
  particleVelocities = new Float32Array(TUNING.particleCount * 3);
  for (let i = 0; i < TUNING.particleCount; i++) {
    const index = i * 3;
    particlePositions[index] = (Math.random() - 0.5) * 20;
    particlePositions[index + 1] = (Math.random() - 0.3) * 9;
    particlePositions[index + 2] = (Math.random() - 0.5) * 10;
    particleVelocities[index] = -0.006 - Math.random() * 0.012;
    particleVelocities[index + 1] = -0.001 - Math.random() * 0.002;
    particleVelocities[index + 2] = (Math.random() - 0.5) * 0.002;
  }
  const positionAttr = new THREE.BufferAttribute(particlePositions, 3);
  positionAttr.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', positionAttr);
  particlesMat = new THREE.PointsMaterial({
    color: 0x8b1a1f,
    size: 0.045,
    transparent: true,
    opacity: BASE.particleOpacity,
    sizeAttenuation: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  particles = new THREE.Points(geometry, particlesMat);
  scene.add(particles);
}

function createFloor() {
  const geometry = new THREE.CircleGeometry(22, 96);
  const material = new THREE.MeshStandardMaterial({
    color: 0x141010,
    roughness: 0.22,
    metalness: 0.94,
    emissive: 0x1c0708,
    emissiveIntensity: 0.16
  });
  floor = new THREE.Mesh(geometry, material);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.6;
  scene.add(floor);
  const floorAura = new THREE.Mesh(
    new THREE.CircleGeometry(6.5, 64),
    new THREE.MeshBasicMaterial({
      map: createRadialTexture('#7d171c', 'rgba(125, 23, 28, 0)'),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.2
    })
  );
  floorAura.rotation.x = -Math.PI / 2;
  floorAura.position.y = -1.585;
  floorAura.scale.set(1.35, 1.35, 1);
  floorAuraMat = floorAura.material;
  scene.add(floorAura);
  const watcherShadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.5, 32),
    new THREE.MeshBasicMaterial({
      map: createRadialTexture('rgba(0, 0, 0, 0.7)', 'rgba(0, 0, 0, 0)'),
      transparent: true,
      depthWrite: false,
      opacity: 0.3
    })
  );
  watcherShadow.rotation.x = -Math.PI / 2;
  watcherShadow.position.set(-1.9, -1.59, 1.6);
  watcherShadow.scale.set(1.1, 0.7, 1);
  watcherShadowMat = watcherShadow.material;
  scene.add(watcherShadow);
}

function createSilhouette() {
  silhouette = new THREE.Group();
  const darkMaterial = new THREE.MeshStandardMaterial({
    color: 0x090909,
    roughness: 0.88,
    metalness: 0.02,
    emissive: 0x130607,
    emissiveIntensity: 0.08
  });
  const torso = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.13, 0.45, 16),
    darkMaterial
  );
  torso.position.y = 0.22;
  silhouette.add(torso);
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.085, 20, 20),
    darkMaterial
  );
  head.position.y = 0.5;
  head.scale.set(1, 1.15, 1);
  silhouette.add(head);
  const cape = new THREE.Mesh(
    new THREE.ConeGeometry(0.18, 0.32, 18, 1, true),
    darkMaterial
  );
  cape.position.y = 0;
  silhouette.add(cape);
  silhouette.position.set(-1.9, -1.6, 1.6);
  silhouette.lookAt(0, 0, 0);
  scene.add(silhouette);
}

function setupGrainCanvas() {
  grainCanvas = document.getElementById('grain-canvas');
  grainCanvas.width = 320;
  grainCanvas.height = 320;
  grainCtx = grainCanvas.getContext('2d');
}

function drawGrain() {
  const width = grainCanvas.width;
  const height = grainCanvas.height;
  const image = grainCtx.createImageData(width, height);
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    const value = (Math.random() * 255) | 0;
    data[i] = value;
    data[i + 1] = value;
    data[i + 2] = value;
    data[i + 3] = 255;
  }
  grainCtx.putImageData(image, 0, 0);
}

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, TUNING.pixelRatioCap));
}

function approach(current, target, amount) {
  return current + (target - current) * amount;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
