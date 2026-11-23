/**
 * Description tags.
 *
 * Per-server settings are not available in the extension SDK (only panel-wide
 * config), so per-server overrides live in the server description — the same
 * mechanism `[banner: …]` already used. Tags are user-editable, which is why
 * anything derived from them is treated as opt-in.
 */

const PLAYERS_TAG = /\[players:\s*([^\]]+?)\s*\]/i;
const MODPACK_TAG = /\[modpack:\s*([^\]]+?)\s*\]/i;

export interface PlayersTag {
  /** A hostname (optionally with port) to look up through a provider. */
  host?: string;
  /** A manually maintained count, e.g. `[players: 12/40]`. Always stale-prone. */
  counts?: { online: number; max: number | null };
}

/** Strip the protocol/path a user might paste, and validate the shape. */
export function normalizeHost(value: string): string | null {
  const trimmed = value.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  if (!trimmed) return null;
  if (!/^[a-z0-9.-]+(:\d{1,5})?$/i.test(trimmed)) return null;
  return trimmed.toLowerCase();
}

/**
 * Non-public addresses.
 *
 * A server allocation is often the node's internal address (10.x, 192.168.x,
 * 172.16-31.x, loopback, link-local). Deriving a provider host from one of
 * those would send an internal hostname to a third party and could never
 * return a count anyway — so auto-derivation is skipped for them. An explicit
 * `playersHosts` entry or `[players: …]` tag still wins, because that is a
 * deliberate choice by an admin or server owner.
 *
 * Also covers unspecified addresses, CGNAT (100.64/10) and IPv6 ULA (fc00::/7),
 * which leak the same way.
 */
export function isPrivateHost(host: string): boolean {
  const value = host.trim().toLowerCase();
  if (!value) return false;

  let ip = value;
  if (value.startsWith('[')) {
    const end = value.indexOf(']');
    ip = end > 0 ? value.slice(1, end) : value;
  } else {
    const parts = value.split(':');
    if (parts.length === 2 && /^\d{1,5}$/.test(parts[1])) ip = parts[0];
  }

  const v4 = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const a = Number(v4[1]);
    const b = Number(v4[2]);
    if (a === 0 || a === 10 || a === 127) return true;          // unspecified, RFC1918, loopback
    if (a === 169 && b === 254) return true;                     // link-local
    if (a === 172 && b >= 16 && b <= 31) return true;            // RFC1918
    if (a === 192 && b === 168) return true;                     // RFC1918
    if (a === 100 && b >= 64 && b <= 127) return true;           // CGNAT
    return false;
  }

  if (ip.includes(':')) {
    if (ip === '::' || ip === '::1') return true;                // unspecified, loopback
    if (/^fe[89ab][0-9a-f]?:/.test(ip)) return true;             // link-local
    if (/^f[cd][0-9a-f]{2}:/.test(ip)) return true;              // ULA
    const mapped = ip.match(/^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/);
    if (mapped) return isPrivateHost(mapped[1]);                 // IPv4-mapped
    return false;
  }

  // A hostname cannot be classified without DNS; only explicit config or a tag
  // can introduce one, so leave it to that decision.
  return false;
}

export function parsePlayersTag(description?: string): PlayersTag | null {
  if (!description || typeof description !== 'string') return null;
  const match = description.match(PLAYERS_TAG);
  if (!match) return null;

  const raw = match[1].trim();

  // `[players: 12/40]` or `[players: 12]` — a manually maintained count.
  const counts = raw.match(/^(\d{1,6})(?:\s*\/\s*(\d{1,6}))?$/);
  if (counts) {
    return {
      counts: {
        online: Number(counts[1]),
        max: counts[2] ? Number(counts[2]) : null,
      },
    };
  }

  const host = normalizeHost(raw);
  return host ? { host } : null;
}

export function parseModpackTag(description?: string): string | null {
  if (!description || typeof description !== 'string') return null;
  const match = description.match(MODPACK_TAG);
  if (!match) return null;
  const value = match[1].trim();
  // Modrinth slugs/ids and CurseForge slugs/ids share this safe set. A
  // `curseforge:` prefix selects the other catalogue explicitly.
  return /^(curseforge:)?[a-z0-9][a-z0-9_-]{1,63}$/i.test(value) ? value : null;
}

/** Remove every known tag so the description can be rendered as prose. */
export function stripTags(description?: string): string {
  if (!description || typeof description !== 'string') return '';
  return description
    .replace(/\[banner:\s*[^\]]+\s*\]/gi, '')
    .replace(PLAYERS_TAG, '')
    .replace(MODPACK_TAG, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
