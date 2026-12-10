<?php

declare(strict_types=1);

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

    function check(bool $condition, string $message): void
    {
        if (! $condition) {
            fwrite(STDERR, "FAIL: {$message}\n");
            exit(1);
        }
    }
}

namespace {
    require __DIR__.'/../server/Visuals/CachedProjectClient.php';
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
    use Illuminate\Support\Facades\Cache;

    /** Only the type hint matters; a forced warm with Steam off never uses it. */
    final class ModrinthClient {}

    /**
     * A catalogue client double. It counts the two lookups the warmer can
     * make and writes the same cache keys the real CurseForge client does.
     */
    final class CurseForgeClient extends CachedProjectClient
    {
        public int $projectRequests = 0;
        public int $nameSearches = 0;

        /** @var array<string, mixed> */
        public array $nextProject = [];

        protected function cachePrefix(): string
        {
            return 'test-cf';
        }

        protected function resolveProject(string $key, ?float $deadline = null): ?array
        {
            $this->projectRequests++;

            return $this->nextProject;
        }

        public function warmByName(
            string $name,
            bool $retryFailure = false,
            ?float $deadline = null,
            bool $force = false
        ): ?array {
            $this->nameSearches++;

            $ttl = now()->addMinutes(1440);
            Cache::put($this->projectCacheKey('name:'.strtolower(trim($name))), $this->nextProject, $ttl);
            Cache::put($this->projectCacheKey($this->nextProject['projectId']), $this->nextProject, $ttl);

            return $this->nextProject;
        }
    }

    final class ModpackCatalog
    {
        /** @param object $server @param object $settings */
        public static function targetFor(object $server, object $settings, ?array $manifest = null): ?array
        {
            return $manifest;
        }
    }

    final class GameOverride
    {
        /** @param object $server @param object $settings */
        public static function for(object $server, object $settings): ?object
        {
            return null;
        }
    }

    final class GameIdentity
    {
        /** @param object $server */
        public static function resolve(object $server): array
        {
            return ['gameKey' => null];
        }
    }

    final class SteamStore
    {
        public static function warmAppId(string $eggName, bool $force = false): ?int
        {
            return null;
        }

        public static function searchTerm(string $eggName): ?string
        {
            return null;
        }
    }

    final class VisualSettings
    {
        public function hasArtSource(string $source): bool
        {
            return $source === 'curseforge';
        }
    }
}

namespace {
    require __DIR__.'/../server/Visuals/CurseForgeManifest.php';
    require __DIR__.'/../server/Visuals/CurseForgeManifestReader.php';
    require __DIR__.'/../server/Visuals/VisualsWarmer.php';

    use Illuminate\Support\Facades\Cache;
    use NuCards\Visuals\CurseForgeClient;
    use NuCards\Visuals\CurseForgeManifestReader;
    use NuCards\Visuals\ModrinthClient;
    use NuCards\Visuals\VisualsWarmer;
    use NuCards\Visuals\VisualSettings;
    use Pterodactyl\Contracts\Files\ReadsFileContents;
    use Pterodactyl\Models\Server;

    final class StubFiles implements ReadsFileContents
    {
        /** @param array<string, string> $files */
        public function __construct(public array $files) {}

        public function read(Server $server, string $path, int $maxBytes): ?string
        {
            return $this->files[$path] ?? null;
        }
    }

    function project(): array
    {
        return [
            'projectId' => '715572',
            'iconUrl' => 'https://media.forgecdn.net/avatars/atm9.png',
            'galleryUrl' => 'https://media.forgecdn.net/attachments/atm9.png',
            'title' => 'All the Mods 9',
            'revision' => 'rev-1',
        ];
    }

    $idManifest = json_encode([
        'manifestType' => 'minecraftModpack',
        'manifestVersion' => 1,
        'projectID' => 715572,
        'name' => 'All the Mods 9 - ATM9',
        'files' => [],
    ], JSON_THROW_ON_ERROR);

    $nameManifest = json_encode([
        'manifestType' => 'minecraftModpack',
        'manifestVersion' => 1,
        'name' => 'All the Mods 9 - ATM9',
        'files' => [],
    ], JSON_THROW_ON_ERROR);

    $server = new Server('3f2a9c1e-8b4d-4f6a-9e0c-7d5b2a1c4e88');
    $settings = new VisualSettings();
    $client = new CurseForgeClient();
    $client->nextProject = project();
    $files = new StubFiles([]);
    $warmer = new VisualsWarmer(new ModrinthClient(), $client, new CurseForgeManifestReader($files));

    // A manifest id is verified once. The main warm must read that fresh
    // project from the cache instead of forcing the same lookup again.
    $files->files = ['manifest.json' => $idManifest];
    Cache::$store = [];
    $warmer->warmArtwork($server, $settings, force: true);

    check($client->projectRequests === 1, 'a forced id manifest makes one project request');
    check($client->nameSearches === 0, 'a forced id manifest does not search by name');

    // A name-only manifest resolves through one name search. That search seeds
    // the id cache, so the main warm must not make a project request again.
    $files->files = ['manifest.json' => $nameManifest];
    Cache::$store = [];
    $client->projectRequests = 0;
    $client->nameSearches = 0;
    $warmer->warmArtwork($server, $settings, force: true);

    check($client->nameSearches === 1, 'a forced name-only manifest makes one name search');
    check($client->projectRequests === 0, 'a name-only manifest does not repeat the project lookup');

    echo "Warm manifest target tests passed.\n";
}
