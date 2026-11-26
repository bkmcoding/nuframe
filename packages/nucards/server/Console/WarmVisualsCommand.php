<?php

declare(strict_types=1);

namespace NuCards\Console;

use Illuminate\Console\Command;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\Cache;
use NuCards\Visuals\CurseForgeClient;
use NuCards\Visuals\CurseForgeManifestReader;
use NuCards\Visuals\GameIdentity;
use NuCards\Visuals\GameOverride;
use NuCards\Visuals\ModpackCatalog;
use NuCards\Visuals\ModrinthClient;
use NuCards\Visuals\PluginManifestReader;
use NuCards\Visuals\SteamStore;
use NuCards\Visuals\VisualSettings;
use Pterodactyl\Models\Server;
use Throwable;

/**
 * Third-party work happens here, never inline on the dashboard request. Run
 * after installing packs or writing `.nucards/plugins.json`.
 */
final class WarmVisualsCommand extends Command
{
    protected $signature = 'nucards:visuals:warm
        {server? : Server UUID, short identifier, or exact name to warm}
        {--force : Re-read manifests, replace cached plugin icons and repeat Steam store searches}';

    protected $description = 'Warm NuCards modpack, Steam and plugin manifest caches without scanning JAR files';

    public function handle(
        PluginManifestReader $reader,
        ModrinthClient $modrinth,
        CurseForgeClient $curseforge,
        CurseForgeManifestReader $curseforgeManifests
    ): int {
        $settings = VisualSettings::load();
        $needle = $this->argument('server');
        $force = (bool) $this->option('force');

        $query = Server::query()
            ->with(['egg:id,name', 'egg.tags:id,slug'])
            ->orderBy('id');

        if (is_string($needle) && $needle !== '') {
            $query->where(static function (Builder $builder) use ($needle): void {
                $builder
                    ->where('uuid', $needle)
                    ->orWhere('uuidShort', $needle)
                    ->orWhere('name', $needle);
            });
        }

        $servers = $query->get();
        if ($servers->isEmpty()) {
            $this->warn('No matching servers found.');

            return self::SUCCESS;
        }

        $warmed = 0;
        foreach ($servers as $server) {
            try {
                // An explicit config or description tag already wins over
                // manifest detection. Skip the Wings read and name search for
                // those servers; only a cold target or a catalogue match still
                // needs the manifest checked before the catalogue wins.
                $known = ModpackCatalog::targetFor($server, $settings);
                $manifestTarget = $settings->hasArtSource('curseforge')
                    && ($known === null || $known['source'] === 'catalogue')
                    ? $curseforgeManifests->resolveTarget($server, $curseforge, $force)
                    : null;
                $target = ModpackCatalog::targetFor($server, $settings, $manifestTarget);
                if ($target !== null) {
                    $client = $target['provider'] === 'curseforge' ? $curseforge : $modrinth;
                    $client->warmProject($target);
                }

                self::warmSteam($server, $settings, $force);

                $manifest = $reader->read($server, $force);
                if ($manifest === null) {
                    Cache::forget(PluginManifestReader::iconsCacheKey($server->uuid));
                } else {
                    $icons = $modrinth->resolvePluginIcons($manifest['plugins']);
                    Cache::put(
                        PluginManifestReader::iconsCacheKey($server->uuid),
                        $icons,
                        now()->addMinutes(24 * 60)
                    );
                }

                $warmed++;
            } catch (Throwable $exception) {
                $this->warn("Could not warm {$server->uuid}: {$exception->getMessage()}");
            }
        }

        $this->info("Warmed visual metadata for {$warmed} server(s).");

        return self::SUCCESS;
    }

    /**
     * Eggs the bundled catalogue cannot identify are looked up in Valve's
     * keyless store search, so their cards can show real key art. Only one
     * unambiguous result is accepted, and only while `artSource` includes
     * `steam` — otherwise a warm run would make third-party requests nobody
     * asked for.
     */
    private function warmSteam(Server $server, VisualSettings $settings, bool $force): void
    {
        if (! $settings->hasArtSource('steam')) {
            return;
        }

        // An explicit admin choice is not something to second-guess by search.
        if (GameOverride::for($server, $settings) !== null) {
            return;
        }

        $eggName = (string) ($server->egg?->name ?? '');
        if ($eggName === '' || GameIdentity::resolve($server)['gameKey'] !== null) {
            return;
        }

        $appId = SteamStore::warmAppId($eggName, $force);
        if ($appId === null) {
            return;
        }

        $this->line(sprintf(
            '  Steam: %s -> app %d (search: %s)',
            $eggName,
            $appId,
            (string) SteamStore::searchTerm($eggName)
        ));
    }
}
