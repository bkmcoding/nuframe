<?php

declare(strict_types=1);

namespace Illuminate\Support\Facades {
    /**
     * Minimal cache facade for the pure PHP tests. Inside the Panel this class
     * is Laravel's facade; the client only needs get, has, put and forget.
     */
    final class Cache
    {
        /** @var array<string, mixed> */
        public static array $store = [];

        public static function get(string $key): mixed
        {
            return self::$store[$key] ?? null;
        }

        public static function has(string $key): bool
        {
            return array_key_exists($key, self::$store);
        }

        public static function put(string $key, mixed $value, mixed $ttl = null): bool
        {
            self::$store[$key] = $value;

            return true;
        }

        public static function forget(string $key): bool
        {
            unset(self::$store[$key]);

            return true;
        }
    }
}

namespace {
    /** The client only calls addMinutes() on the value the helper returns. */
    final class TestTtl
    {
        public function addMinutes(int $minutes): self
        {
            return $this;
        }
    }

    function now(): TestTtl
    {
        return new TestTtl();
    }

    require __DIR__.'/../server/Visuals/CachedProjectClient.php';

    use Illuminate\Support\Facades\Cache;
    use NuCards\Visuals\CachedProjectClient;

    final class WarmProjectFake extends CachedProjectClient
    {
        public int $resolves = 0;

        /** @var array<string, mixed>|null */
        public ?array $next = null;

        protected function cachePrefix(): string
        {
            return 'test';
        }

        protected function resolveProject(string $key, ?float $deadline = null): ?array
        {
            $this->resolves++;

            return $this->next;
        }
    }

    function check(bool $condition, string $message): void
    {
        if (! $condition) {
            fwrite(STDERR, "FAIL: {$message}\n");
            exit(1);
        }
    }

    /** @return array<string, mixed> */
    function project(string $gallery): array
    {
        return [
            'projectId' => '715572',
            'iconUrl' => 'https://media.forgecdn.net/avatars/atm9.png',
            'galleryUrl' => $gallery,
            'title' => 'All the Mods 9',
            'revision' => hash('sha256', $gallery),
        ];
    }

    $target = ['id' => '715572', 'slug' => null];
    $client = new WarmProjectFake();
    Cache::$store = [];

    $old = project('https://media.forgecdn.net/attachments/old.png');
    $new = project('https://media.forgecdn.net/attachments/new.png');
    Cache::put('test:project:715572', $old);
    $client->next = $new;

    check(
        $client->warmProject($target) === $old && $client->resolves === 0,
        'a cached project is returned without network work'
    );

    check(
        $client->warmProject($target, false, true) === $new && $client->resolves === 1,
        'a forced warm re-resolves a cached project'
    );
    check(
        Cache::get('test:project:715572') === $new,
        'a forced warm overwrites the cached gallery'
    );

    // A forced warm also retries a target that failed inside its window.
    Cache::put('test:miss:999', true);
    $client->next = project('https://media.forgecdn.net/attachments/retry.png');
    check(
        $client->warmProject(['id' => '999', 'slug' => null], false, true) !== null
        && $client->resolves === 2,
        'a forced warm retries a target inside its failure window'
    );

    Cache::put('test:miss:123', true);
    $client->next = project('https://media.forgecdn.net/attachments/skipped.png');
    $before = $client->resolves;
    check(
        $client->warmProject(['id' => '123', 'slug' => null]) === null
        && $client->resolves === $before,
        'a normal warm still waits out the failure window'
    );

    echo "Cached project warm tests passed.\n";
}
