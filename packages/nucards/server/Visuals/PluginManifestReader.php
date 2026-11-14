<?php

declare(strict_types=1);

namespace NuCards\Visuals;

use Illuminate\Support\Facades\Cache;
use Pterodactyl\Contracts\Files\ReadsFileContents;
use Pterodactyl\Models\Server;
use Throwable;

/**
 * Reads the fixed `.nucards/plugins.json` file through Wings. The API never
 * calls this on the render path; the warm command is the only caller.
 */
final class PluginManifestReader
{
    public const PATH = '.nucards/plugins.json';
    private const SUCCESS_TTL_MINUTES = 15;
    private const MISSING_TTL_MINUTES = 5;

    public function __construct(private readonly ReadsFileContents $files) {}

    /**
     * @return array{revision: string, plugins: list<array{file: string, sha512: string, projectId: string|null, name: string}>}|null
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

        try {
            $json = $this->files->read($server, self::PATH, PluginManifest::MAX_BYTES);
            $plugins = PluginManifest::parse($json);
        } catch (Throwable) {
            $plugins = null;
            $json = null;
        }

        if ($plugins === null || ! is_string($json)) {
            Cache::put($key, ['missing' => true], now()->addMinutes(self::MISSING_TTL_MINUTES));
            return null;
        }

        $manifest = [
            'revision' => hash('sha256', $json),
            'plugins' => $plugins,
        ];
        Cache::put($key, $manifest, now()->addMinutes(self::SUCCESS_TTL_MINUTES));

        return $manifest;
    }

    public static function cacheKey(string $uuid): string
    {
        return 'nucards:visuals:manifest:'.$uuid;
    }

    public static function iconsCacheKey(string $uuid): string
    {
        return 'nucards:visuals:plugin-icons:'.$uuid;
    }

    public static function forget(string $uuid): void
    {
        Cache::forget(self::cacheKey($uuid));
        Cache::forget(self::iconsCacheKey($uuid));
    }
}
