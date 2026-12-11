<?php

declare(strict_types=1);

namespace NuCards\Visuals;

use Illuminate\Support\Facades\Cache;
use Throwable;

/**
 * Cache-first project metadata shared by the catalogue clients.
 *
 * The dashboard only reads cache entries. Subclasses perform network work only
 * from explicit warm work — the warm command or an admin refresh — so a slow or
 * broken third party can never block a page request.
 */
abstract class CachedProjectClient
{
    protected const USER_AGENT = 'NuCards/1.5 (+https://github.com/bkmcoding/nuframe)';
    protected const PROJECT_TTL_MINUTES = 24 * 60;
    protected const FAILURE_TTL_MINUTES = 12;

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
     * @param  bool  $retryFailure  Try a target whose last attempt failed instead of
     *                              waiting out its failure window. An administrator
     *                              pressing Refresh means "try again now"; a fleet
     *                              warm keeps the window so an outage costs one request.
     * @param  bool  $force  Re-resolve a cached project instead of returning it, so
     *                       a replaced pack is measured again. A forced warm also
     *                       ignores the failure window.
     * @param  float|null  $deadline  Absolute `microtime(true)` value. No new network
     *                                work starts after it; a cached entry is still
     *                                returned.
     * @return array{projectId: string, iconUrl: string|null, galleryUrl: string|null, title: string, revision: string}|null
     */
    public function warmProject(
        array $target,
        bool $retryFailure = false,
        bool $force = false,
        ?float $deadline = null
    ): ?array {
        if (! $force) {
            $cached = $this->cachedProject($target);
            if ($cached !== null) {
                return $cached;
            }
        }

        if ($deadline !== null && microtime(true) >= $deadline) {
            return $this->cachedProject($target);
        }

        foreach ($this->keys($target) as $key) {
            if (! $force && ! $retryFailure && Cache::has($this->failureCacheKey($key))) {
                continue;
            }

            try {
                $project = $this->resolveProject($key, $deadline);
            } catch (Throwable) {
                $project = null;
            }

            if ($project === null) {
                Cache::put($this->failureCacheKey($key), true, now()->addMinutes(self::FAILURE_TTL_MINUTES));
                continue;
            }

            Cache::put(
                $this->projectCacheKey($key),
                $project,
                now()->addMinutes(self::PROJECT_TTL_MINUTES)
            );
            // Otherwise a retried target would still read as failed for the
            // rest of its window.
            Cache::forget($this->failureCacheKey($key));

            return $project;
        }

        return null;
    }

    /**
     * True when a recent warm attempt failed for any key in this target.
     * Admin status uses this to distinguish a third-party outage from a
     * project that simply has not been warmed yet; it never performs I/O.
     *
     * @param  array{id: string|null, slug: string|null}  $target
     */
    public function failedRecently(array $target): bool
    {
        foreach ($this->keys($target) as $key) {
            if (Cache::has($this->failureCacheKey($key))) {
                return true;
            }
        }

        return false;
    }

    /**
     * Resolve one id or slug to normalized metadata, or null.
     *
     * @param  float|null  $deadline  Absolute `microtime(true)` value; a client may
     *                               stop optional work, such as gallery probes.
     * @return array{projectId: string, iconUrl: string|null, galleryUrl: string|null, title: string, revision: string}|null
     */
    abstract protected function resolveProject(string $key, ?float $deadline = null): ?array;

    /** Cache namespace without the trailing separator, e.g. `nucards:modrinth`. */
    abstract protected function cachePrefix(): string;

    /**
     * @param  array{id: string|null, slug: string|null}  $target
     * @return list<string>
     */
    private function keys(array $target): array
    {
        $keys = [];
        foreach ([$target['id'] ?? null, $target['slug'] ?? null] as $value) {
            $key = is_string($value) ? trim($value) : '';
            if ($key !== '') {
                $keys[] = $key;
            }
        }

        return array_values(array_unique($keys));
    }

    protected function projectCacheKey(string $key): string
    {
        return $this->cachePrefix().':project:'.mb_strtolower($key);
    }

    protected function failureCacheKey(string $key): string
    {
        return $this->cachePrefix().':miss:'.mb_strtolower($key);
    }
}
