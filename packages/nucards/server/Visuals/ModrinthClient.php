<?php

declare(strict_types=1);

namespace NuCards\Visuals;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Third-party lookups are deliberately kept out of the dashboard request.
 * `VisualsController` reads cache entries; this client only runs from the
 * `nucards:visuals:warm` command.
 */
final class ModrinthClient
{
    private const API = 'https://api.modrinth.com/v2';
    private const USER_AGENT = 'NuCards/1.1 (+https://github.com/bkmcoding/nuframe)';
    private const PROJECT_TTL_MINUTES = 24 * 60;
    private const FAILURE_TTL_MINUTES = 12;
    private const MAX_PLUGIN_ICONS = 8;

    /**
     * @param  array{id: string|null, slug: string|null}  $target
     * @return array{projectId: string, iconUrl: string|null, galleryUrl: string|null, title: string, revision: string}|null
     */
    public function cachedProject(array $target): ?array
    {
        foreach ($this->keys($target) as $key) {
            $cached = Cache::get($this->projectCacheKey($key));
            if (is_array($cached)) {
                return $cached;
            }
        }

        return null;
    }

    /**
     * @param  array{id: string|null, slug: string|null}  $target
     * @return array{projectId: string, iconUrl: string|null, galleryUrl: string|null, title: string, revision: string}|null
     */
    public function warmProject(array $target): ?array
    {
        $cached = $this->cachedProject($target);
        if ($cached !== null) {
            return $cached;
        }

        foreach ($this->keys($target) as $key) {
            if (Cache::has($this->failureCacheKey($key))) {
                continue;
            }

            try {
                $response = Http::withHeaders(['User-Agent' => self::USER_AGENT])
                    ->acceptJson()
                    ->timeout(5)
                    ->get(self::API.'/project/'.rawurlencode($key));

                if (! $response->successful()) {
                    Cache::put($this->failureCacheKey($key), true, now()->addMinutes(self::FAILURE_TTL_MINUTES));
                    continue;
                }

                $project = $response->json();
                if (! is_array($project)) {
                    Cache::put($this->failureCacheKey($key), true, now()->addMinutes(self::FAILURE_TTL_MINUTES));
                    continue;
                }

                $normalized = $this->normalizeProject($project, $key);
                if ($normalized === null) {
                    Cache::put($this->failureCacheKey($key), true, now()->addMinutes(self::FAILURE_TTL_MINUTES));
                    continue;
                }

                Cache::put(
                    $this->projectCacheKey($key),
                    $normalized,
                    now()->addMinutes(self::PROJECT_TTL_MINUTES)
                );

                return $normalized;
            } catch (Throwable) {
                Cache::put($this->failureCacheKey($key), true, now()->addMinutes(self::FAILURE_TTL_MINUTES));
            }
        }

        return null;
    }

    /**
     * One SHA-512 batch and one project metadata request per chunk of plugins.
     * Every icon must come from a hash-verified Modrinth version.
     *
     * @param  list<array{file: string, sha512: string, projectId: string|null, name: string}>  $plugins
     * @return list<array{projectId: string, iconUrl: string, name: string, verified: true}>
     */
    public function resolvePluginIcons(array $plugins): array
    {
        $icons = [];
        $seenProjects = [];

        foreach (array_chunk($plugins, 100) as $chunk) {
            $byHash = [];
            foreach ($chunk as $plugin) {
                $byHash[$plugin['sha512']] = $plugin;
            }
            if ($byHash === []) {
                continue;
            }

            try {
                $response = Http::withHeaders(['User-Agent' => self::USER_AGENT])
                    ->acceptJson()
                    ->timeout(5)
                    ->post(self::API.'/version_files', [
                        'hashes' => array_keys($byHash),
                        'algorithm' => 'sha512',
                    ]);
            } catch (Throwable) {
                continue;
            }

            if (! $response->successful()) {
                continue;
            }

            $versions = $response->json();
            if (! is_array($versions)) {
                continue;
            }

            /** @var array<string, string> $projectIdsByHash */
            $projectIdsByHash = [];
            foreach ($byHash as $hash => $plugin) {
                $version = $versions[$hash] ?? null;
                if (! is_array($version)) {
                    continue;
                }

                $projectId = $version['project_id'] ?? null;
                if (! is_string($projectId) || preg_match('/^[A-Za-z0-9]{8}$/', $projectId) !== 1) {
                    continue;
                }

                if ($plugin['projectId'] !== null && ! hash_equals($plugin['projectId'], $projectId)) {
                    continue;
                }

                $projectIdsByHash[$hash] = $projectId;
            }

            $projects = $this->projects(array_values(array_unique(array_values($projectIdsByHash))));
            foreach ($byHash as $hash => $plugin) {
                $projectId = $projectIdsByHash[$hash] ?? null;
                $project = $projectId !== null ? ($projects[$projectId] ?? null) : null;
                if ($project === null || $project['iconUrl'] === null) {
                    continue;
                }

                if (isset($seenProjects[$projectId])) {
                    continue;
                }

                $seenProjects[$projectId] = true;
                $icons[] = [
                    'projectId' => $projectId,
                    'iconUrl' => $project['iconUrl'],
                    'name' => $plugin['name'],
                    'verified' => true,
                ];

                if (count($icons) >= self::MAX_PLUGIN_ICONS) {
                    return $icons;
                }
            }
        }

        return $icons;
    }

    /**
     * @param  list<string>  $projectIds
     * @return array<string, array{projectId: string, iconUrl: string|null, galleryUrl: string|null, title: string, revision: string}>
     */
    private function projects(array $projectIds): array
    {
        $projects = [];
        $missing = [];

        foreach ($projectIds as $projectId) {
            $cached = Cache::get($this->projectCacheKey($projectId));
            if (is_array($cached)) {
                $projects[$projectId] = $cached;
            } else {
                $missing[] = $projectId;
            }
        }

        if ($missing === []) {
            return $projects;
        }

        try {
            $response = Http::withHeaders(['User-Agent' => self::USER_AGENT])
                ->acceptJson()
                ->timeout(5)
                ->get(self::API.'/projects', ['ids' => json_encode($missing, JSON_THROW_ON_ERROR)]);

            if (! $response->successful()) {
                return $projects;
            }

            $data = $response->json();
            if (! is_array($data)) {
                return $projects;
            }

            foreach ($data as $raw) {
                if (! is_array($raw)) {
                    continue;
                }
                $projectId = $raw['id'] ?? null;
                if (! is_string($projectId) || ! in_array($projectId, $missing, true)) {
                    continue;
                }

                $normalized = $this->normalizeProject($raw, $projectId);
                if ($normalized === null) {
                    continue;
                }

                Cache::put(
                    $this->projectCacheKey($projectId),
                    $normalized,
                    now()->addMinutes(self::PROJECT_TTL_MINUTES)
                );
                $projects[$projectId] = $normalized;
            }
        } catch (Throwable) {
            // Metadata is optional; unresolved plugin icons are simply omitted.
        }

        return $projects;
    }

    /**
     * @param  array<string, mixed>  $project
     * @return array{projectId: string, iconUrl: string|null, galleryUrl: string|null, title: string, revision: string}|null
     */
    private function normalizeProject(array $project, string $key): ?array
    {
        $projectId = $project['id'] ?? $key;
        if (! is_string($projectId) || $projectId === '') {
            return null;
        }

        $icon = VisualUrl::modrinthAsset($project['raw_icon_url'] ?? null)
            ?? VisualUrl::modrinthAsset($project['icon_url'] ?? null);
        $gallery = $this->gallery($project['gallery'] ?? null);
        $title = $project['title'] ?? '';

        return [
            'projectId' => $projectId,
            'iconUrl' => $icon,
            'galleryUrl' => $gallery,
            'title' => is_string($title) ? $title : '',
            'revision' => hash('sha256', implode('|', [$projectId, $icon ?? '', $gallery ?? ''])),
        ];
    }

    private function gallery(mixed $gallery): ?string
    {
        if (! is_array($gallery)) {
            return null;
        }

        foreach ($gallery as $entry) {
            $url = is_string($entry) ? $entry : (is_array($entry) ? ($entry['url'] ?? null) : null);
            if (is_string($url) && preg_match('/\.gif(\?|$)/i', $url) !== 1) {
                $safe = VisualUrl::modrinthAsset($url);
                if ($safe !== null) {
                    return $safe;
                }
            }
        }

        return null;
    }

    /**
     * @param  array{id: string|null, slug: string|null}  $target
     * @return list<string>
     */
    private function keys(array $target): array
    {
        return array_values(array_unique(array_filter(
            [$target['id'], $target['slug']],
            static fn (mixed $value): bool => is_string($value) && $value !== ''
        )));
    }

    private function projectCacheKey(string $key): string
    {
        return 'nucards:modrinth:project:'.mb_strtolower($key);
    }

    private function failureCacheKey(string $key): string
    {
        return 'nucards:modrinth:miss:'.mb_strtolower($key);
    }
}
