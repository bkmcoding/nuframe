<?php

declare(strict_types=1);

namespace NuCards\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Pterodactyl\Http\Controllers\Controller;
use Pterodactyl\Models\Server;
use Pterodactyl\Services\Extensions\ExtensionSettings;

/**
 * Reads and writes the two maps the NuCards admin page manages:
 * `modpack` (server UUID => Modrinth slug/id) and `art` (server UUID => URL).
 *
 * Both live in the extension settings store, which is the same store the
 * frontend settings definition reads, so a saved value reaches every card on
 * the next page load. No migration and no per-card request are involved.
 */
class ArtworkController extends Controller
{
    private const MAX_SERVERS = 50;

    public function index(Request $request): JsonResponse
    {
        $search = trim((string) $request->query('q', ''));
        $settings = $this->settings();

        $servers = Server::query()
            ->with('egg:id,name')
            ->when($search !== '', static function ($query) use ($search): void {
                $query->where(static function ($query) use ($search): void {
                    $query->where('name', 'like', '%'.$search.'%')
                        ->orWhere('uuid', 'like', '%'.$search.'%')
                        ->orWhereHas('egg', static fn ($egg) => $egg->where('name', 'like', '%'.$search.'%'));
                });
            })
            ->orderBy('name')
            ->limit(self::MAX_SERVERS)
            ->get(['uuid', 'name', 'egg_id']);

        $modpacks = $this->map($settings->get('modpack', []));
        $art = $this->map($settings->get('art', []));

        return new JsonResponse([
            'data' => $servers->map(static fn (Server $server): array => [
                'uuid' => $server->uuid,
                'name' => $server->name,
                'egg' => $server->egg?->name,
                'modpack' => $modpacks[$server->uuid] ?? null,
                'art' => $art[$server->uuid] ?? null,
            ])->values(),
        ]);
    }

    public function update(Request $request, Server $server): JsonResponse
    {
        $data = $request->validate([
            'modpack' => ['sometimes', 'nullable', 'string', 'max:64', 'regex:/^[A-Za-z0-9][A-Za-z0-9_-]{1,63}$/'],
            'art' => ['sometimes', 'nullable', 'string', 'max:2048', 'regex:#^https://[^\s]+$#i'],
        ]);

        $settings = $this->settings();

        if (array_key_exists('modpack', $data)) {
            $this->writeEntry($settings, 'modpack', $server->uuid, $data['modpack']);
        }

        if (array_key_exists('art', $data)) {
            $this->writeEntry($settings, 'art', $server->uuid, $data['art']);
        }

        return new JsonResponse([
            'uuid' => $server->uuid,
            'modpack' => $this->map($settings->get('modpack', []))[$server->uuid] ?? null,
            'art' => $this->map($settings->get('art', []))[$server->uuid] ?? null,
        ]);
    }

    public function updatePreferences(Request $request): JsonResponse
    {
        $data = $request->validate([
            'artSource' => ['required', 'array', 'min:1'],
            'artSource.*' => ['string', 'in:preset,steam,modrinth'],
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
        if ($value instanceof \stdClass) {
            $value = (array) $value;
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
