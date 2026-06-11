/**
 * Boops Core Loader (sandbox only)
 * Dynamically loads the IIFE-based boops-core into window.WB in a controlled way.
 * This allows using the real Sim, boops update, etc. without polluting or breaking the Atlas.
 * 
 * Usage: import and call loadBoopsCore().then(WB => { ... })
 * 
 * All in the duplicate sandbox. Does not affect originals.
 */

export async function loadBoopsCore() {
  if (window.WB && window.WB.Sim && window.WB.boops) {
    console.log('[boops-loader] Core already loaded');
    return window.WB;
  }

  const scripts = [
    'boops-core/js/rng.js',
    'boops-core/js/world.js',
    'boops-core/js/boops.js',
    'boops-core/js/events.js',
    'boops-core/js/sim.js',
    // Add more as needed (dialogue, etc. for full features)
  ];

  for (const src of scripts) {
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = () => {
        console.log('[boops-loader] Loaded', src);
        resolve();
      };
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  // The IIFEs attach to window.WB (they do (function(WB){...})(window.WB = window.WB || {}))
  if (!window.WB) {
    throw new Error('Boops core did not attach to window.WB');
  }

  console.log('[boops-loader] Boops core loaded. WB.Sim and WB.boops available.');
  return window.WB;
}

/**
 * Creates a room-scaled "world" stub for the Sim.
 * The real core expects a full tile world, but we can stub minimal methods for positions.
 * For full fidelity later, we can expand.
 */
export function createRoomWorldStub(width = 13, height = 18) {
  // Minimal stub so Sim can run addBoop etc. without full terrain.
  const w = {
    w: width,
    h: height,
    elev: new Float32Array(width * height),
    biome: new Uint8Array(width * height).fill(3), // pretend grass
    flower: new Uint8Array(width * height),
    nest: new Uint8Array(width * height),
    randomLand: (rnd) => ({
      x: rnd() * width,
      y: rnd() * height,
    }),
    // Stub methods the Sim calls
    growFlowers: () => {},
    plantFlowerAt: () => {},
    growTrees: () => {},
    nearestNest: () => null,
    // Add more stubs as real sim integration deepens
  };
  return w;
}
