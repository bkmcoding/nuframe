<?php

declare(strict_types=1);

namespace NuCards\Visuals;

use Illuminate\Support\Facades\Cache;
use Pterodactyl\Contracts\Files\ReadsFileContents;
use Pterodactyl\Models\Server;
use Throwable;

/**
 * Reads the CurseForge manifest through Wings, but only from explicit warm
 * work: the artisan command or an admin refresh. The dashboard request reads
 * the cached target and never touches a server file. That keeps manifest
 * parsing and any fallback search off the render path.
 */
final class CurseForgeManifestReader
{
    /** @var list<string> */
    public const MANIFEST_PATHS = ['manifest.json', 'modpack/manifest.json'];

    /** @var list<string> */
    public const INSTANCE_PATHS = ['minecraftinstance.json', 'modpack/minecraftinstance.json'];

    private const SUCCESS_TTL_MINUTES = 15;
    private const MISSING_TTL_MINUTES = 5;
    private const TARGET_TTL_MINUTES = 15;

    public function __construct(private readonly ReadsFileContents $files) {}

    /**
     * @return array{projectId: string|null, name: string|null}|null
     */
    public function read(Server $server, bool $force = false): ?array
    {
        $key = self::cacheKey($server->uuid);

        if ($force) {
            Cache::forget($key);
        } else {
            $cached = Cache::get($key);
            if (is_array($cached)) {
                return isset($cached['missing']) ? null : $cached;
            }
        }

        $manifest = null;
        foreach (self::MANIFEST_PATHS as $path) {
            $json = $this->readFile($server, $path, CurseForgeManifest::MAX_BYTES);
            if ($json === null) {
                continue;
            }

            $manifest = CurseForgeManifest::parse($json);
            if ($manifest !== null) {
                break;
            }
        }

        // A standard server manifest has no parent pack id. The CurseForge
        // app's instance file does, so use it as a fallback rather than
        // promoting a child mod id from `files`.
        $instance = null;
        if ($manifest === null || $manifest['projectId'] === null) {
            foreach (self::INSTANCE_PATHS as $path) {
                $json = $this->readFile($server, $path, CurseForgeManifest::MAX_BYTES);
                if ($json === null) {
                    continue;
                }

                $instance = CurseForgeManifest::parseInstance($json);
                if ($instance !== null) {
                    break;
                }
            }
        }

        if ($manifest === null && $instance === null) {
            Cache::put($key, ['missing' => true], now()->addMinutes(self::MISSING_TTL_MINUTES));

            return null;
        }

        $parsed = [
            'projectId' => $manifest['projectId'] ?? $instance['projectId'] ?? null,
            'name' => $manifest['name'] ?? $instance['name'] ?? null,
        ];

        Cache::put($key, $parsed, now()->addMinutes(self::SUCCESS_TTL_MINUTES));

        return $parsed;
    }

    /**
     * Resolve a manifest target for explicit warm work. An explicit parent id
     * is used only after the project exists as a modpack; a standard manifest
     * falls back to an exact title or slug match on the real pack name.
     *
     * @return array{provider: 'curseforge', id: string, slug: null}|null
     */
    public function resolveTarget(
        Server $server,
        CurseForgeClient $client,
        bool $force = false,
        bool $retryFailures = false,
        ?float $deadline = null
    ): ?array {
        $cached = self::cachedTargetValue($server->uuid);
        $previous = $cached['target'] ?? null;
        if (! $force && $cached !== null) {
            return $previous;
        }

        // A deadline that stops the lookup proves nothing about the pack.
        // Keep the target the last successful resolution cached; replacing
        // it with null would hide a known pack from the dashboard.
        if (self::expired($deadline)) {
            return $previous;
        }

        $manifest = $this->read($server, $force);
        $target = null;

        if ($manifest !== null && $manifest['projectId'] !== null) {
            $candidate = [
                'provider' => 'curseforge',
                'id' => $manifest['projectId'],
                'slug' => null,
            ];

            // Verify the id is a modpack before trusting it. A manifest can be
            // edited by a server owner; a child mod id must not become art.
            if ($client->warmProject($candidate, $retryFailures, $force, $deadline) !== null) {
                $target = $candidate;
            }
        }

        if ($target === null && $manifest !== null && $manifest['name'] !== null) {
            $project = $client->warmByName($manifest['name'], $retryFailures, $deadline, $force);
            if ($project !== null) {
                $target = [
                    'provider' => 'curseforge',
                    'id' => $project['projectId'],
                    'slug' => null,
                ];
            }
        }

        if ($target === null && self::expired($deadline)) {
            return $previous;
        }

        Cache::put(
            self::targetCacheKey($server->uuid),
            ['target' => $target],
            now()->addMinutes(self::TARGET_TTL_MINUTES)
        );

        return $target;
    }

    /**
     * The dashboard request uses this cache only. Return null both for a
     * negative result and for a server that has never been warmed.
     *
     * @return array{provider: 'curseforge', id: string, slug: null}|null
     */
    public static function cachedTarget(string $uuid): ?array
    {
        $cached = self::cachedTargetValue($uuid);
        if ($cached === null || $cached['target'] === null) {
            return null;
        }

        return $cached['target'];
    }

    public static function forget(string $uuid): void
    {
        Cache::forget(self::cacheKey($uuid));
        Cache::forget(self::targetCacheKey($uuid));
    }

    private static function expired(?float $deadline): bool
    {
        return $deadline !== null && microtime(true) >= $deadline;
    }

    private function readFile(Server $server, string $path, int $maxBytes): ?string
    {
        try {
            return $this->files->read($server, $path, $maxBytes);
        } catch (Throwable) {
            return null;
        }
    }

    /**
     * @return array{target: array{provider: 'curseforge', id: string, slug: null}|null}|null
     */
    private static function cachedTargetValue(string $uuid): ?array
    {
        $cached = Cache::get(self::targetCacheKey($uuid));
        if (! is_array($cached) || ! array_key_exists('target', $cached)) {
            return null;
        }

        $target = $cached['target'];
        if ($target === null) {
            return ['target' => null];
        }

        if (
            ! is_array($target)
            || ($target['provider'] ?? null) !== 'curseforge'
            || ! is_string($target['id'] ?? null)
            || preg_match('/^\d{1,10}$/', $target['id']) !== 1
        ) {
            return null;
        }

        return [
            'target' => [
                'provider' => 'curseforge',
                'id' => $target['id'],
                'slug' => null,
            ],
        ];
    }

    public static function cacheKey(string $uuid): string
    {
        return 'nucards:visuals:curseforge-manifest:'.$uuid;
    }

    public static function targetCacheKey(string $uuid): string
    {
        return 'nucards:visuals:curseforge-target:'.$uuid;
    }
}
