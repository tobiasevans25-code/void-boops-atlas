/**
 * World-specific Boop culture / tuning data.
 * This is where we "widen the gap" — each Void world imprints on its inhabitants.
 */

export const WORLD_BOOP_TRAITS = {
  default: {
    startPopulation: 9,
    hueShift: 0,
    personaBias: ['curious', 'gentle', 'dreamy'],
    hiddenStateSpeed: 1.0,
    moodReactivity: { bass: 0.8, high: 0.6 },
    description: 'Neutral signal inhabitants',
  },

  'crimson-void': {
    startPopulation: 14,
    hueShift: -20,           // hotter reds/oranges
    personaBias: ['bold', 'stoic', 'chatty'],
    hiddenStateSpeed: 1.35,  // faster corruption
    moodReactivity: { bass: 1.4, high: 0.4 },
    jobPreference: 'miner',
    description: 'Aggressive, shrine-building, high-witness culture',
  },

  'emerald-void': {
    startPopulation: 11,
    hueShift: 80,
    personaBias: ['gentle', 'dreamy', 'sunny'],
    hiddenStateSpeed: 0.7,
    moodReactivity: { bass: 0.5, high: 1.1 },
    jobPreference: 'farmer',
    description: 'Growth-oriented, plant signal, slower but resilient',
  },

  'glass-mirror': {
    startPopulation: 8,
    hueShift: 160,
    personaBias: ['shy', 'stoic', 'dreamy'],
    hiddenStateSpeed: 1.6,   // very prone to DISTORTED / GLASS_LINKED
    moodReactivity: { bass: 0.6, high: 1.6 },
    description: 'Still, reflective, memory-fracturing',
  },

  'dark-static': {
    startPopulation: 10,
    hueShift: -80,
    personaBias: ['bold', 'curious'],
    hiddenStateSpeed: 1.9,
    moodReactivity: { bass: 1.8, high: 1.3 },
    description: 'Glitchy, mimic-prone, rewind echoes',
  },

  'gold-void': {
    startPopulation: 6,
    hueShift: 30,
    personaBias: ['stoic', 'chatty'],
    hiddenStateSpeed: 0.5,
    moodReactivity: { bass: 0.9, high: 0.7 },
    description: 'High-status, strong god-touched bias, sealing influence',
  },

  // Add more as WorldData.js expands (Azure, etc.)
};

export function getTraitsForWorld(worldId) {
  return WORLD_BOOP_TRAITS[worldId] || WORLD_BOOP_TRAITS.default;
}
