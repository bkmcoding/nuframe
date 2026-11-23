<?php

declare(strict_types=1);

namespace NuCards\Console;

use Illuminate\Console\Command;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\Cache;
use NuCards\Visuals\CurseForgeClient;
use NuCards\Visuals\CurseForgeManifestReader;
use NuCards\Visuals\ModpackCatalog;
use NuCards\Visuals\ModrinthClient;
use NuCards\Visuals\PluginManifestReader;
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
        {--force : Re-read manifests and replace cached plugin icons}';

    protected $description = 'Warm NuCards modpack and plugin manifest caches without scanning JAR files';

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
}
