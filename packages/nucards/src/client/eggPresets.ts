export interface EggThemePreset {
  id: string;
  name: string;
  bannerUrl: string;
  accentColor: string;
  badgeBg?: string;
}

// High-contrast, responsive SVG banner patterns embedded as data URIs (guaranteed CSP & offline reliability)
const MINECRAFT_SVG = `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='800' height='300' viewBox='0 0 800 300'><defs><linearGradient id='mg' x1='0%' y1='0%' x2='100%' y2='100%'><stop offset='0%' stop-color='%2314532d'/><stop offset='50%' stop-color='%230f3a22'/><stop offset='100%' stop-color='%23062314'/></linearGradient><pattern id='blocks' width='40' height='40' patternUnits='userSpaceOnUse'><rect width='40' height='40' fill='none' stroke='%2322c55e' stroke-width='1' stroke-opacity='0.1'/><rect x='8' y='8' width='24' height='24' fill='%2322c55e' fill-opacity='0.08'/></pattern></defs><rect width='100%' height='100%' fill='url(%23mg)'/><rect width='100%' height='100%' fill='url(%23blocks)'/><path d='M0,240 Q200,210 400,250 T800,220 L800,300 L0,300 Z' fill='%23051a0e' opacity='0.7'/></svg>`;

const RUST_SVG = `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='800' height='300' viewBox='0 0 800 300'><defs><linearGradient id='rg' x1='0%' y1='0%' x2='100%' y2='100%'><stop offset='0%' stop-color='%237c2d12'/><stop offset='60%' stop-color='%23431407'/><stop offset='100%' stop-color='%231a0602'/></linearGradient><radialGradient id='rad' cx='70%' cy='30%' r='60%'><stop offset='0%' stop-color='%23ea580c' stop-opacity='0.3'/><stop offset='100%' stop-color='%23000' stop-opacity='0'/></radialGradient></defs><rect width='100%' height='100%' fill='url(%23rg)'/><rect width='100%' height='100%' fill='url(%23rad)'/><path d='M 100 0 L 250 300 L 210 300 L 60 0 Z' fill='%23f97316' opacity='0.08'/><path d='M 300 0 L 450 300 L 410 300 L 260 0 Z' fill='%23f97316' opacity='0.05'/></svg>`;

const ARK_SVG = `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='800' height='300' viewBox='0 0 800 300'><defs><linearGradient id='ag' x1='0%' y1='0%' x2='100%' y2='100%'><stop offset='0%' stop-color='%230e7490'/><stop offset='50%' stop-color='%23164e63'/><stop offset='100%' stop-color='%23082f49'/></linearGradient></defs><rect width='100%' height='100%' fill='url(%23ag)'/><polygon points='400,30 460,180 340,180' fill='%2306b6d4' opacity='0.15'/><polygon points='400,270 460,195 340,195' fill='%230891b2' opacity='0.15'/></svg>`;

const VALHEIM_SVG = `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='800' height='300' viewBox='0 0 800 300'><defs><linearGradient id='vg' x1='0%' y1='0%' x2='100%' y2='100%'><stop offset='0%' stop-color='%23581c87'/><stop offset='60%' stop-color='%233b0764'/><stop offset='100%' stop-color='%231e1b4b'/></linearGradient></defs><rect width='100%' height='100%' fill='url(%23vg)'/><circle cx='600' cy='100' r='120' fill='%23a855f7' opacity='0.12'/><path d='M 0 250 L 200 160 L 400 240 L 600 170 L 800 230 L 800 300 L 0 300 Z' fill='%230f0a21' opacity='0.6'/></svg>`;

const PALWORLD_SVG = `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='800' height='300' viewBox='0 0 800 300'><defs><linearGradient id='pg' x1='0%' y1='0%' x2='100%' y2='100%'><stop offset='0%' stop-color='%230284c7'/><stop offset='50%' stop-color='%230369a1'/><stop offset='100%' stop-color='%230c4a6e'/></linearGradient></defs><rect width='100%' height='100%' fill='url(%23pg)'/><circle cx='200' cy='80' r='70' fill='%2338bdf8' opacity='0.25'/><circle cx='650' cy='220' r='100' fill='%2338bdf8' opacity='0.15'/></svg>`;

const NODE_SVG = `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='800' height='300' viewBox='0 0 800 300'><defs><linearGradient id='ng' x1='0%' y1='0%' x2='100%' y2='100%'><stop offset='0%' stop-color='%2314532d'/><stop offset='100%' stop-color='%23052e16'/></linearGradient></defs><rect width='100%' height='100%' fill='url(%23ng)'/><polygon points='400,80 470,120 470,200 400,240 330,200 330,120' stroke='%2322c55e' stroke-width='2' fill='none' opacity='0.25'/></svg>`;

const PYTHON_SVG = `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='800' height='300' viewBox='0 0 800 300'><defs><linearGradient id='pyg' x1='0%' y1='0%' x2='100%' y2='100%'><stop offset='0%' stop-color='%231e3a8a'/><stop offset='60%' stop-color='%23172554'/><stop offset='100%' stop-color='%230b132b'/></linearGradient></defs><rect width='100%' height='100%' fill='url(%23pyg)'/><circle cx='380' cy='120' r='60' fill='%233b82f6' opacity='0.2'/><circle cx='420' cy='170' r='60' fill='%23eab308' opacity='0.2'/></svg>`;

const GENERIC_SVG = `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='800' height='300' viewBox='0 0 800 300'><defs><linearGradient id='gg' x1='0%' y1='0%' x2='100%' y2='100%'><stop offset='0%' stop-color='%231e293b'/><stop offset='50%' stop-color='%230f172a'/><stop offset='100%' stop-color='%23020617'/></linearGradient></defs><rect width='100%' height='100%' fill='url(%23gg)'/><circle cx='400' cy='150' r='140' fill='%2338bdf8' opacity='0.08'/></svg>`;

export const PRESETS: Record<string, EggThemePreset> = {
  minecraft: {
    id: 'minecraft',
    name: 'Minecraft',
    bannerUrl: MINECRAFT_SVG,
    accentColor: '#22c55e',
    badgeBg: 'rgba(34, 197, 94, 0.15)',
  },
  rust: {
    id: 'rust',
    name: 'Rust',
    bannerUrl: RUST_SVG,
    accentColor: '#f97316',
    badgeBg: 'rgba(249, 115, 22, 0.15)',
  },
  ark: {
    id: 'ark',
    name: 'ARK',
    bannerUrl: ARK_SVG,
    accentColor: '#06b6d4',
    badgeBg: 'rgba(6, 182, 212, 0.15)',
  },
  valheim: {
    id: 'valheim',
    name: 'Valheim',
    bannerUrl: VALHEIM_SVG,
    accentColor: '#a855f7',
    badgeBg: 'rgba(168, 85, 247, 0.15)',
  },
  palworld: {
    id: 'palworld',
    name: 'Palworld',
    bannerUrl: PALWORLD_SVG,
    accentColor: '#38bdf8',
    badgeBg: 'rgba(56, 189, 248, 0.15)',
  },
  nodejs: {
    id: 'nodejs',
    name: 'Node.js',
    bannerUrl: NODE_SVG,
    accentColor: '#22c55e',
    badgeBg: 'rgba(34, 197, 94, 0.15)',
  },
  python: {
    id: 'python',
    name: 'Python',
    bannerUrl: PYTHON_SVG,
    accentColor: '#3b82f6',
    badgeBg: 'rgba(59, 130, 246, 0.15)',
  },
  generic: {
    id: 'generic',
    name: 'Game Server',
    bannerUrl: GENERIC_SVG,
    accentColor: '#38bdf8',
    badgeBg: 'rgba(56, 189, 248, 0.15)',
  },
};

/**
 * Resolve game egg theme preset from egg name or docker image string.
 */
export function resolveEggPreset(eggName?: string, dockerImage?: string): EggThemePreset {
  const normEgg = (eggName || '').toLowerCase();
  const normImg = (dockerImage || '').toLowerCase();
  const combined = `${normEgg} ${normImg}`;

  // Minecraft (Paper, Fabric, Forge, Spigot, Purpur, Bungee, Velocity, java yolk)
  if (
    normEgg.includes('paper') ||
    normEgg.includes('fabric') ||
    normEgg.includes('forge') ||
    normEgg.includes('purpur') ||
    normEgg.includes('spigot') ||
    normEgg.includes('bungee') ||
    normEgg.includes('velocity') ||
    normEgg.includes('minecraft') ||
    combined.includes('minecraft') ||
    normImg.includes('yolks:java') ||
    normImg.includes('games:minecraft')
  ) {
    return PRESETS.minecraft;
  }

  // Rust
  if (normEgg.includes('rust') || normImg.includes('rust')) {
    return PRESETS.rust;
  }

  // ARK
  if (normEgg.includes('ark') || normImg.includes('ark')) {
    return PRESETS.ark;
  }

  // Valheim
  if (normEgg.includes('valheim') || normImg.includes('valheim')) {
    return PRESETS.valheim;
  }

  // Palworld
  if (normEgg.includes('palworld') || normImg.includes('palworld')) {
    return PRESETS.palworld;
  }

  // Node.js
  if (
    normEgg.includes('node') ||
    normEgg.includes('javascript') ||
    normEgg.includes('typescript') ||
    normImg.includes('node')
  ) {
    return PRESETS.nodejs;
  }

  // Python
  if (normEgg.includes('python') || normImg.includes('python')) {
    return PRESETS.python;
  }

  return PRESETS.generic;
}
