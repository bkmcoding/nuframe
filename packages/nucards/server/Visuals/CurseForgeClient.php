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
 * backend. This client only runs from explicit warm work — the warm command or
 * an admin refresh; the dashboard request reads the cache and never waits on a
 * third party.
 */
final class CurseForgeClient extends CachedProjectClient
{
    private const API = 'https://api.curse.tools/v1';
    private const MODPACK_CLASS_ID = 4471;

    /**
     * Below this width a screenshot is a thumbnail, not a card background.
     * It is a floor, not a guarantee: when every screenshot is smaller the
     * largest one is still better than the generated cover.
     */
    private const MIN_GALLERY_WIDTH = 960;

    /**
     * The proxy reports no screenshot dimensions, so the head of the gallery is
     * measured instead. A pack with twenty screenshots must not turn one warm
     * run into twenty image downloads.
     */
    private const MAX_GALLERY_PROBES = 4;
    private const PROBE_BYTES = 32767;
    private const PROBE_TIMEOUT_SECONDS = 2;

    protected function cachePrefix(): string
    {
        return 'nucards:curseforge';
    }

    protected function resolveProject(string $key, ?float $deadline = null): ?array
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

        return is_array($project) ? $this->normalizeProject($project, $deadline) : null;
    }

    /**
     * Resolve a pack by its real manifest name when the manifest does not
     * expose a parent project id. This is explicit warm work — the artisan
     * command or an admin refresh — and accepts one exact title or slug. A
     * near match is rejected instead of guessed.
     *
     * @param  bool  $force  Re-search a name that is already cached, so a forced
     *                       run measures the gallery again instead of reusing the
     *                       24-hour project entry.
     * @return array{projectId: string, iconUrl: string|null, galleryUrl: string|null, title: string, revision: string}|null
     */
    public function warmByName(
        string $name,
        bool $retryFailure = false,
        ?float $deadline = null,
        bool $force = false
    ): ?array {
        $name = trim($name);
        if (mb_strlen($name) < 3 || mb_strlen($name) > 200) {
            return null;
        }

        $key = 'name:'.self::normalizedName($name);
        $cached = Cache::get($this->projectCacheKey($key));
        if (! $force && is_array($cached)) {
            return $cached;
        }

        if (! $force && ! $retryFailure && Cache::has($this->failureCacheKey($key))) {
            return null;
        }

        if ($deadline !== null && microtime(true) >= $deadline) {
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
        $normalized = $project !== null ? $this->normalizeProject($project, $deadline) : null;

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
        Cache::forget($this->failureCacheKey($key));

        return $normalized;
    }

    /**
     * @param  list<mixed>  $rows
     * @return array<string, mixed>|null
     */
    private function matchByName(string $name, array $rows): ?array
    {
        $wanted = self::normalizedName($name);

        $exact = [];
        $slugMatches = [];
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

        return null;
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
    private function normalizeProject(array $project, ?float $deadline = null): ?array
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
        $gallery = $this->gallery($project['screenshots'] ?? null, $deadline);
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

    /**
     * The best card background among a project's screenshots.
     *
     * curse.tools publishes no dimensions, so the first few images are
     * measured from their headers and the largest one above the minimum width
     * wins. Dimensions a payload does report are used as-is. The result is
     * deterministic: area, then width, then height, then the API's own order.
     */
    private function gallery(mixed $screenshots, ?float $deadline = null): ?string
    {
        $candidates = $this->galleryCandidates($screenshots);
        if ($candidates === []) {
            return null;
        }

        $probes = 0;
        foreach ($candidates as $index => $candidate) {
            if ($candidate['width'] !== null) {
                continue;
            }
            if ($probes >= self::MAX_GALLERY_PROBES) {
                break;
            }
            // The project lookup already spent part of the budget; do not
            // start another probe past its end.
            if ($deadline !== null && microtime(true) >= $deadline) {
                break;
            }
            $probes++;

            $size = $this->gallerySize($candidate['url']);
            if ($size !== null) {
                $candidates[$index]['width'] = $size['width'];
                $candidates[$index]['height'] = $size['height'];
            }
        }

        return self::pickGallery($candidates);
    }

    /**
     * Full-size screenshots the CDN will serve, in API order. Animated GIFs are
     * never a background, and a foreign host never enters the list.
     *
     * @return list<array{url: string, width: int|null, height: int|null}>
     */
    private function galleryCandidates(mixed $screenshots): array
    {
        if (! is_array($screenshots)) {
            return [];
        }

        $candidates = [];
        foreach ($screenshots as $entry) {
            if (! is_array($entry)) {
                continue;
            }

            $url = VisualUrl::curseforgeAsset($entry['url'] ?? null)
                ?? VisualUrl::curseforgeAsset($entry['thumbnailUrl'] ?? null);
            if ($url === null || preg_match('/\.gif(\?|$)/i', $url) === 1) {
                continue;
            }

            [$width, $height] = self::reportedSize($entry);
            $candidates[] = ['url' => $url, 'width' => $width, 'height' => $height];
        }

        return $candidates;
    }

    /**
     * Pick a background from measured candidates. Ungraded screenshots are only
     * used when nothing could be measured, because the API's order is then the
     * only signal left.
     *
     * @param  list<array{url: string, width: int|null, height: int|null}>  $candidates
     */
    public static function pickGallery(array $candidates, int $minWidth = self::MIN_GALLERY_WIDTH): ?string
    {
        $measured = [];
        foreach ($candidates as $index => $candidate) {
            if ($candidate['width'] === null) {
                continue;
            }

            $measured[] = [
                'url' => $candidate['url'],
                'width' => $candidate['width'],
                'height' => $candidate['height'] ?? 0,
                'index' => $index,
            ];
        }

        if ($measured === []) {
            return $candidates[0]['url'] ?? null;
        }

        $suitable = array_values(array_filter(
            $measured,
            static fn (array $candidate): bool => $candidate['width'] >= $minWidth
        ));
        $pool = $suitable === [] ? $measured : $suitable;

        usort($pool, static function (array $a, array $b): int {
            return ($b['width'] * $b['height']) <=> ($a['width'] * $a['height'])
                ?: $b['width'] <=> $a['width']
                ?: $b['height'] <=> $a['height']
                ?: $a['index'] <=> $b['index'];
        });

        return $pool[0]['url'];
    }

    /** @return array{0: int|null, 1: int|null} */
    private static function reportedSize(array $entry): array
    {
        $width = $entry['width'] ?? null;
        $height = $entry['height'] ?? null;

        return [
            is_int($width) && $width > 0 ? $width : null,
            is_int($height) && $height > 0 ? $height : null,
        ];
    }

    /**
     * Read a screenshot's pixel size from its header. Only the first 32 KB are
     * requested, and any failure is a miss rather than an error: a pack without
     * a measurable screenshot keeps the API's order.
     *
     * @return array{width: int, height: int}|null
     */
    private function gallerySize(string $url): ?array
    {
        try {
            $response = Http::withHeaders([
                'User-Agent' => self::USER_AGENT,
                'Range' => 'bytes=0-'.self::PROBE_BYTES,
            ])->timeout(self::PROBE_TIMEOUT_SECONDS)->get($url);
        } catch (Throwable) {
            return null;
        }

        if (! $response->successful()) {
            return null;
        }

        return ImageSize::fromBytes((string) $response->body());
    }
}
