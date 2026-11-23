<?php

declare(strict_types=1);

namespace NuCards\Visuals;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * CurseForge metadata through the keyless CurseForge API proxy.
 *
 * The official api.curseforge.com requires an API key, and a key shipped to
 * extension code would be readable by every panel user. curse.tools is a
 * documented drop-in proxy with the same response shape and a cache-first
 * backend. This client only runs from the warm command; the dashboard request
 * reads the cache and never waits on a third party.
 */
final class CurseForgeClient extends CachedProjectClient
{
    private const API = 'https://api.curse.tools/v1';
    private const MODPACK_CLASS_ID = 4471;

    protected function cachePrefix(): string
    {
        return 'nucards:curseforge';
    }

    protected function resolveProject(string $key): ?array
    {
        $isId = preg_match('/^\d+$/', $key) === 1;

        $request = Http::withHeaders(['User-Agent' => self::USER_AGENT])
            ->acceptJson()
            ->timeout(5);

        $response = $isId
            ? $request->get(self::API.'/mods/'.rawurlencode($key))
            : $request->get(self::API.'/mods/search', [
                'gameId' => 432,
                'classId' => self::MODPACK_CLASS_ID,
                'slug' => $key,
                'pageSize' => 5,
            ]);

        if (! $response->successful()) {
            return null;
        }

        $payload = $response->json();
        if (! is_array($payload)) {
            return null;
        }

        $project = $isId
            ? ($payload['data'] ?? null)
            : $this->firstBySlug($payload['data'] ?? null, $key);

        return is_array($project) ? $this->normalizeProject($project) : null;
    }

    /**
     * Resolve a pack by its real manifest name when the manifest does not
     * expose a parent project id. This is warm-command work only and accepts
     * one exact title, or one candidate that contains every manifest-name
     * token. A tie is rejected instead of guessed.
     *
     * @return array{projectId: string, iconUrl: string|null, galleryUrl: string|null, title: string, revision: string}|null
     */
    public function warmByName(string $name): ?array
    {
        $name = trim($name);
        if (mb_strlen($name) < 3 || mb_strlen($name) > 200) {
            return null;
        }

        $key = 'name:'.self::normalizedName($name);
        $cached = Cache::get($this->projectCacheKey($key));
        if (is_array($cached)) {
            return $cached;
        }

        if (Cache::has($this->failureCacheKey($key))) {
            return null;
        }

        try {
            $response = Http::withHeaders(['User-Agent' => self::USER_AGENT])
                ->acceptJson()
                ->timeout(5)
                ->get(self::API.'/mods/search', [
                    'gameId' => 432,
                    'classId' => self::MODPACK_CLASS_ID,
                    'searchFilter' => $name,
                    'pageSize' => 20,
                    'index' => 0,
                    'sortField' => 6,
                    'sortOrder' => 'desc',
                ]);
        } catch (Throwable) {
            $response = null;
        }

        $payload = $response !== null && $response->successful() ? $response->json() : null;
        $rows = is_array($payload) ? ($payload['data'] ?? null) : null;
        $project = is_array($rows) ? $this->matchByName($name, $rows) : null;
        $normalized = $project !== null ? $this->normalizeProject($project) : null;

        if ($normalized === null) {
            Cache::put($this->failureCacheKey($key), true, now()->addMinutes(self::FAILURE_TTL_MINUTES));

            return null;
        }

        Cache::put(
            $this->projectCacheKey($key),
            $normalized,
            now()->addMinutes(self::PROJECT_TTL_MINUTES)
        );
        // The target resolver later asks for the stable id; seed that key too
        // so a successful name lookup is not repeated as an id request.
        Cache::put(
            $this->projectCacheKey($normalized['projectId']),
            $normalized,
            now()->addMinutes(self::PROJECT_TTL_MINUTES)
        );

        return $normalized;
    }

    /**
     * @param  list<mixed>  $rows
     * @return array<string, mixed>|null
     */
    private function matchByName(string $name, array $rows): ?array
    {
        $wanted = self::normalizedName($name);
        $wantedTokens = self::nameTokens($name);
        if ($wantedTokens === []) {
            return null;
        }

        $exact = [];
        $slugMatches = [];
        $contains = [];
        $wantedSlug = self::slugify($name);

        foreach ($rows as $row) {
            if (! is_array($row)) {
                continue;
            }

            $title = $row['name'] ?? null;
            if (! is_string($title)) {
                continue;
            }

            if (self::normalizedName($title) === $wanted) {
                $exact[] = $row;
                continue;
            }

            $slug = $row['slug'] ?? null;
            if ($wantedSlug !== '' && is_string($slug) && mb_strtolower($slug) === $wantedSlug) {
                $slugMatches[] = $row;
                continue;
            }

            $tokens = array_flip(self::nameTokens($title));
            $hasEveryToken = true;
            foreach ($wantedTokens as $token) {
                if (! isset($tokens[$token])) {
                    $hasEveryToken = false;
                    break;
                }
            }
            if ($hasEveryToken) {
                $contains[] = $row;
            }
        }

        if (count($exact) === 1) {
            return $exact[0];
        }
        if (count($exact) > 1) {
            return null;
        }

        if (count($slugMatches) === 1) {
            return $slugMatches[0];
        }
        if (count($slugMatches) > 1) {
            return null;
        }

        return count($contains) === 1 ? $contains[0] : null;
    }

    /** @return list<string> */
    private static function nameTokens(string $value): array
    {
        $tokens = preg_split('/[^a-z0-9]+/', self::normalizedName($value)) ?: [];

        return array_values(array_filter($tokens, static fn (string $token): bool => $token !== ''));
    }

    private static function normalizedName(string $value): string
    {
        return mb_strtolower(trim(preg_replace('/\s+/u', ' ', $value) ?? $value));
    }

    private static function slugify(string $value): string
    {
        $slug = preg_replace('/[^a-z0-9]+/', '-', mb_strtolower(trim($value))) ?? '';

        return trim($slug, '-');
    }

    /**
     * @param  array<string, mixed>  $project
     * @return array{projectId: string, iconUrl: string|null, galleryUrl: string|null, title: string, revision: string}|null
     */
    private function normalizeProject(array $project): ?array
    {
        if ((int) ($project['classId'] ?? 0) !== self::MODPACK_CLASS_ID) {
            return null;
        }

        $projectId = $project['id'] ?? null;
        if (is_int($projectId)) {
            $projectId = (string) $projectId;
        }
        if (! is_string($projectId) || preg_match('/^\d{1,10}$/', $projectId) !== 1) {
            return null;
        }

        $logo = is_array($project['logo'] ?? null) ? $project['logo'] : [];
        $icon = VisualUrl::curseforgeAsset($logo['thumbnailUrl'] ?? null)
            ?? VisualUrl::curseforgeAsset($logo['url'] ?? null);
        $gallery = $this->gallery($project['screenshots'] ?? null);
        $title = $project['name'] ?? '';

        if ($icon === null && $gallery === null) {
            return null;
        }

        return [
            'projectId' => $projectId,
            'iconUrl' => $icon,
            'galleryUrl' => $gallery,
            'title' => is_string($title) ? $title : '',
            'revision' => hash('sha256', implode('|', [$projectId, $icon ?? '', $gallery ?? ''])),
        ];
    }

    /**
     * A slug lookup is fuzzy; never attach a different pack's artwork.
     *
     * @return array<string, mixed>|null
     */
    private function firstBySlug(mixed $data, string $slug): ?array
    {
        if (! is_array($data)) {
            return null;
        }

        foreach ($data as $row) {
            if (! is_array($row)) {
                continue;
            }
            $candidate = $row['slug'] ?? null;
            if (is_string($candidate) && mb_strtolower($candidate) === mb_strtolower($slug)) {
                return $row;
            }
        }

        return null;
    }

    private function gallery(mixed $screenshots): ?string
    {
        if (! is_array($screenshots)) {
            return null;
        }

        foreach ($screenshots as $entry) {
            if (! is_array($entry)) {
                continue;
            }

            $url = VisualUrl::curseforgeAsset($entry['url'] ?? null)
                ?? VisualUrl::curseforgeAsset($entry['thumbnailUrl'] ?? null);
            if ($url !== null && preg_match('/\.gif(\?|$)/i', $url) !== 1) {
                return $url;
            }
        }

        return null;
    }
}
