<?php

declare(strict_types=1);

namespace NuCards\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use NuCards\Visuals\CurseForgeClient;
use NuCards\Visuals\CurseForgeManifestReader;
use NuCards\Visuals\ModpackCatalog;
use NuCards\Visuals\VisualSettings;
use Pterodactyl\Http\Controllers\Controller;
use Pterodactyl\Models\Server;
use Pterodactyl\Services\Extensions\ExtensionSettings;

/**
 * Reads and writes the maps the NuCards admin page manages:
 * `modpack` (server UUID => Modrinth slug/id), `curseforge` (server UUID =>
 * CurseForge slug/id) and `art` (server UUID => URL).
 *
 * All live in the extension settings store, which is the same store the
 * frontend settings definition reads, so a saved value reaches every card on
 * the next page load. No migration and no per-card request are involved.
 */
class ArtworkController extends Controller
{
    private const MAX_SERVERS = 50;

    public function index(Request $request, CurseForgeClient $curseforge): JsonResponse
    {
        $search = trim((string) $request->query('q', ''));
        $settings = $this->settings();
        $visuals = VisualSettings::load();
        $curseforgeEnabled = $visuals->hasArtSource('curseforge');

        $servers = Server::query()
            ->with(['egg:id,name', 'egg.tags:id,slug'])
            ->when($search !== '', static function ($query) use ($search): void {
                $query->where(static function ($query) use ($search): void {
                    $query->where('name', 'like', '%'.$search.'%')
                        ->orWhere('uuid', 'like', '%'.$search.'%')
                        ->orWhereHas('egg', static fn ($egg) => $egg->where('name', 'like', '%'.$search.'%'));
                });
            })
            ->orderBy('name')
            ->limit(self::MAX_SERVERS)
            // Server::$with eager-loads allocation, so allocation_id must be
            // selected even though this screen only reads the egg. The extra
            // fields let the same cache-only target resolution run here.
            ->get(['uuid', 'name', 'egg_id', 'allocation_id', 'description', 'image', 'startup']);

        $values = $settings->all();
        $modpacks = $this->map($values['modpack'] ?? '{}');
        $curseforgeMap = $this->map($values['curseforge'] ?? '{}');
        $art = $this->map($values['art'] ?? '{}');

        return new JsonResponse([
            'data' => $servers->map(function (Server $server) use ($modpacks, $curseforgeMap, $art, $visuals, $curseforgeEnabled, $curseforge): array {
                return [
                    'uuid' => $server->uuid,
                    'name' => $server->name,
                    'egg' => $server->egg?->name,
                    'modpack' => $modpacks[$server->uuid] ?? null,
                    'curseforge' => $curseforgeMap[$server->uuid] ?? null,
                    'curseforgeStatus' => $this->curseforgeStatus($server, $visuals, $curseforge, $curseforgeEnabled),
                    'art' => $art[$server->uuid] ?? null,
                ];
            })->values(),
        ]);
    }

    /**
     * Cache-only status for the admin page. It deliberately never contacts
     * curse.tools: a dashboard screen must stay responsive during an outage.
     * `ready` means the project metadata is cached, `unavailable` means a
     * recent warm attempt failed, and `missing` means it has not been warmed.
     */
    private function curseforgeStatus(
        Server $server,
        VisualSettings $settings,
        CurseForgeClient $curseforge,
        bool $enabled
    ): ?string {
        if (! $enabled) {
            return null;
        }

        $target = ModpackCatalog::targetFor(
            $server,
            $settings,
            CurseForgeManifestReader::cachedTarget($server->uuid)
        );

        if ($target === null || ($target['provider'] ?? null) !== 'curseforge') {
            return null;
        }

        if ($curseforge->cachedProject($target) !== null) {
            return 'ready';
        }

        return $curseforge->failedRecently($target) ? 'unavailable' : 'missing';
    }

    public function update(Request $request, Server $server): JsonResponse
    {
        $data = $request->validate([
            'modpack' => ['sometimes', 'nullable', 'string', 'max:64', 'alpha_dash:ascii'],
            'curseforge' => ['sometimes', 'nullable', 'string', 'max:64', 'alpha_dash:ascii'],
            'art' => ['sometimes', 'nullable', 'string', 'max:2048', 'url:https'],
        ]);

        $settings = $this->settings();

        if (array_key_exists('modpack', $data)) {
            $this->writeEntry($settings, 'modpack', $server->uuid, $data['modpack']);
        }

        if (array_key_exists('curseforge', $data)) {
            $this->writeEntry($settings, 'curseforge', $server->uuid, $data['curseforge']);
        }

        if (array_key_exists('art', $data)) {
            $this->writeEntry($settings, 'art', $server->uuid, $data['art']);
        }

        // Echo exactly the fields that changed; the page patches its own row.
        return new JsonResponse(['uuid' => $server->uuid, ...$data]);
    }

    public function updatePreferences(Request $request): JsonResponse
    {
        $data = $request->validate([
            'artSource' => ['required', 'array', 'min:1'],
            'artSource.*' => ['string', 'in:preset,steam,modrinth,curseforge'],
        ]);

        $settings = $this->settings();
        $settings->set('artSource', array_values(array_unique($data['artSource'])));

        return new JsonResponse(['artSource' => $settings->get('artSource', ['preset'])]);
    }

    private function settings(): ExtensionSettings
    {
        return new ExtensionSettings('nucards');
    }

    /** @return array<string, mixed> */
    private function map(mixed $value): array
    {
        if (is_string($value)) {
            $value = json_decode($value, true);
        }

        return is_array($value) && ! array_is_list($value) ? $value : [];
    }

    private function writeEntry(ExtensionSettings $settings, string $key, string $uuid, ?string $value): void
    {
        $map = $this->map($settings->get($key, '{}'));

        if ($value === null) {
            unset($map[$uuid]);
        } else {
            $map[$uuid] = $value;
        }

        // The setting is one JSON text value, so the whole map is rewritten.
        // An empty map stays {} rather than being dropped, so clearing the
        // last entry still reaches the frontend.
        $settings->set($key, json_encode((object) $map, JSON_THROW_ON_ERROR));
    }
}
