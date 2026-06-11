import * as THREE from 'three';

export function createRadialTexture(innerColor, outerColor, size = 384) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, innerColor);
  gradient.addColorStop(0.35, innerColor);
  gradient.addColorStop(0.7, blendToTransparent(innerColor, 0.45));
  gradient.addColorStop(1, outerColor);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function createStaticTexture(baseColor = '#b7c2ff', lineColor = 'rgba(255,255,255,0.15)') {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#040508';
  ctx.fillRect(0, 0, size, size);

  // Scanlines
  for (let y = 0; y < size; y += 3) {
    ctx.fillStyle = y % 9 === 0 ? lineColor : 'rgba(255,255,255,0.03)';
    ctx.fillRect(0, y, size, 1);
  }

  // Static speckle
  for (let i = 0; i < 5200; i++) {
    const alpha = Math.random() * 0.26;
    ctx.fillStyle = `rgba(255,255,255,${alpha})`;
    ctx.fillRect(Math.random() * size, Math.random() * size, Math.random() * 2 + 1, 1);
  }

  // RGB glitch displacement bands (chromatic separation)
  for (let i = 0; i < 14; i++) {
    const y = Math.random() * size;
    const h = Math.random() * 9 + 2;
    ctx.fillStyle = `rgba(255,28,72,${Math.random() * 0.32})`;
    ctx.fillRect(0, y, size, h);
    ctx.fillStyle = `rgba(40,200,255,${Math.random() * 0.32})`;
    ctx.fillRect(0, y + 1.5, size, h);
  }

  // Torn horizontal dropout bars
  for (let i = 0; i < 5; i++) {
    const y = Math.random() * size;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, y, size, Math.random() * 4 + 1);
  }

  // Color tint pass
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = baseColor;
  ctx.globalAlpha = 0.2;
  ctx.fillRect(0, 0, size, size);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 1);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Deterministic world-specific planet surface — used as map + emissiveMap + bumpMap.
// Each world dispatches to its own painter so Crimson looks volcanic, Azure oceanic, etc.
// Uses a seeded PRNG derived from world.id so the same surface appears every reload.
export function createPlanetSurfaceTexture(world, size = 512) {
  const canvas = document.createElement('canvas');
  canvas.width  = size;
  canvas.height = size;
  const ctx  = canvas.getContext('2d');
  const rng  = makePrng(hashStr(world.id));
  const base   = new THREE.Color(world.color);
  const accent = new THREE.Color(world.accent);
  const aura   = new THREE.Color(world.aura || world.color);

  switch (world.id) {
    case 'crimson-void': paintVolcanic(ctx, rng, base, accent, size);   break;
    case 'azure-gate':   paintOcean(ctx, rng, base, accent, size);      break;
    case 'glass-void':   paintCrystal(ctx, rng, base, accent, aura, size); break;
    case 'dark-static':  paintDeadRock(ctx, rng, base, accent, size);   break;
    case 'emerald-void': paintEmerald(ctx, rng, base, accent, size);    break;
    case 'fractured-void': paintFractured(ctx, rng, base, accent, size); break;
    case 'midnight-layer': paintMidnight(ctx, rng, base, accent, size); break;
    case 'false-azure':  paintFalseAzure(ctx, rng, base, accent, size); break;
    default:             paintGenericSurface(ctx, rng, base, accent, aura, size); break;
  }

  // Universal polar darkening — every surface reads as a 3-D sphere
  [[0, 0.32], [size, 0.26]].forEach(([cy, r]) => {
    const pg = ctx.createRadialGradient(size / 2, cy, 0, size / 2, cy, r * size);
    pg.addColorStop(0, 'rgba(0,0,0,0.72)');
    pg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = pg;
    ctx.fillRect(0, 0, size, size);
  });

  // Fine grain pass (heavier for dead-rock static feel)
  const grainAmp = world.id === 'dark-static' ? 30 : 18;
  const img = ctx.getImageData(0, 0, size, size);
  const d   = img.data;
  for (let p = 0; p < d.length; p += 4) {
    const n = (rng() - 0.5) * grainAmp;
    d[p]     = clamp(d[p]     + n);
    d[p + 1] = clamp(d[p + 1] + n);
    d[p + 2] = clamp(d[p + 2] + n);
  }
  ctx.putImageData(img, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// ── Volcanic / molten lava (Crimson Void) ─────────────────────────────────────
// Dark rock continents bisected by a glowing crack network — looks like Io.
function paintVolcanic(ctx, rng, base, accent, size) {
  ctx.fillStyle = '#080104';
  ctx.fillRect(0, 0, size, size);

  // Dark rock "continent" masses — irregular blobs lighter than the base
  for (let i = 0; i < 9; i++) {
    const x = rng() * size, y = rng() * size;
    const r = (0.11 + rng() * 0.22) * size;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(20,5,5,${0.60 + rng() * 0.30})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  // Lava crack network — much denser. 22 nodes, each connects to nearest 3.
  // Result is a continent-spanning fissure web like the reference's Crimson planet.
  const nodes = Array.from({ length: 22 }, () => [rng() * size, rng() * size]);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < nodes.length; i++) {
    const sorted = nodes
      .map(([nx, ny], j) => ({ j, d: Math.hypot(nx - nodes[i][0], ny - nodes[i][1]) }))
      .sort((a, b) => a.d - b.d)
      .slice(1, 4);
    sorted.forEach(({ j }) => {
      const [x1, y1] = nodes[i], [x2, y2] = nodes[j];
      const path = jaggedPath(rng, x1, y1, x2, y2, 7);
      strokePath(ctx, path, size * 0.018,  'rgba(0,0,0,0.92)');      // dark trench
      strokePath(ctx, path, size * 0.010,  rgba(accent, 0.65));      // wide red glow
      strokePath(ctx, path, size * 0.005,  'rgba(255,90,60,0.85)');  // hot lava ribbon
      strokePath(ctx, path, size * 0.0022, 'rgba(255,245,170,0.92)');// bright lava core
    });
    // Lava pool at each node — bigger, hotter
    const pr = (0.040 + rng() * 0.062) * size;
    const pg = ctx.createRadialGradient(nodes[i][0], nodes[i][1], 0, nodes[i][0], nodes[i][1], pr);
    pg.addColorStop(0,    'rgba(255,235,150,0.92)');
    pg.addColorStop(0.25, 'rgba(255,120,60,0.78)');
    pg.addColorStop(0.55, rgba(accent, 0.42));
    pg.addColorStop(1,    'rgba(0,0,0,0)');
    ctx.fillStyle = pg;
    ctx.fillRect(0, 0, size, size);
  }

  // Sub-cracks branching off the main network — adds the fine detail in the reference
  for (let i = 0; i < 40; i++) {
    const a = nodes[i % nodes.length];
    const ang = rng() * Math.PI * 2;
    const len = size * (0.04 + rng() * 0.10);
    const path = jaggedPath(rng, a[0], a[1], a[0] + Math.cos(ang) * len, a[1] + Math.sin(ang) * len, 4);
    strokePath(ctx, path, size * 0.006, rgba(accent, 0.42));
    strokePath(ctx, path, size * 0.0015,'rgba(255,210,140,0.65)');
  }

  // Scattered emissive hotspot glow — more of them, brighter
  for (let i = 0; i < 56; i++) {
    const x = rng() * size, y = rng() * size;
    const r = (rng() * 0.09 + 0.018) * size;
    const a = rng() * 0.36 + 0.10;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(accent, a));
    g.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  // Research-inspired: gothic tower cluster silhouettes + shelf plateaus (from IMG_6323/6325/6326/ E5FA red ruined landscapes)
  // Dark vertical marks that read as spiky ruins on the "continents" + layered dark shelves
  ctx.fillStyle = 'rgba(0,0,0,0.75)';
  for (let i = 0; i < 9; i++) {
    const cx = rng() * size, cy = rng() * size;
    // tower cluster (thin tall rects)
    for (let t = 0; t < 4; t++) {
      const tx = cx + (rng() - 0.5) * 0.08 * size;
      const th = (0.04 + rng() * 0.07) * size;
      const tw = (0.008 + rng() * 0.012) * size;
      ctx.fillRect(tx - tw/2, cy - th, tw, th);
    }
  }
  // subtle shelf plateaus (horizontal dark bands suggesting broken terrain levels)
  for (let s = 0; s < 5; s++) {
    const sy = (0.2 + rng() * 0.6) * size;
    const sh = (0.02 + rng() * 0.03) * size;
    ctx.fillRect(0, sy, size, sh);
  }
}

// ── Ocean / submerged world (Azure Gate) ──────────────────────────────────────
// Deep blue base with horizontal cloud bands, polar ice caps, bioluminescent patches.
function paintOcean(ctx, rng, base, accent, size) {
  ctx.fillStyle = '#010208';
  ctx.fillRect(0, 0, size, size);

  // Dense obsidian-black shoreline + conductive bands (Crimson continent density for dangerous gate sea)
  for (let b = 0; b < 14; b++) {
    const y = (0.03 + b * 0.07 + rng() * 0.02) * size;
    const h = (0.04 + rng() * 0.028) * size;
    const g = ctx.createLinearGradient(0, y - h, 0, y + h);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, 'rgba(1,2,5,0.95)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  // Blue-gold portal/threshold arcs + ziggurat fields (dense geometric like crimson cracks)
  ctx.strokeStyle = 'rgba(135,190,255,0.42)';
  ctx.lineWidth = size * 0.0022;
  for (let i = 0; i < 7; i++) {
    const cx = size * (0.38 + rng() * 0.24);
    const cy = size * (0.22 + rng() * 0.56);
    ctx.beginPath();
    ctx.arc(cx, cy, size * (0.12 + rng() * 0.08), 0.3 + rng() * 0.5, 2.7 - rng() * 0.4);
    ctx.stroke();
  }
  // Dense ziggurat markings
  for (let i = 0; i < 13; i++) {
    const cx = rng() * size, cy = rng() * size;
    const s = (0.04 + rng() * 0.06) * size;
    ctx.fillStyle = 'rgba(1,2,6,0.92)';
    ctx.fillRect(cx - s*1.05, cy - s*0.18, s*2.1, s*0.14);
    ctx.fillRect(cx - s*0.78, cy - s*0.34, s*1.56, s*0.12);
    ctx.strokeStyle = 'rgba(190,160,75,0.52)';
    ctx.lineWidth = size * 0.0011;
    ctx.strokeRect(cx - s*1.05, cy - s*0.18, s*2.1, s*0.14);
  }

  // Gold dust + black reflective water texture (dense like hotspots)
  for (let i = 0; i < 165; i++) {
    const x = rng() * size, y = rng() * size;
    const r = (0.0025 + rng() * 0.007) * size;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(205,180,90,0.75)');
    g.addColorStop(1, 'rgba(120,100,50,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  // Dark service veins + gate energy (dense sub features)
  ctx.lineCap = 'round';
  for (let i = 0; i < 22; i++) {
    let x = rng() * size, y = rng() * size;
    ctx.strokeStyle = 'rgba(22,48,88,0.48)';
    ctx.lineWidth = size * 0.0011;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += (rng() - 0.5) * size * 0.11;
      y += (rng() - 0.5) * size * 0.035;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Gloss streaks + shoreline highlights
  ctx.strokeStyle = 'rgba(255,255,255,0.09)';
  ctx.lineWidth = 0.7;
  for (let i = 0; i < 9; i++) {
    const y = (0.1 + rng() * 0.75) * size;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y + (rng() - 0.5) * 7);
    ctx.stroke();
  }

  // Research-inspired extra (37C9 Azure Gate ref): additional gold trim emphasis + more ziggurat density already present; subtle portal glow spots
  for (let p = 0; p < 4; p++) {
    const px = rng() * size, py = (0.2 + rng()*0.6) * size;
    const pr = (0.025 + rng()*0.02) * size;
    const pg = ctx.createRadialGradient(px, py, 0, px, py, pr);
    pg.addColorStop(0, 'rgba(140,200,255,0.6)');
    pg.addColorStop(0.5, 'rgba(80,140,220,0.25)');
    pg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = pg;
    ctx.fillRect(0, 0, size, size);
  }
}

// ── Crystalline / mirror world (Glass Void) ───────────────────────────────────
// Angular facet patches with bright edge lines — looks like shattered amethyst.
function paintCrystal(ctx, rng, base, accent, aura, size) {
  ctx.fillStyle = '#020208';
  ctx.fillRect(0, 0, size, size);

  // Dense violet shard continents — Crimson-like density of plates + facets for mirror/crystal world
  const continents = Array.from({ length: 18 }, () => [rng() * size, rng() * size]);
  continents.forEach(([x, y], idx) => {
    const r = (0.07 + rng() * 0.11) * size;
    const rot = rng() * Math.PI * 2;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = 'rgba(6,2,18,0.9)';
    ctx.fillRect(-r * 0.7, -r * 0.45, r * 1.4, r * 0.9);
    const g = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
    g.addColorStop(0, rgba(accent, 0.85));
    g.addColorStop(0.4, rgba(aura, 0.52));
    g.addColorStop(0.8, rgba(base, 0.18));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-r * 0.65, -r * 0.4, r * 1.3, r * 0.8);
    ctx.strokeStyle = 'rgba(255,250,255,0.82)';
    ctx.lineWidth = size * 0.0015;
    ctx.strokeRect(-r * 0.65, -r * 0.4, r * 1.3, r * 0.8);
    ctx.restore();
  });

  // Crisp dense mirror fracture network (Crimson node style, 22 nodes, multi layer bright breaks)
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  const fNodes = Array.from({ length: 22 }, () => [rng() * size, rng() * size]);
  for (let i = 0; i < fNodes.length; i++) {
    const sorted = fNodes
      .map(([nx, ny], j) => ({ j, d: Math.hypot(nx - fNodes[i][0], ny - fNodes[i][1]) }))
      .sort((a, b) => a.d - b.d)
      .slice(1, 4);
    sorted.forEach(({ j }) => {
      const [x1, y1] = fNodes[i], [x2, y2] = fNodes[j];
      const path = jaggedPath(rng, x1, y1, x2, y2, 5);
      strokePath(ctx, path, size * 0.009, 'rgba(255,255,255,0.9)'); // primary glass break
      strokePath(ctx, path, size * 0.0035, rgba(accent, 0.72));
      strokePath(ctx, path, size * 0.0012, 'rgba(255,255,255,0.55)');
    });
  }

  // Bright crystal slab streaks + prism refractions (dense like sub-cracks)
  for (let i = 0; i < 28; i++) {
    const x = rng() * size, y = rng() * size;
    const ang = rng() * Math.PI * 2;
    const len = size * (0.07 + rng() * 0.09);
    const dx = Math.cos(ang) * len, dy = Math.sin(ang) * len * 0.28;
    ctx.strokeStyle = 'rgba(240,230,255,0.78)';
    ctx.lineWidth = size * (0.0011 + rng() * 0.0016);
    ctx.beginPath();
    ctx.moveTo(x - dx * 0.55, y - dy * 0.55);
    ctx.lineTo(x + dx * 0.55, y + dy * 0.55);
    ctx.stroke();
    if (rng() > 0.35) {
      ctx.strokeStyle = 'rgba(255,255,255,0.42)';
      ctx.lineWidth *= 0.4;
      ctx.beginPath();
      ctx.moveTo(x - dx * 0.5, y - dy * 0.5);
      ctx.lineTo(x + dx * 0.5, y + dy * 0.5);
      ctx.stroke();
    }
  }

  // Dense violet shard cores + internal glow (Crimson hotspot style)
  for (let i = 0; i < 42; i++) {
    const x = rng() * size, y = rng() * size;
    const r = (0.012 + rng() * 0.028) * size;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,248,255,0.95)');
    g.addColorStop(0.28, rgba(accent, 0.82));
    g.addColorStop(0.65, rgba(aura, 0.38));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  // Fine micro fractures + high freq crystal grain (dense like crimson sub + hotspots)
  ctx.strokeStyle = rgba(accent, 0.32);
  ctx.lineWidth = size * 0.00055;
  for (let i = 0; i < 36; i++) {
    let x = rng() * size, y = rng() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 6; s++) {
      x += (rng() - 0.5) * size * 0.06;
      y += (rng() - 0.5) * size * 0.045;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  for (let i = 0; i < 280; i++) {
    const x = rng() * size, y = rng() * size;
    const a = rng() * 0.08 + 0.025;
    ctx.fillStyle = `rgba(200,180,255,${a})`;
    ctx.fillRect(x, y, 0.55, 0.55);
  }

  // Research-inspired dominant mirror basin (0829D512 + Glass Mirror refs in orbit sheets): one large bright reflective "eye" zone with radial streaks
  const basinX = 0.35 * size + rng() * 0.3 * size;
  const basinY = 0.35 * size + rng() * 0.3 * size;
  const basinR = (0.12 + rng() * 0.06) * size;
  const basinGrad = ctx.createRadialGradient(basinX, basinY, basinR * 0.15, basinX, basinY, basinR);
  basinGrad.addColorStop(0, 'rgba(255,255,255,0.85)');
  basinGrad.addColorStop(0.35, 'rgba(180,210,255,0.65)');
  basinGrad.addColorStop(0.7, 'rgba(100,140,200,0.25)');
  basinGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = basinGrad;
  ctx.fillRect(0, 0, size, size);
  // radial reflection streaks from the basin
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = size * 0.0018;
  for (let s = 0; s < 8; s++) {
    const ang = (s / 8) * Math.PI * 2 + (rng() - 0.5) * 0.3;
    ctx.beginPath();
    ctx.moveTo(basinX, basinY);
    ctx.lineTo(basinX + Math.cos(ang) * basinR * 1.1, basinY + Math.sin(ang) * basinR * 0.6);
    ctx.stroke();
  }
}

// ── Dead-channel signal storm (Dark Static) ──────────────────────────────────
// The reference reads as a violet lightning-storm world, NOT a grey dead rock —
// bright purple wire-vein arcs running across a near-black surface.
function paintDeadRock(ctx, rng, base, accent, size) {
  ctx.fillStyle = '#010103';
  ctx.fillRect(0, 0, size, size);

  // Research-inspired electric veins + rect debris (IMG_6331, 6120... refs for Dark Static)
  // extra main purple lightning conduits + floating rect "signal" marks
  ctx.strokeStyle = 'rgba(160,90,255,0.75)';
  ctx.lineWidth = size * 0.004;
  for (let v = 0; v < 6; v++) {
    const x1 = rng() * size, y1 = rng() * size;
    const x2 = x1 + (rng()-0.5)*0.6*size, y2 = y1 + (rng()-0.5)*0.4*size;
    const p = jaggedPath(rng, x1, y1, x2, y2, 4);
    strokePath(ctx, p, size * 0.004, 'rgba(170,100,255,0.65)');
    strokePath(ctx, p, size * 0.0015, 'rgba(220,180,255,0.5)');
  }
  // small rect debris suggestion (dark floating blocks)
  ctx.fillStyle = 'rgba(8,2,18,0.9)';
  for (let r = 0; r < 14; r++) {
    const rx = rng() * size, ry = rng() * size;
    ctx.fillRect(rx, ry, 4 + rng()*8, 3 + rng()*5);
  }

  // Dense black-purple corrupted storm bands + rot basins (Crimson continent + crack density)
  for (let b = 0; b < 11; b++) {
    const cy = (0.04 + b * 0.085 + rng() * 0.03) * size;
    const bh = (0.038 + rng() * 0.03) * size;
    const g = ctx.createLinearGradient(0, cy - bh, 0, cy + bh);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, 'rgba(5,1,12,0.92)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  for (let i = 0; i < 11; i++) {
    const x = rng() * size, y = rng() * size;
    const r = (0.09 + rng() * 0.15) * size;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(1,0,4,0.92)');
    g.addColorStop(0.55, 'rgba(5,2,12,0.55)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  // Dense digital scars + static breaks (node network + multi layer like crimson)
  ctx.lineCap = 'butt';
  const scarNodes = Array.from({ length: 19 }, () => [rng() * size, rng() * size]);
  for (let i = 0; i < scarNodes.length; i++) {
    const sorted = scarNodes
      .map(([nx, ny], j) => ({ j, d: Math.hypot(nx - scarNodes[i][0], ny - scarNodes[i][1]) }))
      .sort((a, b) => a.d - b.d)
      .slice(1, 4);
    sorted.forEach(({ j }) => {
      let x = scarNodes[i][0], y = scarNodes[i][1];
      ctx.strokeStyle = 'rgba(0,0,0,0.95)';
      ctx.lineWidth = size * (0.0035 + rng() * 0.0025);
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let s = 0; s < 5; s++) {
        x += (rng() - 0.5) * size * 0.18;
        y += (rng() - 0.5) * size * 0.07;
        ctx.lineTo(x, y);
        if (rng() > 0.5) { x += (rng()-0.5)*11; y += (rng()-0.5)*5; ctx.moveTo(x,y); }
      }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(135,90,255,0.75)';
      ctx.lineWidth = size * 0.0013;
      ctx.beginPath();
      ctx.moveTo(x-1, y-2);
      ctx.lineTo(x+2, y+1);
      ctx.stroke();
    });
  }

  // Dark electric veins + glitch swarms (dense like sub-cracks + hotspots)
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const nodes = Array.from({ length: 20 }, () => [rng() * size, rng() * size]);
  for (let i = 0; i < nodes.length; i++) {
    const sorted = nodes
      .map(([nx, ny], j) => ({ j, d: Math.hypot(nx - nodes[i][0], ny - nodes[i][1]) }))
      .sort((a, b) => a.d - b.d)
      .slice(1, 5);
    sorted.forEach(({ j }) => {
      const path = jaggedPath(rng, nodes[i][0], nodes[i][1], nodes[j][0], nodes[j][1], 8);
      strokePath(ctx, path, size * 0.012, 'rgba(0,0,0,0.85)');
      strokePath(ctx, path, size * 0.0045, 'rgba(80,50,155,0.58)');
      strokePath(ctx, path, size * 0.002, 'rgba(175,135,255,0.82)');
    });
  }
  for (let i = 0; i < 58; i++) {
    const x = rng() * size, y = rng() * size;
    const r = (0.01 + rng() * 0.032) * size;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,242,255,0.88)');
    g.addColorStop(0.32, rgba(accent, 0.58));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    if (rng() > 0.45) {
      const h = ctx.createRadialGradient(x, y, r*0.28, x, y, r*1.7);
      h.addColorStop(0, 'rgba(3,0,8,0.55)');
      h.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = h;
      ctx.fillRect(0, 0, size, size);
    }
  }

  // Heavy static speckle + broadcast lines (Crimson hotspot density)
  for (let i = 0; i < 580; i++) {
    const x = rng() * size, y = rng() * size;
    const bright = rng() * 0.82;
    const a = 0.25 + rng() * 0.55;
    ctx.fillStyle = `rgba(${Math.floor(bright*110+22)},${Math.floor(bright*65+5)},${Math.floor(bright*255)},${a})`;
    ctx.fillRect(x, y, 0.85 + rng()*1.7, 0.75 + rng()*1.3);
  }
  for (let b = 0; b < 7; b++) {
    const y = (0.07 + b * 0.13 + rng() * 0.025) * size;
    ctx.fillStyle = 'rgba(65,50,125,0.08)';
    ctx.fillRect(0, y, size, 1.1 + rng() * 1.6);
  }
}

function paintEmerald(ctx, rng, base, accent, size) {
  ctx.fillStyle = '#010604';
  ctx.fillRect(0, 0, size, size);

  // Dense emerald-gold continent / mirror-basin masses — Crimson-like density with illusion identity
  // 9+ irregular plates + overlapping radials for real geographic structure
  for (let i = 0; i < 11; i++) {
    const x = rng() * size, y = rng() * size;
    const r = (0.10 + rng() * 0.18) * size;
    const g = ctx.createRadialGradient(x, y, r * 0.15, x, y, r * 1.1);
    g.addColorStop(0, 'rgba(2,16,9,0.65)');
    g.addColorStop(0.5, rgba(base, 0.22));
    g.addColorStop(0.85, rgba(accent, 0.12));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  // Embedded false-azure ghost continents — distinct misread shores, heavily fractured
  const falsePatches = Array.from({ length: 5 }, () => [rng() * size, rng() * size]);
  falsePatches.forEach(([x, y]) => {
    const r = (0.08 + rng() * 0.12) * size;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r * 1.2);
    g.addColorStop(0, 'rgba(60,155,255,0.32)');
    g.addColorStop(0.5, 'rgba(50,130,235,0.15)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  });

  // Gold Anunnaki filament networks — dense lattice like crimson cracks but golden/intentional
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const gold = '#c9a24a';
  const goldNodes = Array.from({ length: 18 }, () => [rng() * size, rng() * size]);
  for (let i = 0; i < goldNodes.length; i++) {
    const sorted = goldNodes
      .map(([nx, ny], j) => ({ j, d: Math.hypot(nx - goldNodes[i][0], ny - goldNodes[i][1]) }))
      .sort((a, b) => a.d - b.d)
      .slice(1, 4);
    sorted.forEach(({ j }) => {
      const [x1, y1] = goldNodes[i], [x2, y2] = goldNodes[j];
      const path = jaggedPath(rng, x1, y1, x2, y2, 6);
      strokePath(ctx, path, size * 0.0028, 'rgba(201,162,74,0.72)');
      strokePath(ctx, path, size * 0.0011, 'rgba(235,215,160,0.48)');
    });
  }

  // Primary mirror fracture network — Crimson-dense (22 nodes, nearest 3-4, multi-layer)
  const fNodes = Array.from({ length: 22 }, () => [rng() * size, rng() * size]);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < fNodes.length; i++) {
    const sorted = fNodes
      .map(([nx, ny], j) => ({ j, d: Math.hypot(nx - fNodes[i][0], ny - fNodes[i][1]) }))
      .sort((a, b) => a.d - b.d)
      .slice(1, 4);
    sorted.forEach(({ j }) => {
      const [x1, y1] = fNodes[i], [x2, y2] = fNodes[j];
      const path = jaggedPath(rng, x1, y1, x2, y2, 8);
      // deep mirror cut
      strokePath(ctx, path, size * 0.014, 'rgba(0,5,3,0.95)');
      // emerald edge highlight
      strokePath(ctx, path, size * 0.0065, rgba(accent, 0.78));
      // gold inlay (Anunnaki repair)
      if ((i + j) % 3 === 0) strokePath(ctx, path, size * 0.0022, 'rgba(201,162,74,0.68)');
      // bright reveal core
      if ((i + j) % 4 === 1) strokePath(ctx, path, size * 0.0009, 'rgba(220,255,245,0.9)');
    });
    // Mirror-basin "pool" at nodes (illusion collapse spots)
    const pr = (0.032 + rng() * 0.048) * size;
    const pg = ctx.createRadialGradient(fNodes[i][0], fNodes[i][1], 0, fNodes[i][0], fNodes[i][1], pr);
    pg.addColorStop(0, 'rgba(255,255,255,0.55)');
    pg.addColorStop(0.3, rgba(accent, 0.35));
    pg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = pg;
    ctx.fillRect(0, 0, size, size);
  }

  // Sub-fractures + pressure correction lines (Crimson sub-crack density)
  for (let i = 0; i < 38; i++) {
    const a = fNodes[i % fNodes.length];
    const ang = rng() * Math.PI * 2;
    const len = size * (0.035 + rng() * 0.08);
    const path = jaggedPath(rng, a[0], a[1], a[0] + Math.cos(ang) * len, a[1] + Math.sin(ang) * len, 5);
    strokePath(ctx, path, size * 0.0045, rgba(accent, 0.38));
    strokePath(ctx, path, size * 0.0014, 'rgba(255,255,255,0.22)');
  }

  // Placed memory shard clusters + floating gold fragments (intentional, not random)
  const clusterCenters = [[0.22, 0.29], [0.68, 0.51], [0.35, 0.74], [0.78, 0.33]];
  clusterCenters.forEach(([cx, cy]) => {
    const bx = cx * size, by = cy * size;
    for (let k = 0; k < 6; k++) {
      const ox = (rng() - 0.5) * 42, oy = (rng() - 0.5) * 32;
      const x = bx + ox, y = by + oy;
      ctx.strokeStyle = 'rgba(255,255,255,0.58)';
      ctx.lineWidth = size * 0.0016;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rng()-0.5)*29, y + (rng()-0.5)*19);
      ctx.lineTo(x + (rng()-0.5)*21, y + (rng()-0.5)*25);
      ctx.closePath();
      ctx.stroke();
      ctx.strokeStyle = rgba(gold, 0.45);
      ctx.lineWidth *= 0.55;
      ctx.stroke();
    }
  });

  // Illusion-collapse rings + warped basin arcs (large, readable, Crimson-like)
  ctx.strokeStyle = 'rgba(110,255,195,0.38)';
  ctx.lineWidth = size * 0.0026;
  for (let i = 0; i < 5; i++) {
    const cx = (0.25 + rng() * 0.5) * size;
    const cy = (0.25 + rng() * 0.5) * size;
    const r = (0.18 + rng() * 0.11) * size;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0.4 + i * 0.25, 2.4 + rng() * 0.7);
    ctx.stroke();
    // inner dark collapse
    ctx.strokeStyle = 'rgba(0,5,3,0.65)';
    ctx.lineWidth = size * 0.0012;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.65, 0.2, 2.8);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(110,255,195,0.38)';
    ctx.lineWidth = size * 0.0026;
  }

  // High-frequency interference grain + reveal hotspots (Crimson hotspot density)
  for (let i = 0; i < 320; i++) {
    const x = rng() * size, y = rng() * size;
    const a = rng() * 0.07 + 0.02;
    ctx.fillStyle = `rgba(120,255,195,${a})`;
    ctx.fillRect(x, y, 0.6, 0.6);
  }
  for (let i = 0; i < 48; i++) {
    const x = rng() * size, y = rng() * size;
    const r = (rng() * 0.07 + 0.015) * size;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.6)');
    g.addColorStop(0.35, rgba(accent, 0.32));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  // Research-inspired refinements (IMG_6330 labeled Emerald, 1C02B7F0, 94E81A57 top, 0829 mirror basin refs):
  // more tower/spire dark marks on landmasses + extra emphasis on large mirror-basin pools
  ctx.fillStyle = 'rgba(0,4,2,0.85)';
  for (let i = 0; i < 7; i++) {
    const cx = rng() * size, cy = rng() * size;
    // vertical spire/tower cluster
    for (let t = 0; t < 3; t++) {
      const tx = cx + (rng()-0.5)*0.05*size;
      ctx.fillRect(tx - 1.5, cy - (0.03 + rng()*0.05)*size, 3, (0.03 + rng()*0.06)*size);
    }
  }
  // extra bright core basins (stronger "mirror-basin" from concepts)
  for (let i = 0; i < 3; i++) {
    const bx = (0.25 + rng()*0.5) * size;
    const by = (0.25 + rng()*0.5) * size;
    const br = (0.06 + rng()*0.04) * size;
    const bg = ctx.createRadialGradient(bx, by, br*0.1, bx, by, br);
    bg.addColorStop(0, 'rgba(200,255,240,0.75)');
    bg.addColorStop(0.4, 'rgba(80,220,170,0.45)');
    bg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);
  }
}

function paintFractured(ctx, rng, base, accent, size) {
  ctx.fillStyle = '#090503';
  ctx.fillRect(0, 0, size, size);

  // Broken dimensional plates — dense Crimson-style (many plates, grids, cracks)
  const plateCenters = Array.from({ length: 16 }, () => [rng() * size, rng() * size]);
  plateCenters.forEach(([x, y]) => {
    const w = (0.08 + rng() * 0.13) * size;
    const h = (0.05 + rng() * 0.09) * size;
    const rot = (rng() - 0.5) * 1.7;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = rgba(base, 0.24 + rng() * 0.16);
    ctx.fillRect(-w/2, -h/2, w, h);
    ctx.fillStyle = 'rgba(3,1,0,0.58)';
    ctx.fillRect(-w*0.35, -h*0.28, w*0.7, h*0.56);
    // warped tile grids inside
    ctx.strokeStyle = rgba(accent, 0.35 + rng() * 0.2);
    ctx.lineWidth = size * 0.0008;
    for (let tx = 0; tx < 4; tx++) {
      ctx.beginPath();
      ctx.moveTo(-w*0.38 + tx * w*0.26, -h*0.22);
      ctx.lineTo(-w*0.38 + tx * w*0.26, h*0.18);
      ctx.stroke();
    }
    ctx.strokeStyle = rgba(accent, 0.52);
    ctx.lineWidth = size * 0.0014;
    ctx.strokeRect(-w/2, -h/2, w, h);
    ctx.restore();
  });

  // Dense void cracks + geometry shells (Crimson node network density)
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const crackNodes = Array.from({ length: 18 }, () => [rng() * size, rng() * size]);
  for (let i = 0; i < crackNodes.length; i++) {
    const sorted = crackNodes
      .map(([nx, ny], j) => ({ j, d: Math.hypot(nx - crackNodes[i][0], ny - crackNodes[i][1]) }))
      .sort((a, b) => a.d - b.d)
      .slice(1, 4);
    sorted.forEach(({ j }) => {
      const path = jaggedPath(rng, crackNodes[i][0], crackNodes[i][1], crackNodes[j][0], crackNodes[j][1], 7);
      strokePath(ctx, path, size * 0.015, 'rgba(0,0,0,0.92)');
      strokePath(ctx, path, size * 0.006, rgba(accent, 0.52));
      strokePath(ctx, path, size * 0.002, 'rgba(255,225,165,0.7)');
    });
  }

  // Warped grid pieces + broken shells (dense like sub-cracks + hotspots)
  ctx.strokeStyle = rgba(accent, 0.42);
  ctx.lineWidth = size * 0.0012;
  for (let i = 0; i < 22; i++) {
    const x = rng() * size, y = rng() * size;
    const s = (0.04 + rng() * 0.06) * size;
    const rot = (rng() - 0.5) * 0.85;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.rect(-s*0.5, -s*0.42, s, s*0.84);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-s*0.28, -s*0.12);
    ctx.lineTo(s*0.18, s*0.22);
    ctx.stroke();
    ctx.restore();
  }

  // Unstable layered surface fragments + extra bridge lines
  for (let i = 0; i < 14; i++) {
    const x = rng() * size, y = rng() * size;
    const w = (0.06 + rng() * 0.1) * size;
    const h = (0.03 + rng() * 0.05) * size;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((rng() - 0.5) * 1.1);
    ctx.strokeStyle = 'rgba(255,195,115,0.22)';
    ctx.lineWidth = size * 0.0018;
    ctx.strokeRect(-w/2, -h/2, w, h);
    ctx.restore();
  }
  ctx.strokeStyle = rgba(accent, 0.58);
  ctx.lineWidth = size * 0.0006;
  for (let i = 0; i < 14; i++) {
    let x = rng() * size, y = rng() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 4; s++) {
      x += (rng() - 0.5) * size * 0.14;
      y += (rng() - 0.5) * size * 0.09;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

function paintMidnight(ctx, rng, base, accent, size) {
  ctx.fillStyle = '#01040a';
  ctx.fillRect(0, 0, size, size);
  // Dense dark canopy + eye glows (Crimson-like density for midnight stalker wilds)
  for (let i = 0; i < 14; i++) {
    const x = rng() * size, y = rng() * size;
    const r = (0.09 + rng() * 0.15) * size;
    const g = ctx.createRadialGradient(x, y, r*0.18, x, y, r);
    g.addColorStop(0, 'rgba(0,2,7,0.78)');
    g.addColorStop(0.55, rgba(base, 0.16));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  for (let i = 0; i < 32; i++) {
    const x = rng() * size, y = rng() * size;
    const r = (0.0045 + rng() * 0.012) * size;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(accent, 0.55));
    g.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  // Dense trail/eye networks + mist (node style)
  const nodes = Array.from({ length: 15 }, () => [rng() * size, rng() * size]);
  for (let i = 0; i < nodes.length; i++) {
    const sorted = nodes.map(([nx,ny],j)=>({j,d:Math.hypot(nx-nodes[i][0],ny-nodes[i][1])})).sort((a,b)=>a.d-b.d).slice(1,3);
    sorted.forEach(({j})=>{
      const path = jaggedPath(rng, nodes[i][0], nodes[i][1], nodes[j][0], nodes[j][1], 5);
      strokePath(ctx, path, size*0.0032, rgba(accent,0.42));
    });
  }
  for (let i = 0; i < 36; i++) {
    const x = rng()*size, y=rng()*size;
    const r = (rng()*0.05+0.01)*size;
    const g = ctx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,'rgba(85,135,215,0.62)');
    g.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0,0,size,size);
  }
  // Fine undergrowth lines
  ctx.strokeStyle = rgba(accent, 0.25);
  ctx.lineWidth = size * 0.0006;
  for (let i = 0; i < 16; i++) {
    let x = rng()*size, y = rng()*size;
    ctx.beginPath(); ctx.moveTo(x,y);
    for (let s=0; s<4; s++) { x += (rng()-0.5)*size*0.06; y += rng()*size*0.05; ctx.lineTo(x,y); }
    ctx.stroke();
  }
}

function paintFalseAzure(ctx, rng, base, accent, size) {
  ctx.fillStyle = '#061424';
  ctx.fillRect(0, 0, size, size);
  // Dense skyglass platforms + reflection recursion (Crimson density for false paradise)
  for (let i = 0; i < 12; i++) {
    const x = rng() * size, y = rng() * size;
    const r = (0.07 + rng() * 0.11) * size;
    const g = ctx.createRadialGradient(x, y, r*0.18, x, y, r);
    g.addColorStop(0, 'rgba(3,9,16,0.72)');
    g.addColorStop(0.5, rgba(base, 0.18));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  // Gold spiral roads + perfect mirrors (dense arcs + lines)
  ctx.lineCap = 'round';
  for (let i = 0; i < 16; i++) {
    const x = rng()*size, y = rng()*size;
    const r = (0.035 + rng()*0.06)*size;
    ctx.strokeStyle = rgba(accent, 0.36 + rng()*0.18);
    ctx.lineWidth = size * 0.0013;
    ctx.beginPath();
    ctx.arc(x, y, r, rng()*Math.PI*2, rng()*Math.PI*2 + 2.1);
    ctx.stroke();
  }
  for (let i = 0; i < 12; i++) {
    let x = rng()*size, y = rng()*size;
    ctx.strokeStyle = 'rgba(255,220,150,0.3)';
    ctx.lineWidth = size * 0.0008;
    ctx.beginPath(); ctx.moveTo(x,y);
    for (let s=0; s<3; s++) { x += (rng()-0.5)*size*0.11; y += (rng()-0.5)*size*0.07; ctx.lineTo(x,y); }
    ctx.stroke();
  }
  // False horizon artifacts + loop grain (dense small + speckle)
  for (let i = 0; i < 24; i++) {
    const x = rng()*size, y = rng()*size;
    const r = (0.015 + rng()*0.025)*size;
    const g = ctx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0, 'rgba(255,240,190,0.38)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0,0,size,size);
  }
  for (let i = 0; i < 195; i++) {
    const x = rng()*size, y = rng()*size;
    ctx.fillStyle = `rgba(210,195,130,${0.025 + rng()*0.05})`;
    ctx.fillRect(x,y,0.45,0.45);
  }
}

// ── Generic fallback ───────────────────────────────────────────────────────────
function paintGenericSurface(ctx, rng, base, accent, aura, size) {
  ctx.fillStyle = '#030208';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 12; i++) {
    const x = rng() * size, y = rng() * size;
    const r = (rng() * 0.38 + 0.14) * size;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(base, 0.18));
    g.addColorStop(1, rgba(base, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  for (let i = 0; i < 90; i++) {
    const x = rng() * size, y = rng() * size;
    const r = (rng() * 0.16 + 0.025) * size;
    const pick = rng();
    const c    = pick > 0.55 ? base : pick > 0.22 ? accent : aura;
    const a    = rng() * 0.50 + 0.08;
    const g    = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0,   rgba(c, a));
    g.addColorStop(0.5, rgba(c, a * 0.38));
    g.addColorStop(1,   rgba(c, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (let i = 0; i < 24; i++) {
    ctx.lineWidth   = size * (rng() * 0.0072 + 0.0018);
    ctx.strokeStyle = `rgba(0,0,0,${0.44 + rng() * 0.42})`;
    ctx.beginPath();
    let x = rng() * size, y = rng() * size;
    ctx.moveTo(x, y);
    for (let s = 0; s < 5 + (rng() * 6 | 0); s++) {
      x += (rng() - 0.5) * size * 0.20;
      y += (rng() - 0.5) * size * 0.20;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  for (let i = 0; i < 16; i++) {
    ctx.lineWidth   = size * (rng() * 0.0024 + 0.0007);
    ctx.strokeStyle = rgba(accent, 0.60 + rng() * 0.25);
    ctx.beginPath();
    let x = rng() * size, y = rng() * size;
    ctx.moveTo(x, y);
    for (let s = 0; s < 4 + (rng() * 5 | 0); s++) {
      x += (rng() - 0.5) * size * 0.16;
      y += (rng() - 0.5) * size * 0.16;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

export function createPlanetMaterial(world) {
  const surface = createPlanetSurfaceTexture(world);
  // World-type PBR identity — each planet feels materially distinct
  const pbr = {
    'crimson-void': { roughness: 0.36, metalness: 0.15, ei: 0.82 }, // molten lava
    'azure-gate':   { roughness: 0.64, metalness: 0.07, ei: 0.72 }, // ocean/cloud
    'glass-void':   { roughness: 0.08, metalness: 0.88, ei: 0.88 }, // crystalline mirror
    'dark-static':  { roughness: 0.86, metalness: 0.03, ei: 0.68 }, // dead rock / signal storm
    'emerald-void': { roughness: 0.28, metalness: 0.52, ei: 0.78 }, // illusion mirror
    'azure-gate':   { roughness: 0.58, metalness: 0.18, ei: 0.76 }, // threshold obsidian + gold

    'fractured-void': { roughness: 0.72, metalness: 0.24, ei: 0.68 },
    'midnight-layer': { roughness: 0.86, metalness: 0.08, ei: 0.58 },
    'false-azure':  { roughness: 0.34, metalness: 0.32, ei: 0.66 },
  }[world.id] || { roughness: 0.52, metalness: 0.28, ei: 0.68 };

  return new THREE.MeshStandardMaterial({
    // Brighter base albedo (was 0.085) so planets and details are easier to read without losing the dark-void terminator look
    color: new THREE.Color(world.color).multiplyScalar(0.14),
    map: surface,
    emissive: new THREE.Color(world.color),
    emissiveMap: surface,
    emissiveIntensity: pbr.ei,
    bumpMap: surface,
    bumpScale: 0.095,   // stronger displacement illusion — rougher, rockier terrain
    roughness: pbr.roughness,
    metalness: pbr.metalness
  });
}

export function createAtmosphereMaterial(world) {
  return new THREE.MeshBasicMaterial({
    color: world.accent,
    transparent: true,
    opacity: 0.12,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
}

// Physically-inspired fresnel limb atmosphere — brightens at planet edge like a real atmosphere
export function createFresnelAtmosphereMaterial(world) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    uniforms: {
      color:     { value: new THREE.Color(world.accent) },
      intensity: { value: 0.65 },
      power:     { value: 3.8 },
      // World-space direction toward the system sun (DirectionalLight at (-14,8,6))
      lightDir:  { value: new THREE.Vector3(-0.82, 0.47, 0.35) }
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vWorldNormal;
      void main() {
        vNormal      = normalize(normalMatrix * normal);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewDir  = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3  color;
      uniform float intensity;
      uniform float power;
      uniform vec3  lightDir;
      varying vec3  vNormal;
      varying vec3  vViewDir;
      varying vec3  vWorldNormal;
      void main() {
        float fresnel = pow(1.0 - abs(dot(vNormal, vViewDir)), power);
        // Physically-lit limb: bright on the sun-facing edge, near-dark in shadow —
        // reads as a real atmosphere catching light, not a neon outline.
        float lit = clamp(dot(vWorldNormal, normalize(lightDir)) * 0.5 + 0.5, 0.0, 1.0);
        float rim = fresnel * mix(0.10, 1.0, lit);
        gl_FragColor = vec4(color * 1.18, rim * intensity);
      }
    `
  });
}

export function createBackdropMaterial(topColor = '#040408', bottomColor = '#250816') {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      colorTop:    { value: new THREE.Color(topColor) },
      colorBottom: { value: new THREE.Color(bottomColor) },
      pulse:       { value: 0.2 }
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3  colorTop;
      uniform vec3  colorBottom;
      uniform float pulse;
      varying vec3  vWorld;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1); p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float smoothNoise(vec3 p) {
        vec3 i = floor(p); vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash(i),            hash(i+vec3(1,0,0)), f.x),
              mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)), f.x), f.y),
          mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)), f.x),
              mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)), f.x), f.y), f.z);
      }

      void main() {
        vec3  dir = normalize(vWorld);
        float h   = dir.y * 0.5 + 0.5;

        // Deep space — near-black base with only a faint cool/warm gradient
        // Even brighter base + richer nebula for stronger cosmos / outer void presence
        vec3 color = mix(colorBottom, colorTop, pow(h, 0.72)) * 0.82;

        // Low-frequency structure drives both nebula and star clustering
        float n1 = smoothNoise(dir * 2.6 + vec3(1.2, 0.6, 2.4));
        float n2 = smoothNoise(dir * 4.7 + vec3(3.3, 1.3, 0.7));
        float n3 = smoothNoise(dir * 3.5 + vec3(0.4, 4.2, 1.6));
        float n4 = smoothNoise(dir * 6.0 + vec3(2.1, 0.8, 3.8));
        float galaxy = smoothstep(0.36, 0.0, abs(dir.y + 0.04)); // diffuse band near horizon

        // Desaturated, dusty nebula volumes — more present for stronger cosmos realism
        color += vec3(0.32, 0.09, 0.13) * pow(max(0.0, n1*n2 - 0.36), 2.4) * 0.28 * (1.0 - h);
        color += vec3(0.08, 0.12, 0.30) * pow(max(0.0, n2*n3 - 0.42), 2.8) * 0.22;
        color += vec3(0.18, 0.10, 0.26) * pow(max(0.0, n3*n4 - 0.48), 3.2) * 0.16;

        // Dark dust lanes — subtract along the band so distance reads as occlusion
        float dustLane = pow(max(0.0, n1*n4 - 0.30), 1.6) * galaxy;
        color *= 1.0 - dustLane * 0.5;

        // Faint galactic glow threaded with dust (boosted)
        color += vec3(0.28, 0.32, 0.50) * galaxy * (0.06 + n2 * 0.065);

        // Natural clustering — stars crowd the band and nebula knots, sparse elsewhere
        float cluster = clamp(galaxy * 0.8 + n1 * 0.7, 0.0, 1.0);

        // — Star field — 3 tiers as crisp circular point discs, density-modulated —
        // Even brighter / denser for improved cosmos (tweaked per feedback)
        // Tier 1: dense micro-stars, cool blue-white
        float s1 = hash(floor(dir * 320.0));
        vec3  f1 = fract(dir * 320.0) - 0.5;
        float d1 = min(length(f1.xy), min(length(f1.xz), length(f1.yz)));
        color += vec3(0.70, 0.81, 1.0) * step(0.990, s1)
                 * smoothstep(0.13, 0.0, d1)
                 * (0.42 + 0.15 * sin(pulse * 16.0 + s1 * 49.0)) * mix(0.45, 1.0, cluster);

        // Tier 2: medium stars, warm/cool split
        float s2  = hash(floor(dir * 165.0) + 6.1);
        vec3  f2  = fract(dir * 165.0) - 0.5;
        float d2  = min(length(f2.xy), min(length(f2.xz), length(f2.yz)));
        vec3  sc2 = mix(vec3(1.0, 0.88, 0.66), vec3(0.66, 0.81, 1.0), fract(s2 * 14.7));
        color += sc2 * step(0.980, s2)
                 * smoothstep(0.085, 0.0, d2)
                 * (0.55 + 0.15 * sin(pulse * 8.5 + s2 * 63.0)) * mix(0.65, 1.0, cluster);

        // Tier 3: rare bright giants — higher for more presence
        float s3  = hash(floor(dir * 88.0) + 2.8);
        vec3  f3  = fract(dir * 88.0) - 0.5;
        float d3  = min(length(f3.xy), min(length(f3.xz), length(f3.yz)));
        vec3  sc3 = mix(vec3(1.0, 0.96, 0.80), vec3(0.74, 0.86, 1.0), fract(s3 * 10.3));
        float b3  = step(0.972, s3) * (1.0 + 0.34 * sin(pulse * 5.8 + s3 * 77.0));
        color += sc3 * b3 * smoothstep(0.065, 0.0, d3) * 0.55;

        gl_FragColor = vec4(color, 1.0);
      }
    `
  });
}

// ── helpers ──────────────────────────────────────────────────────────────────

// FNV-1a 32-bit hash — converts a world ID string to a deterministic integer seed
function hashStr(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h  = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

// XorShift32 PRNG — fast, good distribution, deterministic from seed
function makePrng(seed) {
  let s = (seed || 1) >>> 0;
  return function () {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 0x100000000;
  };
}

// Build a slightly jagged path (midpoint displacement) to avoid perfectly straight edges
function jaggedPath(rng, x1, y1, x2, y2, segments) {
  const jitterScale = Math.hypot(x2 - x1, y2 - y1) * 0.12;
  const pts = [[x1, y1]];
  for (let s = 1; s < segments; s++) {
    const t  = s / segments;
    const jx = (rng() - 0.5) * jitterScale;
    const jy = (rng() - 0.5) * jitterScale;
    pts.push([x1 + (x2 - x1) * t + jx, y1 + (y2 - y1) * t + jy]);
  }
  pts.push([x2, y2]);
  return pts;
}

// Stroke a precomputed path — lets multiple layers share one jagged line
function strokePath(ctx, pts, width, color) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.lineWidth   = width;
  ctx.strokeStyle = color;
  ctx.stroke();
}

function rgba(color, a) {
  return `rgba(${(color.r * 255) | 0},${(color.g * 255) | 0},${(color.b * 255) | 0},${a})`;
}

function blendToTransparent(cssColor, alpha) {
  // Parse rgb/rgba directly so we never hand an alpha string to THREE.Color
  // (which logs an "Alpha component will be ignored" warning).
  const m = String(cssColor).match(/rgba?\(([^)]+)\)/i);
  if (m) {
    const [r, g, b] = m[1].split(',').map((v) => parseFloat(v));
    return `rgba(${r | 0},${g | 0},${b | 0},${alpha})`;
  }
  const c = new THREE.Color(cssColor);
  return rgba(c, alpha);
}

function clamp(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

// ── Crack network texture ────────────────────────────────────────────────────
// Returns a canvas texture with a network of jagged glowing cracks on a
// transparent background. Used as a floor overlay so the terrain reads as
// fractured rather than flat. The cracks branch from a few seed points so
// they look organic, not gridded.
export function createCrackTexture(coreColor = '#ff3a5c', glowColor = 'rgba(255,80,110,0.55)', size = 1024) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(0,0,0,0)';
  ctx.clearRect(0, 0, size, size);

  const rng = makePrng(hashStr(coreColor + glowColor));
  const seedCount = 7;

  for (let s = 0; s < seedCount; s++) {
    const cx = rng() * size;
    const cy = rng() * size;
    const branches = 4 + Math.floor(rng() * 4);
    for (let b = 0; b < branches; b++) {
      const angle = rng() * Math.PI * 2;
      const length = size * (0.18 + rng() * 0.36);
      const ex = cx + Math.cos(angle) * length;
      const ey = cy + Math.sin(angle) * length;
      const path = jaggedPath(rng, cx, cy, ex, ey, 18);

      // Wide diffuse glow
      ctx.globalCompositeOperation = 'lighter';
      strokePath(ctx, path, 14 + rng() * 8, glowColor);
      // Medium glow
      strokePath(ctx, path, 5 + rng() * 3, blendCanvasColor(glowColor, 0.85));
      // Bright core
      strokePath(ctx, path, 1.6 + rng() * 1.2, coreColor);

      // Sub-branches
      const subCount = 2 + Math.floor(rng() * 3);
      for (let sb = 0; sb < subCount; sb++) {
        const t = 0.25 + rng() * 0.55;
        const px = path[Math.floor(t * path.length)][0];
        const py = path[Math.floor(t * path.length)][1];
        const subAng = angle + (rng() - 0.5) * 1.6;
        const subLen = length * (0.3 + rng() * 0.4);
        const sub = jaggedPath(rng, px, py, px + Math.cos(subAng) * subLen, py + Math.sin(subAng) * subLen, 10);
        strokePath(ctx, sub, 7 + rng() * 4, glowColor);
        strokePath(ctx, sub, 1.0 + rng() * 0.8, coreColor);
      }
    }
  }
  ctx.globalCompositeOperation = 'source-over';

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function blendCanvasColor(rgbaStr, alpha) {
  const m = String(rgbaStr).match(/rgba?\(([^)]+)\)/i);
  if (!m) return rgbaStr;
  const parts = m[1].split(',').map((v) => parseFloat(v));
  return `rgba(${parts[0] | 0},${parts[1] | 0},${parts[2] | 0},${alpha})`;
}

// ── Water surface caustic texture ────────────────────────────────────────────
// A subtle moiré of overlapping diagonal waves, used as an emissiveMap on the
// reflective water plane. Creates the impression of moving caustic light on a
// dark mirrored surface without paying the cost of real refraction.
export function createWaterSurfaceTexture(tintColor = '#ff4060', size = 512) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  // Dark base — the metallic floor still reads through, this is only for highlights
  ctx.fillStyle = '#020205';
  ctx.fillRect(0, 0, size, size);

  // Two crossing wave bands → diamond moiré
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 40; i++) {
    const y = (i / 40) * size;
    ctx.strokeStyle = blendCanvasColor(`rgba(${parseColorComponents(tintColor)},0.16)`, 0.12);
    ctx.lineWidth = 1.2 + Math.sin(i * 0.7) * 0.8;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y + Math.sin(i * 0.4) * 30);
    ctx.stroke();
  }
  for (let i = 0; i < 40; i++) {
    const x = (i / 40) * size;
    ctx.strokeStyle = blendCanvasColor(`rgba(${parseColorComponents(tintColor)},0.10)`, 0.08);
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + Math.sin(i * 0.5) * 30, size);
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function parseColorComponents(cssColor) {
  const c = new THREE.Color(cssColor);
  return `${(c.r * 255) | 0},${(c.g * 255) | 0},${(c.b * 255) | 0}`;
}

// ── Distant horizon silhouette backdrop ──────────────────────────────────────
// Paints a wide sky-gradient strip with a per-world skyline silhouette baked in.
// The strip is rendered on a far-back PlaneGeometry in each room, so the back
// of the scene reads as a distant terrain horizon instead of a flat wall.
export function createHorizonSilhouetteTexture(world, w = 2048, h = 512) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const sky      = world.skyAccent     || '#ff2a4e';
  const horizon  = world.horizonAccent || '#46050f';
  const ground   = world.groundTint    || '#080104';
  const accent   = world.accent        || sky;
  const rng      = makePrng(hashStr(world.id + '|horizon'));

  // Vertical sky gradient — bright accent at top, deeper horizon at the band
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
  skyGrad.addColorStop(0,    sky);
  skyGrad.addColorStop(0.55, horizon);
  skyGrad.addColorStop(0.62, blendToTransparentSafe(sky, 0.6));
  skyGrad.addColorStop(0.72, ground);
  skyGrad.addColorStop(1,    '#000000');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  // Bright horizon haze band (where ground meets sky)
  const haze = ctx.createLinearGradient(0, h * 0.5, 0, h * 0.7);
  haze.addColorStop(0,    'rgba(0,0,0,0)');
  haze.addColorStop(0.5,  blendToTransparentSafe(sky, 0.45));
  haze.addColorStop(1,    'rgba(0,0,0,0)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, w, h);

  // Distant star specks above the horizon
  for (let i = 0; i < 220; i++) {
    const x = rng() * w;
    const y = rng() * h * 0.55;
    const a = rng() * 0.5;
    ctx.fillStyle = `rgba(255,255,255,${a})`;
    ctx.fillRect(x, y, 1.2, 1.2);
  }

  // Per-world silhouette painter dispatch
  paintHorizonSilhouette(ctx, world.id, w, h, rng, ground, accent, sky);

  // Foreground atmospheric overlay — softens hard edges, ties to room fog tint
  const fog = ctx.createLinearGradient(0, h * 0.6, 0, h);
  fog.addColorStop(0, 'rgba(0,0,0,0)');
  fog.addColorStop(1, blendToTransparentSafe(ground, 0.85));
  ctx.fillStyle = fog;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function blendToTransparentSafe(cssColor, alpha) {
  const c = new THREE.Color(cssColor);
  return `rgba(${(c.r * 255) | 0},${(c.g * 255) | 0},${(c.b * 255) | 0},${alpha})`;
}

function paintHorizonSilhouette(ctx, worldId, w, h, rng, ground, accent, sky) {
  const groundY = h * 0.62;
  ctx.save();

  switch (worldId) {
    case 'crimson-void': {
      // Stepped ziggurat skyline: jagged pyramids + spires + a central temple silhouette
      ctx.fillStyle = ground;
      ctx.beginPath();
      ctx.moveTo(0, h);
      ctx.lineTo(0, groundY + 30);
      for (let x = 0; x < w; x += 6) {
        const noise = Math.sin(x * 0.013) * 8 + Math.sin(x * 0.041) * 4;
        ctx.lineTo(x, groundY + 30 + noise);
      }
      ctx.lineTo(w, h);
      ctx.fill();

      // Spires + ziggurats
      for (let i = 0; i < 36; i++) {
        const sx = (i / 36) * w + rng() * 20;
        const sh = 38 + rng() * 140;
        const sw = 14 + rng() * 38;
        if (i % 5 === 0) {
          // ziggurat
          ctx.fillStyle = '#0a0205';
          ctx.fillRect(sx - sw, groundY - sh * 0.4, sw * 2, sh * 0.4);
          ctx.fillRect(sx - sw * 0.7, groundY - sh * 0.75, sw * 1.4, sh * 0.35);
          ctx.fillRect(sx - sw * 0.4, groundY - sh, sw * 0.8, sh * 0.25);
          // glowing altar pinprick
          ctx.fillStyle = `rgba(255,${100 + rng() * 80},${80 + rng() * 50},0.9)`;
          ctx.fillRect(sx - 3, groundY - sh - 6, 6, 6);
        } else {
          // jagged spire
          ctx.fillStyle = '#070103';
          ctx.beginPath();
          ctx.moveTo(sx - sw / 3, groundY);
          ctx.lineTo(sx + (rng() - 0.5) * 8, groundY - sh);
          ctx.lineTo(sx + sw / 3, groundY);
          ctx.closePath();
          ctx.fill();
        }
      }
      // Hot horizon glow line just above the ground
      const glow = ctx.createLinearGradient(0, groundY - 14, 0, groundY + 18);
      glow.addColorStop(0, 'rgba(0,0,0,0)');
      glow.addColorStop(0.5, 'rgba(255,80,90,0.55)');
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, groundY - 14, w, 32);
      break;
    }

    case 'azure-gate': {
      // Submerged city skyline: stepped towers, gate arches, lit windows
      ctx.fillStyle = ground;
      ctx.fillRect(0, groundY, w, h - groundY);
      // City silhouette
      for (let i = 0; i < 42; i++) {
        const sx = (i / 42) * w + rng() * 18;
        const sh = 30 + rng() * 130;
        const sw = 12 + rng() * 32;
        ctx.fillStyle = '#01060f';
        ctx.fillRect(sx - sw / 2, groundY - sh, sw, sh);
        // antenna spire
        if (rng() > 0.7) {
          ctx.fillRect(sx - 1, groundY - sh - 12 - rng() * 14, 2, 14);
        }
        // lit windows
        for (let wi = 0; wi < 6; wi++) {
          if (rng() > 0.55) {
            const wy = groundY - sh + 8 + wi * 12;
            if (wy < groundY - 4) {
              ctx.fillStyle = `rgba(180,230,255,${0.4 + rng() * 0.4})`;
              ctx.fillRect(sx - sw / 2 + 4 + (rng() > 0.5 ? sw - 12 : 0), wy, 4, 4);
            }
          }
        }
      }
      // Gate arch silhouette dead center
      ctx.fillStyle = '#02091a';
      ctx.fillRect(w * 0.45, groundY - 180, 14, 180);
      ctx.fillRect(w * 0.45 + 100, groundY - 180, 14, 180);
      ctx.fillRect(w * 0.45 - 4, groundY - 192, 122, 14);
      // Gate glow
      ctx.fillStyle = 'rgba(80,200,255,0.4)';
      ctx.fillRect(w * 0.45 + 14, groundY - 178, 86, 176);
      // Gold shoreline glow
      const sgold = ctx.createLinearGradient(0, groundY - 6, 0, groundY + 10);
      sgold.addColorStop(0, 'rgba(0,0,0,0)');
      sgold.addColorStop(0.5, 'rgba(246,217,155,0.55)');
      sgold.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sgold;
      ctx.fillRect(0, groundY - 6, w, 16);
      break;
    }

    case 'glass-void': {
      // Tall sharp prism towers — bright violet crystals
      ctx.fillStyle = ground;
      ctx.fillRect(0, groundY, w, h - groundY);
      for (let i = 0; i < 48; i++) {
        const sx = (i / 48) * w + rng() * 16;
        const sh = 40 + rng() * 220;
        const sw = 8 + rng() * 26;
        ctx.fillStyle = '#0c0420';
        ctx.beginPath();
        ctx.moveTo(sx - sw / 2, groundY);
        ctx.lineTo(sx + (rng() - 0.5) * 6, groundY - sh);
        ctx.lineTo(sx + sw / 2, groundY);
        ctx.closePath();
        ctx.fill();
        // Violet glow stripe
        ctx.fillStyle = `rgba(180,140,255,${0.18 + rng() * 0.22})`;
        ctx.fillRect(sx - 1, groundY - sh + 8, 2, sh - 16);
        // Bright tip
        ctx.fillStyle = `rgba(220,200,255,${0.5 + rng() * 0.4})`;
        ctx.fillRect(sx - 2, groundY - sh, 4, 4);
      }
      break;
    }

    case 'dark-static': {
      // Lightning ridge — jagged silhouette with violet electric arcs above
      ctx.fillStyle = ground;
      ctx.beginPath();
      ctx.moveTo(0, h);
      ctx.lineTo(0, groundY);
      let y = groundY;
      for (let x = 0; x < w; x += 12) {
        y = groundY + Math.sin(x * 0.018) * 28 + (rng() - 0.5) * 30;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.fill();
      // Lightning arcs
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 0; i < 10; i++) {
        const sx = rng() * w;
        const sy = groundY - 80 - rng() * 100;
        const ex = sx + (rng() - 0.5) * 300;
        const ey = groundY - rng() * 30;
        const path = jaggedPath(rng, sx, sy, ex, ey, 9);
        strokePath(ctx, path, 4, 'rgba(0,0,0,0.4)');
        strokePath(ctx, path, 2, 'rgba(180,130,255,0.7)');
        strokePath(ctx, path, 0.8, 'rgba(245,225,255,0.95)');
      }
      // Bright pulse craters along the ridge
      for (let i = 0; i < 8; i++) {
        const cx = rng() * w;
        const cy = groundY - 4 - rng() * 8;
        const cg = ctx.createRadialGradient(cx, cy, 0, cx, cy, 36);
        cg.addColorStop(0, 'rgba(220,180,255,0.85)');
        cg.addColorStop(0.4, 'rgba(140,90,220,0.45)');
        cg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = cg;
        ctx.fillRect(cx - 36, cy - 36, 72, 72);
      }
      break;
    }

    case 'emerald-void': {
      // Mirror fracture basin floor + unsettling reflective ground
      ctx.fillStyle = ground;
      ctx.fillRect(0, groundY, w, h - groundY);
      // Subtle warped "false shore" curvature that breaks
      ctx.fillStyle = '#01130e';
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      for (let x = 0; x < w; x += 11) {
        const warp = Math.sin(x * 0.007) * 18 + Math.sin(x * 0.021 + 1.3) * 9;
        ctx.lineTo(x, groundY - 22 - warp + (rng() - 0.5) * 3);
      }
      ctx.lineTo(w, groundY);
      ctx.fill();

      // Broken mirror shards floating / half-buried on horizon line
      for (let i = 0; i < 14; i++) {
        const sx = (i / 14) * w + (rng() - 0.5) * 38;
        const sh = 18 + rng() * 68;
        const tilt = (rng() - 0.5) * 0.9;
        ctx.save();
        ctx.translate(sx, groundY);
        ctx.rotate(tilt);
        ctx.fillStyle = '#000a08';
        ctx.fillRect(-3, -sh, 6, sh);
        // mirror edge highlight (emerald + occasional gold)
        ctx.fillStyle = (i % 5 === 0) ? 'rgba(201,162,74,0.55)' : 'rgba(90,255,190,0.42)';
        ctx.fillRect(-1.5, -sh + 4, 3, 6);
        // fracture line on shard
        ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-2, -sh * 0.3);
        ctx.lineTo(2.5, -sh * 0.7);
        ctx.stroke();
        ctx.restore();
      }

      // Anunnaki echo arches / stepped relic silhouettes (gold emerald trim)
      for (let i = 0; i < 5; i++) {
        const ax = (0.12 + i * 0.17 + (rng() - 0.5) * 0.03) * w;
        const ah = 48 + rng() * 42;
        ctx.fillStyle = '#020f0b';
        // stepped base
        ctx.fillRect(ax - 18, groundY - ah * 0.35, 36, ah * 0.35);
        ctx.fillRect(ax - 12, groundY - ah * 0.6, 24, ah * 0.28);
        ctx.fillRect(ax - 7, groundY - ah, 14, ah * 0.42);
        // gold inlay lines
        ctx.strokeStyle = 'rgba(201,162,74,0.48)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(ax - 14, groundY - ah * 0.2);
        ctx.lineTo(ax + 14, groundY - ah * 0.2);
        ctx.moveTo(ax - 9, groundY - ah * 0.48);
        ctx.lineTo(ax + 9, groundY - ah * 0.48);
        ctx.stroke();
        ctx.lineWidth = 0.8;
        ctx.strokeStyle = 'rgba(140,255,200,0.35)';
        ctx.beginPath();
        ctx.moveTo(ax - 4, groundY - ah);
        ctx.lineTo(ax + 4, groundY - ah + 6);
        ctx.stroke();
      }

      // False azure platform ghosts — broken and collapsing into emerald
      for (let i = 0; i < 3; i++) {
        const fx = (0.18 + rng() * 0.64) * w;
        const fy = groundY - 28 - rng() * 55;
        ctx.fillStyle = 'rgba(70,160,235,0.12)';
        ctx.fillRect(fx - 22, fy, 44, 7);
        ctx.fillRect(fx - 14, fy - 11, 28, 5);
        // fracture through the false platform
        ctx.strokeStyle = 'rgba(0,18,14,0.75)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(fx - 20, fy + 1);
        ctx.lineTo(fx + 18 + rng() * 8, fy - 9 - rng() * 6);
        ctx.stroke();
      }

      // Hidden glyph signal patterns along the fracture line (subtle, not readable text)
      ctx.strokeStyle = 'rgba(180,255,210,0.28)';
      ctx.lineWidth = 1;
      for (let g = 0; g < 9; g++) {
        const gx = (g / 9) * w + (rng() - 0.5) * 22;
        const gy = groundY - 8 - rng() * 14;
        // chevron or step glyph
        ctx.beginPath();
        ctx.moveTo(gx - 5, gy);
        ctx.lineTo(gx, gy - 4);
        ctx.lineTo(gx + 5, gy);
        ctx.moveTo(gx - 3, gy + 3);
        ctx.lineTo(gx + 3, gy + 3);
        ctx.stroke();
      }

      // Emerald pressure / correction glow band with glitch interruptions
      const pg = ctx.createLinearGradient(0, groundY - 38, 0, groundY + 6);
      pg.addColorStop(0, 'rgba(0,0,0,0)');
      pg.addColorStop(0.38, 'rgba(55,255,165,0.42)');
      pg.addColorStop(0.62, 'rgba(55,255,165,0.18)');
      pg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = pg;
      ctx.fillRect(0, groundY - 38, w, 44);
      // occasional hard interruption cuts in the glow
      ctx.fillStyle = 'rgba(1,6,4,0.6)';
      for (let c = 0; c < 4; c++) {
        const cx = rng() * w;
        ctx.fillRect(cx, groundY - 32, 3 + rng() * 5, 28);
      }
      break;
    }

    case 'fractured-void': {
      // Broken floating shelves and ruin chains
      ctx.fillStyle = ground;
      ctx.fillRect(0, groundY + 40, w, h - groundY - 40);
      // Floating shelf islands at various heights
      for (let i = 0; i < 22; i++) {
        const sx = (i / 22) * w + rng() * 30;
        const sy = groundY - rng() * 200 - 20;
        const sw = 40 + rng() * 110;
        const shh = 14 + rng() * 22;
        ctx.fillStyle = '#1c0c04';
        ctx.beginPath();
        ctx.moveTo(sx - sw / 2, sy);
        ctx.lineTo(sx + sw / 2, sy);
        ctx.lineTo(sx + sw / 2 - 10, sy + shh);
        ctx.lineTo(sx - sw / 2 + 10, sy + shh);
        ctx.closePath();
        ctx.fill();
        // amber rim
        ctx.fillStyle = `rgba(255,170,80,${0.5 + rng() * 0.3})`;
        ctx.fillRect(sx - sw / 2, sy - 2, sw, 2);
      }
      // Ruin chain pillars
      for (let i = 0; i < 10; i++) {
        const sx = rng() * w;
        const sh = 80 + rng() * 100;
        ctx.fillStyle = '#150804';
        ctx.fillRect(sx - 8, groundY - sh, 16, sh);
      }
      break;
    }

    case 'midnight-layer': {
      // Dense moonless woods — many trunks with canopies
      ctx.fillStyle = ground;
      ctx.fillRect(0, groundY, w, h - groundY);
      // Far hills
      ctx.fillStyle = '#020410';
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      for (let x = 0; x < w; x += 16) {
        ctx.lineTo(x, groundY - 20 - Math.sin(x * 0.01) * 10);
      }
      ctx.lineTo(w, groundY);
      ctx.fill();
      // Tall trunks
      for (let i = 0; i < 80; i++) {
        const sx = rng() * w;
        const sh = 80 + rng() * 140;
        const trunkW = 2 + rng() * 3;
        ctx.fillStyle = '#000206';
        ctx.fillRect(sx - trunkW / 2, groundY - sh, trunkW, sh);
        // canopy ellipse
        ctx.beginPath();
        ctx.ellipse(sx, groundY - sh + 6, 16 + rng() * 16, 12 + rng() * 10, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // Glowing eye pairs in the distance
      for (let i = 0; i < 6; i++) {
        const sx = rng() * w;
        const sy = groundY - 30 - rng() * 50;
        ctx.fillStyle = 'rgba(127,191,255,0.95)';
        ctx.fillRect(sx, sy, 3, 3);
        ctx.fillRect(sx + 7, sy, 3, 3);
      }
      break;
    }

    case 'false-azure': {
      // Skyglass city with floating platforms, arches, gold lattice
      ctx.fillStyle = ground;
      ctx.fillRect(0, groundY + 60, w, h - groundY - 60);
      // Floating platforms (clusters)
      for (let i = 0; i < 18; i++) {
        const sx = (i / 18) * w + rng() * 40;
        const sy = groundY - rng() * 180 - 30;
        const sw = 60 + rng() * 140;
        ctx.fillStyle = '#031323';
        ctx.fillRect(sx - sw / 2, sy, sw, 16);
        // glowing edge
        ctx.fillStyle = 'rgba(120,200,255,0.55)';
        ctx.fillRect(sx - sw / 2, sy - 2, sw, 2);
        // gold thread vines hanging
        for (let v = 0; v < 4; v++) {
          ctx.fillStyle = 'rgba(255,224,166,0.4)';
          ctx.fillRect(sx - sw / 2 + 10 + v * (sw / 4), sy + 16, 1, 20 + rng() * 30);
        }
      }
      // Distant skyglass towers
      for (let i = 0; i < 14; i++) {
        const sx = rng() * w;
        const sh = 90 + rng() * 160;
        ctx.fillStyle = '#06203a';
        ctx.fillRect(sx - 8, groundY - sh, 16, sh);
        // gold cap
        ctx.fillStyle = 'rgba(255,224,166,0.75)';
        ctx.fillRect(sx - 10, groundY - sh - 3, 20, 3);
      }
      // Bright cloud band on horizon
      const cb = ctx.createLinearGradient(0, groundY - 30, 0, groundY + 30);
      cb.addColorStop(0, 'rgba(0,0,0,0)');
      cb.addColorStop(0.5, 'rgba(180,220,255,0.4)');
      cb.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = cb;
      ctx.fillRect(0, groundY - 30, w, 60);
      break;
    }

    default: {
      ctx.fillStyle = ground;
      ctx.fillRect(0, groundY, w, h - groundY);
    }
  }

  ctx.restore();
}

// ── Sky / ozone dome material ────────────────────────────────────────────────
// Inverted hemisphere shader: skyAccent at the top fades into horizonAccent at
// the equator, with a soft "ozone ring" band where they meet. A `pulse`
// uniform gates the ring intensity so it can flare on entry / level.
export function createSkyDomeMaterial(skyColor = '#ff2a4e', horizonColor = '#46050f') {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    transparent: true,
    uniforms: {
      skyColor:     { value: new THREE.Color(skyColor) },
      horizonColor: { value: new THREE.Color(horizonColor) },
      pulse:        { value: 0.5 },
      time:         { value: 0.0 }
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3  skyColor;
      uniform vec3  horizonColor;
      uniform float pulse;
      uniform float time;
      varying vec3  vWorld;

      void main() {
        vec3 dir = normalize(vWorld);
        // Height factor 0 at the bottom, 1 at the apex
        float h = clamp(dir.y * 0.55 + 0.42, 0.0, 1.0);

        // Sky → horizon gradient (steeper curve = punchier color saturation)
        vec3 col = mix(horizonColor, skyColor, pow(h, 1.1));

        // Wide ozone band — broad atmospheric glow at the horizon
        float wide = exp(-pow((h - 0.40) * 5.5, 2.0));
        col += skyColor * wide * (0.55 + pulse * 0.95);

        // Sharp inner ring — the bright defined line of the ozone shell
        float ring = exp(-pow((h - 0.42) * 22.0, 2.0));
        col += skyColor * ring * (1.4 + pulse * 1.6);
        // Hot white core on the ring spike (reads as energy / ionization)
        col += vec3(1.0) * ring * (0.4 + pulse * 0.6);

        // Aurora streak — taller, more visible, audio-reactive
        float aurora = smoothstep(0.50, 0.95, h) * (0.35 + 0.45 * sin(time * 0.35 + dir.x * 3.8));
        col += skyColor * aurora * (0.32 + pulse * 0.28);

        // Secondary high-aurora wisp — adds depth to the upper sky
        float wisp = smoothstep(0.70, 1.0, h) * (0.15 + 0.25 * sin(time * 0.2 + dir.z * 5.2));
        col += skyColor * wisp * 0.22;

        // Faint scanline-style horizon banding (very subtle, suggests planetary curvature)
        float bands = sin((h - 0.42) * 80.0) * 0.04 * smoothstep(0.30, 0.55, h);
        col += skyColor * bands;

        // Soft alpha — denser near the horizon, transparent toward the zenith
        float alpha = 0.94 * mix(0.5, 1.0, 1.0 - h);

        gl_FragColor = vec4(col, alpha);
      }
    `
  });
}

// ── Emerald illusion helpers (Grok Void Atlas upgrade) ────────────────────────

export function createEmeraldMirrorTexture(accent = '#28d883', gold = '#c9a24a', size = 1024) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(1,6,4,0.0)';
  ctx.clearRect(0, 0, size, size);

  const rng = makePrng(hashStr(accent + gold + 'mirror'));
  ctx.globalCompositeOperation = 'lighter';

  // Base dark mirror slab
  const bg = ctx.createRadialGradient(size * 0.5, size * 0.42, size * 0.1, size * 0.5, size * 0.58, size * 0.72);
  bg.addColorStop(0, 'rgba(4,18,14,0.0)');
  bg.addColorStop(0.6, 'rgba(2,10,8,0.6)');
  bg.addColorStop(1, 'rgba(0,2,1,0.92)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Major fracture web (mirror breaks)
  const nodes = Array.from({ length: 11 }, () => [rng() * size, rng() * size]);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < nodes.length; i++) {
    const sorted = nodes
      .map(([nx, ny], j) => ({ j, d: Math.hypot(nx - nodes[i][0], ny - nodes[i][1]) }))
      .sort((a, b) => a.d - b.d)
      .slice(1, 4);
    sorted.forEach(({ j }) => {
      const path = jaggedPath(rng, nodes[i][0], nodes[i][1], nodes[j][0], nodes[j][1], 9);
      strokePath(ctx, path, 3.5 + rng() * 2.5, 'rgba(0,3,2,0.95)');
      strokePath(ctx, path, 1.6, rgba(accent, 0.65));
      if ((i + j) % 2 === 0) strokePath(ctx, path, 0.7, rgba(gold, 0.48));
    });
  }

  // Scattered small mirror facets (catch light differently)
  for (let i = 0; i < 28; i++) {
    const x = rng() * size, y = rng() * size;
    const r = 6 + rng() * 22;
    const rot = rng() * Math.PI;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = 'rgba(255,255,255,0.035)';
    ctx.fillRect(-r * 0.8, -r * 0.12, r * 1.6, r * 0.24);
    ctx.restore();
  }

  // Gold filament echoes
  for (let i = 0; i < 6; i++) {
    const x = rng() * size, y = rng() * size;
    ctx.strokeStyle = rgba(gold, 0.32 + rng() * 0.18);
    ctx.lineWidth = 0.8 + rng() * 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y);
    let lx = x, ly = y;
    for (let s = 0; s < 4; s++) {
      lx += (rng() - 0.5) * 120;
      ly += (rng() - 0.5) * 90;
      ctx.lineTo(lx, ly);
    }
    ctx.stroke();
  }

  ctx.globalCompositeOperation = 'source-over';

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

export function createGlyphSignalTexture(accent = '#3effa6', size = 512) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const rng = makePrng(hashStr('glyph' + accent));
  ctx.strokeStyle = rgba(accent, 0.38);
  ctx.lineWidth = 1.2;
  ctx.lineCap = 'round';

  // Grid of subtle geometric signal marks (chevrons, steps, broken rings)
  const cell = size / 7;
  for (let gx = 1; gx < 7; gx++) {
    for (let gy = 1; gy < 7; gy++) {
      const cx = gx * cell + (rng() - 0.5) * cell * 0.4;
      const cy = gy * cell + (rng() - 0.5) * cell * 0.4;
      const variant = Math.floor(rng() * 4);
      if (variant === 0) {
        // chevron
        ctx.beginPath();
        ctx.moveTo(cx - 7, cy + 4);
        ctx.lineTo(cx, cy - 6);
        ctx.lineTo(cx + 7, cy + 4);
        ctx.stroke();
      } else if (variant === 1) {
        // stepped
        ctx.beginPath();
        ctx.moveTo(cx - 8, cy - 2);
        ctx.lineTo(cx - 2, cy - 2);
        ctx.lineTo(cx - 2, cy + 5);
        ctx.lineTo(cx + 6, cy + 5);
        ctx.stroke();
      } else if (variant === 2) {
        // broken ring
        ctx.beginPath();
        ctx.arc(cx, cy, 7, 0.6, 4.8);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy, 4, 2.2, 5.8);
        ctx.stroke();
      } else {
        // radial burst (interruption)
        for (let r = 0; r < 3; r++) {
          const a = rng() * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(a) * 9, cy + Math.sin(a) * 9);
          ctx.stroke();
        }
      }
    }
  }

  // faint connecting lines (signal paths)
  ctx.strokeStyle = rgba(accent, 0.12);
  ctx.lineWidth = 0.6;
  for (let i = 0; i < 5; i++) {
    const x1 = rng() * size, y1 = rng() * size;
    const x2 = rng() * size, y2 = rng() * size;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 2;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

export function createGlitchInterruptionTexture(size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const rng = makePrng('glitch-emerald-42');
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  // random hard horizontal glitch bars
  for (let i = 0; i < 5; i++) {
    const y = rng() * size;
    const h = 1 + rng() * 3;
    ctx.fillRect(0, y, size, h);
  }
  // vertical offset blocks
  ctx.fillStyle = 'rgba(120,255,200,0.7)';
  for (let i = 0; i < 3; i++) {
    const x = rng() * size * 0.7;
    const y = rng() * size;
    ctx.fillRect(x, y, 2 + rng() * 6, 3 + rng() * 5);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
