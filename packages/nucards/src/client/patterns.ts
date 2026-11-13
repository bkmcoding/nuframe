/**
 * Procedural motifs — the terminal fallback of the art chain.
 *
 * Data URIs: no network request, no CSP surface, no licensing question, and
 * they cannot 404. Deliberately desaturated and dark so they sit *inside* the
 * chosen tone instead of fighting it; the card scrim then dims them further.
 *
 * These replace the old `eggPresets.ts` banners, which were bright
 * green/orange screenshots-in-miniature and clashed with the palette.
 */

function svg(inner: string): string {
  const markup = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">${inner}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(markup)}`;
}

const MOTIFS: Readonly<Record<string, string>> = {
  minecraft: svg(
    `<rect width="640" height="360" fill="#141216"/>` +
      `<g stroke="#ffffff" stroke-opacity="0.07" fill="none">` +
      `<path d="M0 90h640M0 180h640M0 270h640"/><path d="M80 0v360M240 0v360M400 0v360M560 0v360"/>` +
      `</g>` +
      `<g fill="#8fa78c" fill-opacity="0.1">` +
      `<rect x="80" y="90" width="160" height="90"/><rect x="400" y="180" width="160" height="90"/>` +
      `</g>` +
      `<g fill="#6f6a65" fill-opacity="0.12">` +
      `<rect x="240" y="180" width="160" height="90"/><rect x="80" y="270" width="160" height="90"/>` +
      `</g>`
  ),
  rust: svg(
    `<rect width="640" height="360" fill="#171210"/>` +
      `<g stroke="#c98d5a" stroke-opacity="0.14" stroke-width="1.5">` +
      `<path d="M60 20 L300 360"/><path d="M200 0 L440 340"/><path d="M380 10 L620 350"/><path d="M520 0 L700 240"/>` +
      `</g>` +
      `<g stroke="#ffffff" stroke-opacity="0.05">` +
      `<path d="M0 240 H640"/><path d="M0 300 H640"/>` +
      `</g>`
  ),
  ark: svg(
    `<rect width="640" height="360" fill="#121418"/>` +
      `<g fill="none" stroke="#7fa8b8" stroke-opacity="0.16" stroke-width="1.2">` +
      `<path d="M320 40 L420 210 L220 210 Z"/><path d="M320 320 L420 240 L220 240 Z"/>` +
      `<path d="M120 120 L200 250 L40 250 Z"/><path d="M520 120 L600 250 L440 250 Z"/>` +
      `</g>`
  ),
  valheim: svg(
    `<rect width="640" height="360" fill="#131217"/>` +
      `<circle cx="470" cy="90" r="46" fill="#a796c4" fill-opacity="0.12"/>` +
      `<g fill="#0f0e13">` +
      `<path d="M0 300 L140 170 L260 300 Z"/><path d="M180 320 L340 190 L500 320 Z"/><path d="M420 310 L560 200 L700 310 Z"/>` +
      `</g>` +
      `<path d="M0 330 H640" stroke="#ffffff" stroke-opacity="0.06"/>`
  ),
  palworld: svg(
    `<rect width="640" height="360" fill="#121419"/>` +
      `<g fill="#8fb6c9" fill-opacity="0.1">` +
      `<circle cx="150" cy="90" r="60"/><circle cx="480" cy="230" r="86"/><circle cx="300" cy="300" r="40"/>` +
      `</g>` +
      `<g fill="none" stroke="#ffffff" stroke-opacity="0.05"><circle cx="150" cy="90" r="80"/><circle cx="480" cy="230" r="106"/></g>`
  ),
  generic: svg(
    `<rect width="640" height="360" fill="#131317"/>` +
      `<g fill="none" stroke="#ffffff" stroke-opacity="0.08">` +
      `<path d="M320 60 L440 130 L440 230 L320 300 L200 230 L200 130 Z"/>` +
      `<path d="M320 60 V300 M200 130 L440 230 M440 130 L200 230"/>` +
      `</g>`
  ),
};

export const MOTIF_KEYS = ['minecraft', 'rust', 'ark', 'valheim', 'palworld', 'generic'] as const;

/** Always returns a usable data URI — this is the fallback that cannot fail. */
export function motifFor(gameKey: string | null): string {
  if (gameKey && MOTIFS[gameKey]) return MOTIFS[gameKey];
  return MOTIFS.generic;
}
