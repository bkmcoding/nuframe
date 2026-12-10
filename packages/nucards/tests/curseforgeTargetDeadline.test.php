<?php

declare(strict_types=1);

namespace Pterodactyl\Models {
    final class Server
    {
        public function __construct(public string $uuid) {}
    }
}

namespace Pterodactyl\Contracts\Files {
    use Pterodactyl\Models\Server;

    interface ReadsFileContents
    {
        public function read(Server $server, string $path, int $maxBytes): ?string;
    }
}

namespace NuCards\Visuals {
    /**
     * The deadline path only calls these two methods. Both return null as a
     * lookup that the spent deadline cut short would.
     */
    final class CurseForgeClient
    {
        public int $projectCalls = 0;
        public int $nameCalls = 0;

        public function warmProject(
            array $target,
            bool $retryFailure = false,
            bool $force = false,
            ?float $deadline = null
        ): ?array {
            $this->projectCalls++;

            return null;
        }

        public function warmByName(
            string $name,
            bool $retryFailure = false,
            ?float $deadline = null,
            bool $force = false
        ): ?array {
            $this->nameCalls++;

            return null;
        }
    }
}

namespace Illuminate\Support\Facades {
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

    require __DIR__.'/../server/Visuals/CurseForgeManifest.php';
    require __DIR__.'/../server/Visuals/CurseForgeManifestReader.php';

    use Illuminate\Support\Facades\Cache;
    use NuCards\Visuals\CurseForgeClient;
    use NuCards\Visuals\CurseForgeManifestReader;
    use Pterodactyl\Contracts\Files\ReadsFileContents;
    use Pterodactyl\Models\Server;

    final class StubFiles implements ReadsFileContents
    {
        public int $reads = 0;

        /** @param array<string, string> $files */
        public function __construct(
            private readonly array $files,
            private readonly int $delayMicroseconds = 0
        ) {}

        public function read(Server $server, string $path, int $maxBytes): ?string
        {
            $this->reads++;

            if ($this->delayMicroseconds > 0) {
                usleep($this->delayMicroseconds);
            }

            return $this->files[$path] ?? null;
        }
    }

    function check(bool $condition, string $message): void
    {
        if (! $condition) {
            fwrite(STDERR, "FAIL: {$message}\n");
            exit(1);
        }
    }

    $server = new Server('3f2a9c1e-8b4d-4f6a-9e0c-7d5b2a1c4e88');
    $targetKey = CurseForgeManifestReader::targetCacheKey($server->uuid);
    $previous = ['provider' => 'curseforge', 'id' => '715572', 'slug' => null];
    $manifest = json_encode([
        'manifestType' => 'minecraftModpack',
        'manifestVersion' => 1,
        'projectID' => 893221,
        'name' => 'All the Mods 9 - ATM9',
        'files' => [],
    ], JSON_THROW_ON_ERROR);

    // The deadline was spent before the call: the Wings read never starts and
    // the target the last resolution cached stays in place.
    Cache::$store = [];
    Cache::put($targetKey, ['target' => $previous]);
    $files = new StubFiles(['manifest.json' => $manifest]);
    $reader = new CurseForgeManifestReader($files);
    $client = new CurseForgeClient();

    $result = $reader->resolveTarget($server, $client, force: true, deadline: microtime(true) - 1);

    check($result === $previous, 'an expired deadline keeps the previous target');
    check($files->reads === 0, 'no manifest read starts after the deadline');
    check(Cache::get($targetKey) === ['target' => $previous], 'the cached target is untouched');

    // The deadline expires while the manifest is read. The verification calls
    // return null because there is no time left, so resolveTarget must not
    // cache a null target over the one that worked before.
    Cache::$store = [];
    Cache::put($targetKey, ['target' => $previous]);
    $files = new StubFiles(['manifest.json' => $manifest], 100000);
    $reader = new CurseForgeManifestReader($files);
    $client = new CurseForgeClient();

    $result = $reader->resolveTarget($server, $client, force: true, deadline: microtime(true) + 0.05);

    check($result === $previous, 'a deadline that stops verification keeps the previous target');
    check(Cache::get($targetKey) === ['target' => $previous], 'the cached target is not replaced with null');
    check($client->projectCalls === 1, 'the manifest id is offered before the deadline ends');
    check($client->nameCalls === 1, 'the pack name is offered before the deadline ends');

    // With no earlier target there is nothing to keep, and an aborted lookup
    // must not write a negative entry either.
    Cache::$store = [];
    $files = new StubFiles(['manifest.json' => $manifest], 100000);
    $reader = new CurseForgeManifestReader($files);
    $client = new CurseForgeClient();

    $result = $reader->resolveTarget($server, $client, force: true, deadline: microtime(true) + 0.05);

    check($result === null, 'an aborted first lookup returns no target');
    check(Cache::get($targetKey) === null, 'an aborted first lookup caches no target');

    echo "CurseForge manifest target deadline tests passed.\n";
}
