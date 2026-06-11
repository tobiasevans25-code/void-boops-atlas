/* WorldBox Boops — seeded RNG + value noise.
   No dependencies. Everything reproducible from a single seed so a world
   can be regenerated / shared. Attaches to the global WB namespace. */
(function (WB) {
  "use strict";

  // mulberry32 — tiny, fast, seeded PRNG. Deterministic for a given seed.
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // FNV-1a hash so a friendly string ("nebula-7") becomes a 32-bit seed.
  function hashSeed(str) {
    let h = 2166136261 >>> 0;
    str = String(str);
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function smooth(t) {
    return t * t * (3 - 2 * t);
  }
  function lerp(a, b, t) {
    return a + (b - a) * t;
  }
  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  // 2D value-noise generator bound to a seed. fbm() returns ~[0,1].
  function makeNoise(seed) {
    const s = typeof seed === "string" ? hashSeed(seed) : seed >>> 0;
    function vhash(ix, iy) {
      let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263)) ^ s;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    }
    function value2(x, y) {
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const fx = smooth(x - x0);
      const fy = smooth(y - y0);
      const v00 = vhash(x0, y0);
      const v10 = vhash(x0 + 1, y0);
      const v01 = vhash(x0, y0 + 1);
      const v11 = vhash(x0 + 1, y0 + 1);
      return lerp(lerp(v00, v10, fx), lerp(v01, v11, fx), fy);
    }
    function fbm(x, y, octaves, lacunarity, gain) {
      octaves = octaves || 4;
      lacunarity = lacunarity || 2;
      gain = gain || 0.5;
      let amp = 0.5;
      let freq = 1;
      let sum = 0;
      let norm = 0;
      for (let i = 0; i < octaves; i++) {
        sum += amp * value2(x * freq, y * freq);
        norm += amp;
        amp *= gain;
        freq *= lacunarity;
      }
      return sum / norm;
    }
    return { value2: value2, fbm: fbm };
  }

  function randomSeedString() {
    const words = [
      "nebula", "ember", "drift", "halcyon", "lumen", "void", "auric",
      "cinder", "marrow", "solace", "quasar", "thistle", "vesper", "onyx",
    ];
    // No Date/Math.random restriction here (browser runtime, not workflow).
    const w = words[Math.floor(Math.random() * words.length)];
    const n = Math.floor(Math.random() * 900 + 100);
    return w + "-" + n;
  }

  WB.rng = {
    mulberry32: mulberry32,
    hashSeed: hashSeed,
    makeNoise: makeNoise,
    randomSeedString: randomSeedString,
    lerp: lerp,
    smooth: smooth,
    clamp: clamp,
  };
})((window.WB = window.WB || {}));
