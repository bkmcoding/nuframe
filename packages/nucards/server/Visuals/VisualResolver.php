<?php

declare(strict_types=1);

namespace NuCards\Visuals;

use Illuminate\Support\Facades\Cache;
use Pterodactyl\Models\Server;

/**
 * Builds the per-server bridge payload from local settings, server fields and
 * already-warmed cache entries. It performs no network request itself.
 */
final class VisualResolver
{
    public function __construct(
        private readonly ModrinthClient $modrinth,
        private readonly CurseForgeClient $curseforge
    ) {}

    /**
     * @return array{
     *   revision: string,
     *   identity: array{label: string, glyph: string, gameKey: string|null},
     *   background: array{candidates: list<array{url: string, source: string}>},
     *   icon: array{url: string, source: string}|null,
     *   modpack: array{provider: string, id: string|null, slug: string|null, source: string}|null,
     *   pluginIcons: list<array{projectId: string, iconUrl: string, name: string, verified: bool}>,
     *   capabilities: array{plugins: bool}
     * }
     */
    public function resolve(Server $server, VisualSettings $settings, bool $canReadPlugins): array
    {
        $override = GameOverride::for($server, $settings);
        $identity = GameIdentity::resolve($server, $override);
        $candidates = [];
        $seen = [];

        $push = static function (mixed $url, string $source) use (&$candidates, &$seen): void {
            $safe = VisualUrl::https($url);
            if ($safe === null || isset($seen[$safe])) {
                return;
            }
            $seen[$safe] = true;
            $candidates[] = ['url' => $safe, 'source' => $source];
        };

        $push($settings->art($server->uuid), 'config');
        if ($identity['gameKey'] !== null) {
            $push($settings->artByEgg($identity['gameKey']), 'egg');
        }

        $description = (string) ($server->description ?? '');
        if (preg_match('/\[banner:\s*([^\s\]]+)\s*\]/i', $description, $match) === 1) {
            $push($match[1], 'description');
        }

        // Steam art is only ever a cached lookup: catalogue ids are local, and a
        // discovered id was resolved by explicit warm work, never here.
        // An explicit app id wins; otherwise a catalogue id, and only for an
        // unidentified egg the id discovered by explicit warm work.
        $steamAppId = $override?->steamAppId;
        if ($settings->hasArtSource('steam')) {
            if ($steamAppId === null && $identity['gameKey'] === null) {
                $steamAppId = SteamStore::cachedAppId((string) ($server->egg?->name ?? ''));
            }

            $steamUrls = $steamAppId !== null
                ? GameIdentity::steamHeaderUrlsForAppId($steamAppId)
                : GameIdentity::steamHeaderUrls($identity['gameKey']);

            foreach ($steamUrls as $url) {
                $push($url, 'steam');
            }
        }

        $target = ModpackCatalog::targetFor(
            $server,
            $settings,
            CurseForgeManifestReader::cachedTarget($server->uuid)
        );
        $project = null;
        if ($target !== null) {
            $project = $target['provider'] === 'curseforge'
                ? $this->curseforge->cachedProject($target)
                : $this->modrinth->cachedProject($target);
        }

        if ($target !== null && $project !== null) {
            if ($project['galleryUrl'] !== null) {
                $push($project['galleryUrl'], 'modpack');
            }

            // The provider default is the pack tier's last resort: it renders
            // when the project has no screenshot, or when its screenshot fails
            // to load, and every manual, egg and owner URL is pushed above it.
            // A cold project is skipped so a browser-side lookup still wins.
            $push($settings->providerArt($target['provider']), 'provider');
        }

        $icon = $project !== null && $project['iconUrl'] !== null
            ? ['url' => $project['iconUrl'], 'source' => 'modpack']
            : null;

        $modpack = $target !== null
            ? [
                'provider' => $target['provider'],
                'id' => $target['id'],
                'slug' => $target['slug'],
                'source' => $target['source'],
            ]
            : null;

        $pluginIcons = [];
        if ($canReadPlugins) {
            $cached = Cache::get(PluginManifestReader::iconsCacheKey($server->uuid), []);
            if (is_array($cached)) {
                foreach (array_slice($cached, 0, 8) as $plugin) {
                    if (! is_array($plugin)) {
                        continue;
                    }
                    $iconUrl = VisualUrl::modrinthAsset($plugin['iconUrl'] ?? null);
                    $projectId = $plugin['projectId'] ?? null;
                    $name = $plugin['name'] ?? null;
                    if (
                        $iconUrl === null
                        || ! is_string($projectId)
                        || ! is_string($name)
                        || ($plugin['verified'] ?? null) !== true
                    ) {
                        continue;
                    }

                    $pluginIcons[] = [
                        'projectId' => $projectId,
                        'iconUrl' => $iconUrl,
                        'name' => $name,
                        'verified' => true,
                    ];
                }
            }
        }

        $revision = hash('sha256', json_encode([
            'settings' => $settings->revision(),
            'uuid' => $server->uuid,
            'name' => $server->name,
            'description' => $description,
            'image' => $server->image,
            'egg' => $server->egg?->name,
            'tags' => $server->tagSlugs(),
            'startup' => $server->startup,
            'modpack' => $modpack,
            'modpackProject' => $project['revision'] ?? null,
            'steam' => $steamAppId,
            'plugins' => $pluginIcons,
            'pluginPermission' => $canReadPlugins,
        ], JSON_THROW_ON_ERROR));

        return [
            'revision' => $revision,
            'identity' => $identity,
            'background' => ['candidates' => $candidates],
            'icon' => $icon,
            'modpack' => $modpack,
            'pluginIcons' => $pluginIcons,
            'capabilities' => ['plugins' => $canReadPlugins],
        ];
    }
}
