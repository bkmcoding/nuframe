/**
 * Shared modpack identity and artwork types.
 *
 * NuCards supports two independent catalogues. Keeping the provider on the
 * target (instead of inferring it from the value's shape) means a numeric
 * CurseForge id can never be mistaken for a Modrinth slug, and the card knows
 * which lookup and cache to use before it makes a request.
 */

export type ModpackProvider = 'modrinth' | 'curseforge';

/** A resolved reference. Either key may be absent, but the provider is known. */
export interface ModpackTarget {
  provider: ModpackProvider;
  id: string | null;
  slug: string | null;
}

/** A bundled reference always has both keys. */
export interface ModpackRef {
  provider: ModpackProvider;
  id: string;
  slug: string;
}

export interface ModpackArt {
  iconUrl: string | null;
  galleryUrl: string | null;
  /** Dominant project colour as #rrggbb, when the provider supplies one. */
  color: string | null;
  fetchedAt: number;
}

/** id first (stable), then slug (survives a rename); empty keys dropped. */
export function lookupKeys(target: Pick<ModpackTarget, 'id' | 'slug'> | string): string[] {
  if (typeof target === 'string') {
    const key = target.trim();
    return key ? [key] : [];
  }
  return Array.from(
    new Set(
      [target.id, target.slug]
        .filter((value): value is string => Boolean(value?.trim()))
        .map((value) => value.trim())
    )
  );
}
