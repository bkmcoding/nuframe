import { definePterodactylExtension } from '@pterodactyl/sdk';
import './styles.css';

const TONES = ['rosy', 'ebony', 'taupe', 'indigo', 'lavender'] as const;
const PRESETS = ['wash', 'grid', 'weave', 'glow', 'none'] as const;
const DENSITIES = ['comfortable', 'compact'] as const;

type Tone = (typeof TONES)[number];
type Preset = (typeof PRESETS)[number];
type Density = (typeof DENSITIES)[number];

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

/**
 * The theme reaches other extensions through the DOM only:
 * `<html data-nf-tone data-nf-bg data-nf-density>`. nucards reads those
 * attributes and falls back to rosy / wash when this extension is disabled.
 */
export default definePterodactylExtension({
  setup({ meta, config }) {
    const settings = (config ?? {}) as Record<string, unknown>;

    const tone: Tone = pick(settings.tone, TONES, 'rosy');
    const background: Preset = pick(settings.background, PRESETS, 'wash');
    const density: Density = pick(settings.density, DENSITIES, 'comfortable');

    const root = document.documentElement;
    root.setAttribute('data-nf-tone', tone);
    root.setAttribute('data-nf-bg', background);
    root.setAttribute('data-nf-density', density);

    console.info(
      `[NuFrame] v${meta.version} · tone=${tone} · background=${background} · density=${density}`
    );
  },
});

export type { Tone, Preset as BackgroundPreset, Density };
