const startupLyrics = [
  { time: 0.2, text: 'We' },
  { time: 0.72, text: 'tryna' },
  { time: 1.2, text: 'get' },
  { time: 1.95, text: 'Out' },
  { time: 2.42, text: 'the' },
  { time: 2.92, text: 'struggle' }
];

const makeLyrics = (label) => ([
  { time: 0, text: `${label} // signal open` },
  { time: 8, text: `${label} // static in the walls` },
  { time: 17, text: `${label} // footsteps loop in reverse` },
  { time: 27, text: `${label} // the room remembers first contact` },
  { time: 38, text: `${label} // stay with the pulse` }
]);

const creeperLyrics = [
  { time: 0.0, text: 'Minecraft—' },
  { time: 1.6, text: 'I did that sh-t,' },
  { time: 3.0, text: 'I did some sh-t again—' },
  { time: 5.2, text: 'I did some—' },
  { time: 6.4, text: 'I did some sh-t—' },
  { time: 7.8, text: 'I did some sh-t again—' },
  { time: 10.0, text: 'I did some sh-t—' },
  { time: 11.7, text: 'I did some different sh-t—' },
  { time: 14.4, text: 'Sh-t—' },
  { time: 15.4, text: 'if I had wanted to play games' },
  { time: 17.0, text: 'I would’ve signed up for that Minecraft—' },
  { time: 19.6, text: 'Y’all n-ggas keep on talkin’' },
  { time: 21.2, text: 'but I’m tryna get my mind back—uh' },
  { time: 23.8, text: 'Ain’t tryna fight in my reality' },
  { time: 25.6, text: 'for my life back—' },
  { time: 27.4, text: 'It feel like some losses—' },
  { time: 28.8, text: 'some stuff stolen from me—' },
  { time: 30.4, text: 'but I’ma get my time back—' },
  { time: 32.4, text: 'Get my time back—' },
  { time: 34.0, text: 'I ain’t worried ‘bout no time warp—' },
  { time: 36.0, text: 'or them motherf—in’ time lapses—nah' },
  { time: 38.6, text: 'Why y’all motherf—ers' },
  { time: 40.0, text: 'keep tryna f—in’ rhyme now?' },
  { time: 42.0, text: 'You don’t even know' },
  { time: 43.3, text: 'how to f—in’ rap—' },
  { time: 45.0, text: 'I’m the only n-gga' },
  { time: 46.3, text: 'poppin’ on the map—uh' },
  { time: 48.0, text: 'Goin’ off the dome—' },
  { time: 49.5, text: 'thinkin’ that I don’t know—' },
  { time: 51.6, text: 'Now I gotta show ‘em who’s old—' },
  { time: 53.7, text: 'now I gotta show ’em what I know—' },
  { time: 56.0, text: 'Huh—' },
  { time: 57.2, text: 'I got too many songs' },
  { time: 58.7, text: 'so I gotta make sure' },
  { time: 60.0, text: 'that I got me a new flow—' },
  { time: 62.0, text: 'A new style—' },
  { time: 63.2, text: 'and a new h-e—huh' },
  { time: 65.1, text: 'No connection—' },
  { time: 66.3, text: 'like no device—' },
  { time: 68.0, text: 'No f—in’ soakin’' },
  { time: 69.4, text: 'like rice—' },
  { time: 71.0, text: 'Now I got my time—' },
  { time: 73.0, text: 'Made sure the closet is nice—' },
  { time: 75.4, text: 'Make sure Steve—' },
  { time: 76.8, text: 'when he gets in—' },
  { time: 78.2, text: 'he make sure it’s tight—' },
  { time: 80.4, text: 'He told my ass—' },
  { time: 81.8, text: 'that I better go up' },
  { time: 83.2, text: 'and get more bars—' },
  { time: 85.2, text: 'He told my ass' },
  { time: 86.5, text: 'I got my Kit Kat—' },
  { time: 87.9, text: 'and got hella stars—' },
  { time: 90.0, text: 'I’m in my Cosmo' },
  { time: 91.4, text: 'with my boy Planets—' },
  { time: 93.1, text: 'You know I’m far—' },
  { time: 95.0, text: 'Everybody keep talkin’ sh-t—' },
  { time: 97.0, text: 'Well b-tch—' },
  { time: 98.1, text: 'you can get along—' },
  { time: 99.8, text: 'And get the f— out the door—' },
  { time: 102.0, text: 'Get the f— up out my house—' },
  { time: 104.2, text: 'I don’t know why you talkin’ sh-t—' },
  { time: 106.2, text: 'little b-tch—' },
  { time: 107.4, text: 'Just open your mouth—' },
  { time: 109.2, text: 'Ayy—' },
  { time: 110.2, text: 'Huh—' },
  { time: 111.3, text: 'Goin’ up—' },
  { time: 112.5, text: 'what’s goin’ south?' },
  { time: 114.2, text: 'How the hell you can’t freestyle?' },
  { time: 116.4, text: 'I freestyle—' },
  { time: 117.5, text: 'any time now—' },
  { time: 118.8, text: 'Any time of the day—' },
  { time: 119.8, text: 'any time anywhere—' },
  { time: 120.6, text: 'I’m T-S-T-Y-L-I-N—' },
  { time: 121.2, text: 'Y’all n-ggas can’t get in my way—uh' }
];

const CREEPER_TRACK = 'tracks/minecrafters-creeper-remastered.wav';
const CREEPER_LYRIC_OFFSET = 1.45;

export const BUILD_INFO = {
  version: 'atlas-r2026.06.03-grok-research-terrain-pass',
  expectedPort: '8012',
  channel: 'live'
};

export const STARTUP_SEQUENCE = {
  title: 'VOID PLANET ATLAS',
  prompt: 'Click to enter the signal',
  song: {
    id: 'startup-rumble',
    src: 'tracks/rumble-smuggle.mp3',
    label: 'Startup Signal',
    volume: 0.82,
    loop: true,
    lyricOffset: 0
  },
  lyrics: startupLyrics,
  phrase: 'We - tryna - get / Out - the - struggle'
};

export const LOCKED_WORLD = {
  id: 'unknown-locked',
  name: 'UNKNOWN // LOCKED',
  shortName: 'Unknown',
  status: 'Locked',
  locked: true,
  description:
    'A golden sealed world radiating old power. It responds to attention, but not to entry.',
  tooltip: 'This world is currently locked. Placeholder code gate still armed.',
  unlockGate: {
    mode: 'placeholder',
    code: 'GOLD_CORE_GATE_PENDING',
    message: 'Gold Planet remains sealed behind a placeholder code gate.'
  },
  color: '#ffd36a',
  accent: '#ffefb4',
  aura: '#ffcf59',
  size: 2.18,
  atlas: {
    subtitle: 'Sealed Core World',
    type: 'Locked Void World',
    environment: 'Sacred / unreachable',
    composition: 'Golden seal matter, old signal metal, unknown core light',
    atmosphere: 'Locked radiance',
    gravity: 'Unknown',
    orbitalZone: 'Golden Seal Shell',
    colorPalette: ['#ffd36a', '#ffefb4', '#2a1a05', '#ffcf59'],
    ozoneEntry: {
      name: 'Golden Seal Shell',
      sequence: [
        'Golden Seal Shell refuses entry.',
        'Surface target: classified.',
        'Core pressure unreadable.'
      ]
    },
    surfaceOverview: {
      target: 'Unknown Core Surface',
      landingBiome: 'Sealed Divine Interior',
      terrainRead: 'No landing corridor available.',
      materials: 'Unknown gold signal matter.',
      hazards: 'Access denied by old core lock.'
    },
    biomes: ['Sealed Divine Interior', 'Unknown Core Terrain'],
    floraFauna: ['no confirmed living analogs'],
    entryToSurfaceMatch: 'golden locked shell -> Golden Seal Shell -> unknown sealed core'
  }
};

export const WORLDS = [
  {
    id: 'crimson-void',
    name: 'Crimson Void Planet',
    shortName: 'Crimson Void',
    status: 'Unlocked',
    description:
      'The first breach. Corrupted red gravity, distant traffic ghosts, and a room that still knows the exit route by scent.',
    states: {
      before: {
        label: 'where it started',
        line: 'first breach // red gravity still warm // the exit still knew my name'
      },
      after: {
        label: "how it's going",
        line: '[SIG//CORRUPT] still running. still red. still—[carrier lost]'
      }
    },
    color: '#ff244d',
    accent: '#ff7b92',
    aura: '#8b0f27',
    roomTint: '#2a0a12',
    roomAccent: '#ff355f',
    skyAccent: '#ff2a4e',
    horizonAccent: '#46050f',
    groundTint: '#0a0103',
    fogColor: '#1a0408',
    fogDensity: 0.038,
    size: 0.78,
    orbitRadius: 6.3,
    orbitSpeed: 0.16,
    orbitOffset: 0.15,
    audio: {
      ambience: 'crimson',
      primary: {
        id: 'crimson-primary',
        src: 'tracks/i-5-n-2.m4a',
        label: "how it's going",
        volume: 0.92,
        loop: true
      },
      layers: []
    },
    lyrics: makeLyrics('Crimson'),
    atlas: {
      subtitle: 'The Echo Reach',
      type: 'Void World',
      environment: 'Corrupted / volcanic',
      composition: 'Obsidian glass, black-red mirror liquid, ion ash',
      atmosphere: 'Dense ash / ion storm',
      gravity: '1.32 G',
      orbitalZone: 'Crimson Ion Shell',
      colorPalette: ['#ff244d', '#8b0f27', '#090104', '#ffb08a'],
      ozoneEntry: {
        name: 'Crimson Ion Shell',
        sequence: [
          'Entering Crimson Ion Shell...',
          'Atmosphere compression rising.',
          'Surface target: Crimson Glass Flats.',
          'Reflective crimson water detected.'
        ]
      },
      surfaceOverview: {
        target: 'Crimson Glass Flats',
        landingBiome: 'Crimson Glass Flats',
        terrainRead: 'Black-red reflective water over obsidian vein terrain.',
        materials: 'Crimson glass, ash crust, bloodlight mineral, ion residue.',
        hazards: 'Static sinkwater, echo trenches, unstable orb gravefields.'
      },
      biomes: [
        'Crimson Glass Flats',
        'Static Sinkwater Basins',
        'Bloodlight Ridges',
        'Echo Trenches',
        'Orb Gravefields',
        'Crimson Ziggurat Fields'
      ],
      floraFauna: [
        'crimson thorn blooms',
        'blood-glass flowers',
        'ash-petal reeds',
        'ember moss',
        'obsidian vein roots',
        'red signal spores',
        'orb-nesting crawlers',
        'crimson glider organisms',
        'static leech silhouettes',
        'glass-backed crawler fauna'
      ],
      entryToSurfaceMatch: 'red-black planet shell -> Crimson Ion Shell -> reflective crimson water / glass flats'
    }
  },
  {
    id: 'azure-gate',
    name: 'Azure Gate Planet',
    shortName: 'Azure Gate',
    status: 'Unlocked',
    description:
      'A submerged threshold where cold light leaks through service corridors and every doorway sounds wider than it is.',
    states: {
      before: {
        label: 'before the gate',
        line: 'cold light in the service corridor // the door was wider than the room behind it'
      },
      after: {
        label: 'after the drowning',
        line: '[H2O//ERR] every threshold floods now ▒ i answer the gate in bubbles'
      }
    },
    color: '#2fc9ff',
    accent: '#9fe8ff',
    aura: '#114c79',
    roomTint: '#081824',
    roomAccent: '#35b8ff',
    skyAccent: '#2fc9ff',
    horizonAccent: '#f6d99b',
    groundTint: '#020a13',
    fogColor: '#04101c',
    fogDensity: 0.026,
    size: 0.7,
    orbitRadius: 8.1,
    orbitSpeed: 0.12,
    orbitOffset: 1.9,
    audio: {
      ambience: 'azure',
      primary: {
        id: 'azure-main',
        src: 'tracks/now-youre-a-king.mp3',
        label: 'Gate Tone',
        volume: 0.86,
        loop: true,
        playbackRate: 0.94
      },
      layers: []
    },
    lyrics: makeLyrics('Azure'),
    atlas: {
      subtitle: 'The Gate Sea',
      type: 'Void World',
      environment: 'Oceanic / anomalous',
      composition: 'Conductive blackwater, blue glass sand, gold dust',
      atmosphere: 'Thin / electric',
      gravity: '1.18 G',
      orbitalZone: 'Azure Spiral Shell',
      colorPalette: ['#2fc9ff', '#114c79', '#02070d', '#f6d99b'],
      ozoneEntry: {
        name: 'Azure Spiral Shell',
        sequence: [
          'Entering Azure Spiral Shell...',
          'Conductive blackwater signature detected.',
          'Surface target: Obsidian Shoreline.',
          'Gold dust stabilizer field present.'
        ]
      },
      surfaceOverview: {
        target: 'Obsidian Shoreline',
        landingBiome: 'Obsidian Shoreline',
        terrainRead: 'Reflective blackwater beaches connected to gate ruins.',
        materials: 'Obsidian shore glass, living code stone, gold-dust sediment.',
        hazards: 'Electric surf, portal undertow, conductive reef fields.'
      },
      biomes: [
        'Obsidian Shoreline',
        'Azure Tide Flats',
        'Gate Ruin Coast',
        'Cloud Corridor Cliffs',
        'Blue Sand Fractures',
        'Conductive Blackwater Reefs'
      ],
      floraFauna: [
        'blue glass kelp',
        'gold-dust reeds',
        'tide-light blooms',
        'gate coral',
        'electric shell fauna',
        'blackwater swimmers'
      ],
      entryToSurfaceMatch: 'blue-gold planet shell -> Azure Spiral Shell -> obsidian shoreline / black conductive water'
    }
  },
  {
    id: 'glass-void',
    name: 'Glass Void Planet',
    shortName: 'Glass Void',
    status: 'Unlocked',
    description:
      'A polished ruin of mirrored halls and violet fracture-lines. Quiet enough to hear the static thinking.',
    states: {
      before: {
        label: 'before the crack',
        line: 'polished halls // quiet enough to hear the static think out loud'
      },
      after: {
        label: 'after the shatter',
        line: '[REFL//SPLIT] i count myself in every shard ▓ none of them agree'
      }
    },
    color: '#a076ff',
    accent: '#dbc7ff',
    aura: '#49318f',
    roomTint: '#140d24',
    roomAccent: '#b18cff',
    skyAccent: '#b59bff',
    horizonAccent: '#1f0a3a',
    groundTint: '#0b0518',
    fogColor: '#0c0820',
    fogDensity: 0.022,
    size: 0.66,
    orbitRadius: 7.2,
    orbitSpeed: 0.135,
    orbitOffset: 3.55,
    audio: {
      ambience: 'glass',
      primary: {
        id: 'glass-creeper-high',
        src: CREEPER_TRACK,
        label: 'Creeper Prism Lift',
        volume: 0.7,
        loop: true,
        playbackRate: 1.08,
        playbackRateWarble: { amount: 0.014, source: 'high' },
        lyricOffset: CREEPER_LYRIC_OFFSET
      },
      layers: []
    },
    lyrics: creeperLyrics,
    atlas: {
      subtitle: 'The Mirror Plane',
      type: 'Void World',
      environment: 'Reflective / fractured',
      composition: 'Violet mirror glass, crystal dust, fractured prism stone',
      atmosphere: 'None / resonant',
      gravity: '0.97 G',
      orbitalZone: 'Prismatic Fracture Shell',
      colorPalette: ['#a076ff', '#dbc7ff', '#140d24', '#49318f'],
      ozoneEntry: {
        name: 'Prismatic Fracture Shell',
        sequence: [
          'Entering Prismatic Fracture Shell...',
          'Reflection vectors desyncing.',
          'Surface target: Mirror Shard Plains.',
          'Shard-front visibility unstable.'
        ]
      },
      surfaceOverview: {
        target: 'Mirror Shard Plains',
        landingBiome: 'Mirror Shard Plains',
        terrainRead: 'Fractured mirrored plains suspended beneath violet prism storms.',
        materials: 'Amethyst glass, resonant crystal, mirror dust.',
        hazards: 'Reflection loops, prism storms, sharp floating shard fields.'
      },
      biomes: [
        'Mirror Shard Plains',
        'Floating Glass Fields',
        'Violet Crystal Canyons',
        'Prism Storm Zones',
        'Reflection Basin',
        'Silent Prism Towers'
      ],
      floraFauna: [
        'prism stalks',
        'mirror-petal growths',
        'shard vines',
        'crystal moths',
        'reflective crawlers',
        'echo-wing fauna'
      ],
      entryToSurfaceMatch: 'purple prism planet shell -> Prismatic Fracture Shell -> mirror shard plains'
    }
  },
  {
    id: 'dark-static',
    name: 'Dark Static Planet',
    shortName: 'Dark Static',
    status: 'Unlocked',
    description:
      'The dimmest room in the atlas. Dust, tape hiss, failing fluorescents, and a horizon that behaves like a dead channel.',
    states: {
      before: {
        label: 'signal had a pulse',
        line: 'tape hiss // failing fluorescents // a horizon like a held breath'
      },
      after: {
        label: 'channel went dark',
        line: '[NO CARRIER] ▒▒▒ the dead channel is the only one still broadcasting ▒▒▒'
      }
    },
    color: '#5c6280',
    accent: '#d3d8ef',
    aura: '#1f2335',
    roomTint: '#0d1018',
    roomAccent: '#8c99c8',
    skyAccent: '#6f5cff',
    horizonAccent: '#150820',
    groundTint: '#040510',
    fogColor: '#06070f',
    fogDensity: 0.032,
    size: 0.74,
    orbitRadius: 9.1,
    orbitSpeed: 0.105,
    orbitOffset: 5.15,
    audio: {
      ambience: 'static',
      primary: {
        id: 'static-creeper-bass',
        src: CREEPER_TRACK,
        label: 'Creeper Baritone Decay',
        volume: 0.74,
        loop: true,
        playbackRate: 0.72,
        playbackRateWarble: { amount: 0.028, source: 'bass' },
        lyricOffset: CREEPER_LYRIC_OFFSET
      },
      layers: []
    },
    lyrics: creeperLyrics,
    atlas: {
      subtitle: 'The Signal Void',
      type: 'Void World',
      environment: 'Corrupted / digital',
      composition: 'Dead alloy, black frequency dust, violet wire-root mineral',
      atmosphere: 'Ionized static',
      gravity: '1.48 G',
      orbitalZone: 'Static Surge Shell',
      colorPalette: ['#5c6280', '#d3d8ef', '#0d1018', '#8c99c8'],
      ozoneEntry: {
        name: 'Static Surge Shell',
        sequence: [
          'Entering Static Surge Shell...',
          'Dead channel pressure rising.',
          'Surface target: Static Storm Plains.',
          'Frequency drag detected.'
        ]
      },
      surfaceOverview: {
        target: 'Static Storm Plains',
        landingBiome: 'Static Storm Plains',
        terrainRead: 'Cold signal plains broken by pulse craters and alloy wastes.',
        materials: 'Signal alloy, violet wire roots, dead-channel dust.',
        hazards: 'Signal decay, glitch step fields, black frequency hills.'
      },
      biomes: [
        'Static Storm Plains',
        'Violet Wire Rootlands',
        'Black Frequency Hills',
        'Glitch Step Fields',
        'Pulse Crater Zones',
        'Signal Alloy Wastes'
      ],
      floraFauna: [
        'wire-root vines',
        'pulse flowers',
        'glitch moss',
        'static moths',
        'signal crawlers',
        'corrupted drone fauna'
      ],
      entryToSurfaceMatch: 'blue-black dark shell -> Static Surge Shell -> static storm plains'
    }
  },
  {
    id: 'emerald-void',
    name: 'Emerald Void Planet',
    shortName: 'Emerald Void',
    status: 'Unlocked',
    description:
      'Emerald pressure where false shores fracture. What read as Azure reveals as interruption and hidden correction.',
    states: {
      before: { label: 'serene scan', line: 'emerald calm // shoreline memory holds steady' },
      after: { label: 'interruption', line: '[REVEAL//FRACTURE] this was never the shore you saw' }
    },
    color: '#28d883',
    accent: '#8dffbf',
    aura: '#0d5f3a',
    roomTint: '#061912',
    roomAccent: '#35d982',
    skyAccent: '#3effa6',
    horizonAccent: '#062416',
    groundTint: '#020e09',
    fogColor: '#031410',
    fogDensity: 0.032,
    size: 0.72,
    orbitRadius: 10.0,
    orbitSpeed: 0.095,
    orbitOffset: 0.95,
    audio: {
      ambience: 'emerald',
      primary: {
        id: 'emerald-creeper-main',
        src: CREEPER_TRACK,
        label: 'Minecrafters Creeper',
        volume: 0.84,
        loop: true,
        playbackRate: 1,
        playbackRateWarble: { amount: 0.012, source: 'mid' },
        lyricOffset: CREEPER_LYRIC_OFFSET
      },
      layers: []
    },
    lyrics: creeperLyrics,
    atlas: {
      subtitle: 'The Mirror Fracture',
      type: 'Void World',
      environment: 'Illusory / corrective',
      composition: 'Fractured emerald mirror glass, gold-inlaid relic lattice, false-shore sediment',
      atmosphere: 'Emerald pressure / reality correction',
      gravity: '1.41 G',
      orbitalZone: 'Emerald Aurora Shell',
      colorPalette: ['#28d883', '#8dffbf', '#c9a24a', '#0d5f3a', '#4a9cff'],
      ozoneEntry: {
        name: 'Emerald Aurora Shell',
        sequence: [
          'Entering Emerald Aurora Shell...',
          'Pressure inversion. False horizon detected.',
          'Surface target: Mirror Impact Basin.',
          'Illusion collapse in progress.'
        ]
      },
      surfaceOverview: {
        target: 'Mirror Impact Basin',
        landingBiome: 'Mirror Impact Basin',
        terrainRead: 'Unsettling reflective jade with embedded azure fractures and drifting memory shards.',
        materials: 'Emerald mirror glass, gold Anunnaki filament, unstable reflection lattice.',
        hazards: 'Memory fracture, collapsing illusions, emerald signal correction, false depth.'
      },
      biomes: [
        'Mirror Impact Basin',
        'Fractured Memory Shards',
        'False Shore Relics',
        'Anunnaki Echo Vaults',
        'Collapsing Reflection Fields',
        'Signal Glyph Terraces'
      ],
      floraFauna: [
        'emerald mirror thorns',
        'fracture root-veins',
        'memory echo spores',
        'gold-filament relics',
        'glitch-wing fauna',
        'correction crawlers'
      ],
      entryToSurfaceMatch: 'green-black planet shell -> Emerald Aurora Shell -> mirror basin / false shore fracture'
    }
  },
  {
    id: 'fractured-void',
    name: 'Fractured Void Planet',
    shortName: 'Fractured Void',
    status: 'Unlocked',
    description:
      'A broken amber world of shelves, ruins, bridge chains, and gravity zones that refuse one horizon.',
    states: {
      before: { label: 'shelf survey', line: 'broken shelves // amber gravity peeling away from the ruins' },
      after: { label: 'split horizon', line: '[GRAV//SPLIT] every bridge returns as debris' }
    },
    color: '#d9904e',
    accent: '#ffd59b',
    aura: '#684020',
    roomTint: '#1d1209',
    roomAccent: '#e39b50',
    skyAccent: '#ffae5a',
    horizonAccent: '#1c0d04',
    groundTint: '#0b0703',
    fogColor: '#170c05',
    fogDensity: 0.018,
    size: 0.76,
    orbitRadius: 10.9,
    orbitSpeed: 0.087,
    orbitOffset: 2.65,
    audio: {
      ambience: 'crimson',
      primary: { id: 'fractured-main', src: 'tracks/rumble-smuggle.mp3', label: 'Broken Shelves', volume: 0.66, loop: true, playbackRate: 0.8, playbackRateWarble: { amount: 0.06, source: 'bass' } },
      layers: []
    },
    lyrics: makeLyrics('Fractured'),
    atlas: {
      subtitle: 'The Broken Shelves',
      type: 'Void World',
      environment: 'Fractured / unstable',
      composition: 'Amber shell plates, ruin stone, gravity-split dust',
      atmosphere: 'Thin / unstable',
      gravity: '0.61 G',
      orbitalZone: 'Shattered Shell Entry',
      colorPalette: ['#d9904e', '#ffd59b', '#1d1209', '#684020'],
      ozoneEntry: {
        name: 'Shattered Shell Entry',
        sequence: [
          'Entering Shattered Shell Entry...',
          'Gravity shelves separating.',
          'Surface target: Broken Planet Shelves.',
          'Void bridge chain instability detected.'
        ]
      },
      surfaceOverview: {
        target: 'Broken Planet Shelves',
        landingBiome: 'Broken Planet Shelves',
        terrainRead: 'Floating shelves of planet crust connected by ruin chains.',
        materials: 'Amber shell, old ruin stone, split-shadow mineral.',
        hazards: 'Gravity inversion, shelf collapse, broken void bridge chains.'
      },
      biomes: [
        'Broken Planet Shelves',
        'Archanean Ruin Fields',
        'Gravity Split Zones',
        'Void Bridge Chains',
        'Lost Signal Valleys',
        'Shattered Shell Fields'
      ],
      floraFauna: [
        'gravity weeds',
        'broken-root vines',
        'floating amber spores',
        'shelf crawlers',
        'ruin-wing scavengers',
        'split-shadow fauna'
      ],
      entryToSurfaceMatch: 'broken amber shell -> Shattered Shell Entry -> broken planet shelves'
    }
  },
  {
    id: 'midnight-layer',
    name: 'Midnight Layer Planet',
    shortName: 'Midnight Layer',
    status: 'Unlocked',
    description:
      'A silent blue-black layer of shadow wilds, moonless cover, and stalking shapes in the signal dark.',
    states: {
      before: { label: 'veil reading', line: 'midnight veil // no moon, only signal eyes in the woods' },
      after: { label: 'stalker pass', line: '[PAW//SILENT] the trail moves after you stop' }
    },
    color: '#246aa8',
    accent: '#7fbfff',
    aura: '#071b34',
    roomTint: '#06101d',
    roomAccent: '#2d6fa8',
    skyAccent: '#2e6eb2',
    horizonAccent: '#020812',
    groundTint: '#020610',
    fogColor: '#02060d',
    fogDensity: 0.035,
    size: 0.68,
    orbitRadius: 11.9,
    orbitSpeed: 0.078,
    orbitOffset: 4.25,
    audio: {
      ambience: 'static',
      primary: { id: 'midnight-main', src: 'tracks/i-5-n-2.m4a', label: 'Midnight Veil', volume: 0.62, loop: true, playbackRate: 0.66 },
      layers: []
    },
    lyrics: makeLyrics('Midnight'),
    atlas: {
      subtitle: 'The Stalker Wilds',
      type: 'Void World',
      environment: 'Predatory / night',
      composition: 'Blue-black stone, blackwater flats, silent thorn matter',
      atmosphere: 'Thick / silent',
      gravity: '1.05 G',
      orbitalZone: 'Midnight Veil Shell',
      colorPalette: ['#246aa8', '#7fbfff', '#06101d', '#071b34'],
      ozoneEntry: {
        name: 'Midnight Veil Shell',
        sequence: [
          'Entering Midnight Veil Shell...',
          'Auditory field suppressed.',
          'Surface target: Midnight Woods.',
          'Predatory shadow movement detected.'
        ]
      },
      surfaceOverview: {
        target: 'Midnight Woods',
        landingBiome: 'Midnight Woods',
        terrainRead: 'Moonless woods opening into blackwater hunting flats.',
        materials: 'Blue-black bark, shadow grass, cold mineral water.',
        hazards: 'Silent pursuit, low-visibility trails, blue-eye hollows.'
      },
      biomes: [
        'Midnight Woods',
        'Silent Paw Trails',
        'Shadow Grass Fields',
        'Moonless Rock Shelters',
        'Blue-Eye Hollows',
        'Blackwater Hunting Flats'
      ],
      floraFauna: [
        'moonless blackwood',
        'blue-eye flowers',
        'shadow grass',
        'silent thorn bushes',
        'panther-like silhouettes',
        'nocturnal void insects'
      ],
      entryToSurfaceMatch: 'blue-black dark shell -> Midnight Veil Shell -> shadow wilds'
    }
  },
  {
    id: 'false-azure',
    name: 'False Azure World',
    shortName: 'False Azure',
    status: 'Unlocked',
    description:
      'A bright artificial paradise of skyglass platforms, perfect reflections, and harmony that loops too cleanly.',
    states: {
      before: { label: 'harmony scan', line: 'perfect blue // every reflection smiles before you move' },
      after: { label: 'loop flaw', line: '[PARADISE//FALSE] the water repeats the same wave forever' }
    },
    color: '#74cfff',
    accent: '#ffe0a6',
    aura: '#185f9c',
    roomTint: '#071827',
    roomAccent: '#65c9ff',
    skyAccent: '#7fd6ff',
    horizonAccent: '#ffe0a6',
    groundTint: '#030f1e',
    fogColor: '#06182c',
    fogDensity: 0.014,
    size: 0.7,
    orbitRadius: 12.9,
    orbitSpeed: 0.07,
    orbitOffset: 5.55,
    audio: {
      ambience: 'azure',
      primary: { id: 'false-azure-main', src: 'tracks/now-youre-a-king.mp3', label: 'Harmony Loop', volume: 0.58, loop: true, playbackRate: 1.04 },
      layers: []
    },
    lyrics: makeLyrics('False Azure'),
    atlas: {
      subtitle: 'The Illusion Realm',
      type: 'Void World',
      environment: 'Artificial / perception',
      composition: 'Skyglass, gold-thread lattice, cloud mirror water',
      atmosphere: 'Soft / illusory',
      gravity: '1.00 G',
      orbitalZone: 'Azure Harmony Shell',
      colorPalette: ['#74cfff', '#ffe0a6', '#071827', '#185f9c'],
      ozoneEntry: {
        name: 'Azure Harmony Shell',
        sequence: [
          'Entering Azure Harmony Shell...',
          'Perfection field too stable.',
          'Surface target: Skyglass Platforms.',
          'False horizon mirrors detected.'
        ]
      },
      surfaceOverview: {
        target: 'Skyglass Platforms',
        landingBiome: 'Skyglass Platforms',
        terrainRead: 'Floating blue-gold terraces over perfect water mirrors.',
        materials: 'Skyglass, gold spiral road material, cloud garden lattice.',
        hazards: 'Illusory depth, perfect horizon recursion, ambient life loops.'
      },
      biomes: [
        'Skyglass Platforms',
        'Golden Spiral Roads',
        'Azure City Terraces',
        'Soft Cloud Gardens',
        'False Horizon Fields',
        'Perfect Water Mirrors'
      ],
      floraFauna: [
        'false lilies',
        'gold-thread vines',
        'cloud flowers',
        'crystal deer-like fauna',
        'soft-wing birds',
        'looping ambient life'
      ],
      entryToSurfaceMatch: 'bright blue-gold shell -> Azure Harmony Shell -> skyglass platforms / perfect water mirrors'
    }
  }
];

export const HUB_COPY = {
  title: 'Void Planet Atlas',
  subtitle:
    'Eight void worlds orbit a sealed core. Drag to rotate the line, hover for dossier reads, and click a world to descend through its ozone shell.'
};
