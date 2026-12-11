<?php

declare(strict_types=1);

namespace NuCards\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use NuCards\Visuals\CurseForgeClient;
use NuCards\Visuals\CurseForgeManifestReader;
use NuCards\Visuals\GameOverride;
use NuCards\Visuals\ModpackCatalog;
use NuCards\Visuals\VisualSettings;
use NuCards\Visuals\VisualsWarmer;
use Pterodactyl\Http\Controllers\Controller;
use Pterodactyl\Models\Server;
use Pterodactyl\Services\Extensions\ExtensionSettings;

/**
 * Reads and writes the maps the NuCards admin page manages: `modpack`
 * (server UUID => Modrinth slug/id), `curseforge` (server UUID => CurseForge
 * slug/id), `art` (server UUID => URL) and `game` (server UUID or egg name =>
 * catalogue game key or Steam app id).
 *
 * All live in the extension settings store, which is the same store the
 * frontend settings definition reads, so a saved value reaches every card on
 * the next page load. No migration and no per-card request are involved.
 */
class ArtworkController extends Controller
{
    private const MAX_SERVERS = 50;

    /**
     * Seconds within which one view refresh may start new third-party work. A
     * lookup already in flight finishes, so the pass can overrun this by one
     * call; it never starts another row, project lookup or gallery probe after
     * it. A view holds up to 50 servers, and an unresponsive third party must
     * not hold a PHP worker (or the administrator's tab) for a minute: the
     * response says how many rows are still queued for the next click.
     */
    private const REFRESH_BUDGET_SECONDS = 20;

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
        $games = $this->normalisedMap($values['game'] ?? '{}');

        return new JsonResponse([
            'data' => $servers->map(function (Server $server) use ($modpacks, $curseforgeMap, $art, $games, $visuals, $curseforgeEnabled, $curseforge): array {
                $eggName = (string) ($server->egg?->name ?? '');
                $eggKey = mb_strtolower(trim($eggName));

                $uuidValue = $games[mb_strtolower($server->uuid)] ?? null;
                $eggValue = $eggKey !== '' ? ($games[$eggKey] ?? null) : null;
                $game = is_string($uuidValue) ? $uuidValue : (is_string($eggValue) ? $eggValue : null);

                return [
                    'uuid' => $server->uuid,
                    'name' => $server->name,
                    'egg' => $server->egg?->name,
                    'modpack' => $modpacks[$server->uuid] ?? null,
                    'curseforge' => $curseforgeMap[$server->uuid] ?? null,
                    'curseforgeStatus' => $this->curseforgeStatus($server, $visuals, $curseforge, $curseforgeEnabled),
                    'art' => $art[$server->uuid] ?? null,
                    'game' => $game,
                    'gameScope' => $game === null ? null : (is_string($uuidValue) ? 'server' : 'egg'),
                ];
            })->values(),
        ]);
    }

    /**
     * Cache-only status for the admin page. It deliberately never contacts
     * curse.tools: a dashboard screen must stay responsive during an outage.
     * `ready` means the cached project has a background image, `no-background`
     * means it is cached with an icon but CurseForge publishes no screenshot
     * (so the card uses the provider default or the generated cover),
     * `unavailable` means a recent warm attempt failed, and `missing` means it
     * has not been warmed.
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

        $project = $curseforge->cachedProject($target);
        if ($project !== null) {
            // Icon-only packs are the largest misleading case: half the bundled
            // CurseForge catalogue has no screenshot, so their cards fall back
            // to the provider default or the generated cover and look like a
            // failed lookup.
            return ($project['galleryUrl'] ?? null) === null ? 'no-background' : 'ready';
        }

        return $curseforge->failedRecently($target) ? 'unavailable' : 'missing';
    }

    /**
     * Re-resolve artwork for one server. This is the only admin action that
     * contacts a third party: it runs the same warm work as
     * `nucards:visuals:warm` — same target resolution, same caches — then
     * reports the cache-only state the row already knows, so the page never
     * has to guess whether the lookup helped.
     */
    public function refresh(Server $server, VisualsWarmer $warmer, CurseForgeClient $curseforge): JsonResponse
    {
        $visuals = VisualSettings::load();
        $warmer->warmArtwork($server, $visuals, retryFailures: true);

        return new JsonResponse([
            'data' => [$this->refreshedRow($server, $visuals, $curseforge)],
        ]);
    }

    /**
     * Re-resolve artwork for the rows the page is showing. The browser sends
     * the UUIDs rather than a search string, so exactly the visible set is
     * refreshed, and unknown or deleted servers are skipped instead of
     * failing the batch. `remaining` counts the rows the time budget left for
     * the next click.
     */
    public function refreshMany(Request $request, VisualsWarmer $warmer, CurseForgeClient $curseforge): JsonResponse
    {
        $data = $request->validate([
            'uuids' => ['required', 'array', 'min:1', 'max:'.self::MAX_SERVERS],
            'uuids.*' => ['string', 'max:36'],
        ]);

        $visuals = VisualSettings::load();
        $uuids = array_values(array_unique($data['uuids']));
        $servers = Server::query()
            ->with(['egg:id,name', 'egg.tags:id,slug'])
            ->whereIn('uuid', $uuids)
            ->get(['uuid', 'name', 'egg_id', 'allocation_id', 'description', 'image', 'startup'])
            ->keyBy('uuid');

        $deadline = microtime(true) + self::REFRESH_BUDGET_SECONDS;
        $rows = [];
        $remaining = 0;

        foreach ($uuids as $uuid) {
            $server = $servers->get($uuid);
            if (! $server instanceof Server) {
                continue;
            }

            if ($remaining > 0 || microtime(true) >= $deadline) {
                $remaining++;
                continue;
            }

            $warmer->warmArtwork($server, $visuals, retryFailures: true, deadline: $deadline);
            $rows[] = $this->refreshedRow($server, $visuals, $curseforge);
        }

        return new JsonResponse(['data' => $rows, 'remaining' => $remaining]);
    }

    /** @return array{uuid: string, curseforgeStatus: string|null} */
    private function refreshedRow(Server $server, VisualSettings $visuals, CurseForgeClient $curseforge): array
    {
        return [
            'uuid' => $server->uuid,
            'curseforgeStatus' => $this->curseforgeStatus(
                $server,
                $visuals,
                $curseforge,
                $visuals->hasArtSource('curseforge')
            ),
        ];
    }

    public function update(Request $request, Server $server): JsonResponse
    {
        $data = $request->validate([
            'modpack' => ['sometimes', 'nullable', 'string', 'max:64', 'alpha_dash:ascii'],
            'curseforge' => ['sometimes', 'nullable', 'string', 'max:64', 'alpha_dash:ascii'],
            'art' => ['sometimes', 'nullable', 'string', 'max:2048', 'url:https'],
            'game' => [
                'sometimes',
                'nullable',
                'string',
                'max:64',
                function (string $attribute, mixed $value, \Closure $fail): void {
                    if (GameOverride::parse($value) === null) {
                        $fail('Use a catalogue game key, a Steam app id such as 730, or steam:730.');
                    }
                },
            ],
            'gameScope' => ['sometimes', 'string', 'in:server,egg'],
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

        if (array_key_exists('game', $data)) {
            $scope = $data['gameScope'] ?? 'server';
            $eggName = (string) ($server->egg?->name ?? '');

            if ($scope === 'egg' && $eggName === '') {
                throw ValidationException::withMessages([
                    'game' => 'This server has no egg name to scope an override to.',
                ]);
            }

            $override = GameOverride::parse($data['game']);
            $mapKey = $scope === 'egg' ? mb_strtolower(trim($eggName)) : $server->uuid;
            $this->writeEntry($settings, 'game', $mapKey, $override?->toStorageValue());

            $data['game'] = $override?->toStorageValue();
            $data['gameScope'] = $override === null ? null : $scope;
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

    /** @return array<string, mixed> */
    private function normalisedMap(mixed $value): array
    {
        $normalised = [];
        foreach ($this->map($value) as $key => $entry) {
            if (is_string($key)) {
                $normalised[mb_strtolower(trim($key))] = $entry;
            }
        }

        return $normalised;
    }

    private function writeEntry(ExtensionSettings $settings, string $key, string $mapKey, ?string $value): void
    {
        $map = $this->map($settings->get($key, '{}'));

        if ($value === null) {
            unset($map[$mapKey]);
        } else {
            $map[$mapKey] = $value;
        }

        // The setting is one JSON text value, so the whole map is rewritten.
        // An empty map stays {} rather than being dropped, so clearing the
        // last entry still reaches the frontend.
        $settings->set($key, json_encode((object) $map, JSON_THROW_ON_ERROR));
    }
}
