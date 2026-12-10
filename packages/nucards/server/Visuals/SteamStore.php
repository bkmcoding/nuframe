<?php

declare(strict_types=1);

namespace NuCards\Visuals;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Keyless Steam Store search, used only by explicit warm work:
 * `nucards:visuals:warm` or the Admin → NuCards refresh.
 *
 * The bundled catalogue in `GameIdentity` covers the common eggs. This class
 * fills the gap for eggs it cannot identify: it asks Valve's public store
 * search (no API key, so nothing is exposed to panel users) for the egg name
 * and accepts an app id only when the result is unambiguous.
 *
 * Hard rules, because a wrong app id paints a wrong game on someone's card:
 *   - only `type: "app"` results with a positive integer id count;
 *   - every meaningful word of the term must appear as a whole word in the
 *     title, so "Sunken" never matches "Sunkenland";
 *   - exactly one app may match; zero or a tie is a miss, never a guess;
 *   - terms shorter than three characters are never searched;
 *   - noise words (`dedicated`, `server`, `steamcmd`, `linux`, `docker`, …),
 *     bracketed qualifiers and version tokens are removed first.
 *
 * Results — including misses — are cached, so a fleet of servers running the
 * same egg costs one request per cache window and the dashboard never waits on
 * Valve. The endpoint is undocumented: a failure only means no discovered art,
 * and never breaks the page.
 */
final class SteamStore
{
    private const SEARCH_API = 'https://store.steampowered.com/api/storesearch/';
    private const USER_AGENT = 'NuCards/1.3 (+https://github.com/bkmcoding/nuframe)';
    /** App ids are stable, so a hit is kept for a month. */
    private const HIT_TTL_HOURS = 24 * 30;
    /** A new game may appear, or a search may start resolving later. */
    private const MISS_TTL_HOURS = 24;
    private const MIN_TERM_LENGTH = 3;
    private const MAX_ITEMS = 20;

    /** @var list<string> */
    private const NOISE_WORDS = [
        'server',
        'servers',
        'dedicated',
        'steamcmd',
        'steam',
        'cmd',
        'linux',
        'windows',
        'docker',
        'egg',
        'image',
        'installer',
        'hosting',
        'hosted',
        'instance',
        'modded',
        'vanilla',
        'experimental',
        'branch',
        'beta',
        'alpha',
        'preview',
        'generic',
        'custom',
    ];

    /**
     * Terms already resolved in this process. A `--force` run with forty
     * servers of one egg must still make one request, not forty.
     *
     * @var array<string, int|null>
     */
    private static array $resolvedThisRun = [];

    /**
     * The cached discovery for an egg, without any network access. Used by the
     * visuals endpoint, which must stay cache-first.
     */
    public static function cachedAppId(string $eggName): ?int
    {
        $term = self::searchTerm($eggName);
        if ($term === null) {
            return null;
        }

        $cached = Cache::get(self::cacheKey($term));

        return is_array($cached) && is_int($cached['appId'] ?? null) ? $cached['appId'] : null;
    }

    /**
     * Resolve (and cache) the app id for an egg name. Returns null for a miss,
     * a failure or an ambiguous result; never throws to the caller.
     */
    public static function warmAppId(string $eggName, bool $force = false): ?int
    {
        $term = self::searchTerm($eggName);
        if ($term === null) {
            return null;
        }

        if (array_key_exists($term, self::$resolvedThisRun)) {
            return self::$resolvedThisRun[$term];
        }

        $key = self::cacheKey($term);
        if (! $force) {
            $cached = Cache::get($key);
            if (is_array($cached) && array_key_exists('appId', $cached)) {
                $appId = is_int($cached['appId']) ? $cached['appId'] : null;
                self::$resolvedThisRun[$term] = $appId;

                return $appId;
            }
        }

        try {
            $response = Http::withHeaders(['User-Agent' => self::USER_AGENT])
                ->acceptJson()
                ->timeout(5)
                ->get(self::SEARCH_API, ['term' => $term, 'l' => 'en', 'cc' => 'us']);

            if (! $response->successful()) {
                self::remember($key, $term, null, 'http_'.$response->status());

                return null;
            }

            $payload = $response->json();
            $items = is_array($payload) && is_array($payload['items'] ?? null) ? $payload['items'] : [];
            $appId = self::matchAppId($items, $term);
            self::remember($key, $term, $appId, $appId === null ? 'no_single_match' : 'matched');

            return $appId;
        } catch (Throwable) {
            self::remember($key, $term, null, 'exception');

            return null;
        }
    }

    /**
     * Turn an egg name into a search term, or null when nothing distinctive is
     * left. Bracketed qualifiers, version tokens and known packaging words are
     * removed; the result is lowercase because the store search ignores case.
     */
    public static function searchTerm(string $eggName): ?string
    {
        $term = preg_replace('/[[{(][^\]})]*[\]})]/u', ' ', $eggName) ?? '';
        $term = preg_replace('/\.(?:jar|sh|exe|zip)$/iu', ' ', $term) ?? '';
        $term = preg_replace('/\bv?\d+\.\d+(?:\.\d+)*\b|\bv\d+\b/iu', ' ', $term) ?? '';
        $term = self::normalize($term);

        $kept = [];
        foreach (explode(' ', $term) as $word) {
            if ($word === '' || in_array($word, self::NOISE_WORDS, true)) {
                continue;
            }
            $kept[] = $word;
        }

        $term = trim(implode(' ', $kept));

        return mb_strlen($term) >= self::MIN_TERM_LENGTH ? $term : null;
    }

    /**
     * The only place a store search becomes artwork. Strict by construction:
     * an ambiguous result is worth less than our own generated cover.
     *
     * @param  array<int, mixed>  $items
     */
    public static function matchAppId(array $items, string $term): ?int
    {
        $words = self::meaningfulWords($term);
        if ($words === [] || mb_strlen(implode('', $words)) < self::MIN_TERM_LENGTH) {
            return null;
        }

        $matches = [];
        foreach (array_slice($items, 0, self::MAX_ITEMS) as $item) {
            if (! is_array($item)) {
                continue;
            }

            $type = $item['type'] ?? null;
            $id = $item['id'] ?? null;
            $name = $item['name'] ?? null;
            if ($type !== 'app' || ! is_int($id) || $id <= 0 || ! is_string($name)) {
                continue;
            }

            $title = self::normalize($name);
            if ($title === '') {
                continue;
            }

            $all = true;
            foreach ($words as $word) {
                if (preg_match('/\b'.preg_quote($word, '/').'\b/u', $title) !== 1) {
                    $all = false;
                    break;
                }
            }

            if ($all) {
                // Deduplicate: the same app may appear twice in one response.
                $matches[$id] = true;
            }
        }

        if (count($matches) !== 1) {
            return null;
        }

        return (int) array_key_first($matches);
    }

    /** Lowercase, punctuation to single spaces. */
    public static function normalize(string $value): string
    {
        $value = mb_strtolower(trim($value));
        $value = preg_replace('/[^\p{L}\p{N}]+/u', ' ', $value) ?? '';

        return trim(preg_replace('/\s+/u', ' ', $value) ?? '');
    }

    /** @return list<string> */
    public static function meaningfulWords(string $value): array
    {
        $words = [];
        foreach (explode(' ', self::normalize($value)) as $word) {
            if ($word === '' || in_array($word, self::NOISE_WORDS, true)) {
                continue;
            }
            $words[] = $word;
        }

        return array_values(array_unique($words));
    }

    private static function remember(string $key, string $term, ?int $appId, string $reason): void
    {
        self::$resolvedThisRun[$term] = $appId;

        $ttl = $appId === null ? self::MISS_TTL_HOURS : self::HIT_TTL_HOURS;
        Cache::put($key, ['appId' => $appId, 'term' => $term, 'reason' => $reason], now()->addHours($ttl));
    }

    private static function cacheKey(string $term): string
    {
        return 'nucards:steam:search:'.sha1(mb_strtolower($term));
    }
}
