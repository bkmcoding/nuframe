<?php

declare(strict_types=1);

namespace NuCards\Console;

use Illuminate\Console\Command;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\Cache;
use NuCards\Visuals\ModrinthClient;
use NuCards\Visuals\PluginManifestReader;
use NuCards\Visuals\VisualSettings;
use NuCards\Visuals\VisualsWarmer;
use Pterodactyl\Models\Server;
use Throwable;

/**
 * Third-party work happens here or from the admin artwork refresh, never
 * inline on the dashboard request. The command is the fleet path: it also
 * rotates plugin icons, which are not artwork, and owns `--force`.
 */
final class WarmVisualsCommand extends Command
{
    protected $signature = 'nucards:visuals:warm
        {server? : Server UUID, short identifier, or exact name to warm}
        {--force : Re-read manifests, re-resolve pack metadata, replace cached plugin icons and repeat Steam store searches}';

    protected $description = 'Warm NuCards modpack, Steam and plugin manifest caches without scanning JAR files';

    public function handle(
        PluginManifestReader $reader,
        VisualsWarmer $warmer,
        ModrinthClient $modrinth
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
                foreach ($warmer->warmArtwork($server, $settings, $force) as $note) {
                    $this->line('  '.$note);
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
