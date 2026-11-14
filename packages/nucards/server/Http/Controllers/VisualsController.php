<?php

declare(strict_types=1);

namespace NuCards\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use NuCards\Visuals\VisualResolver;
use NuCards\Visuals\VisualSettings;
use Pterodactyl\Enum\Permissions;
use Pterodactyl\Http\Controllers\Controller;
use Pterodactyl\Models\Server;

/**
 * One batch request per dashboard page. Unknown and inaccessible UUIDs are
 * omitted rather than turned into per-server 403s, so the endpoint cannot be
 * used to probe another account's server list.
 */
final class VisualsController extends Controller
{
    private const MAX_BATCH = 100;

    public function __invoke(Request $request, VisualResolver $resolver): JsonResponse|Response
    {
        $raw = $request->query('servers', []);
        if (! is_array($raw)) {
            return $this->badRequest('The servers parameter must be an array.');
        }

        if (count($raw) > self::MAX_BATCH) {
            return $this->badRequest('At most 100 servers may be requested at once.');
        }

        $requested = [];
        foreach ($raw as $value) {
            if (! is_string($value)) {
                continue;
            }

            $value = mb_strtolower(trim($value));
            if (preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/', $value) === 1) {
                $requested[$value] = true;
            }
        }

        $user = $request->user();
        $servers = [];
        $settings = VisualSettings::load();

        if ($requested !== [] && $user !== null) {
            $models = $user->accessibleServers()
                ->whereIn('servers.uuid', array_keys($requested))
                ->with(['egg:id,name', 'egg.tags:id,slug'])
                ->get();

            foreach ($models as $server) {
                /** @var Server $server */
                $canReadPlugins = $user->can(Permissions::FileRead->value, $server);
                $servers[$server->uuid] = $resolver->resolve($server, $settings, $canReadPlugins);
            }
        }

        ksort($servers);
        $etag = '"'.hash('sha256', json_encode($servers, JSON_THROW_ON_ERROR)).'"';
        $headers = [
            'Cache-Control' => 'private, no-cache',
            'ETag' => $etag,
        ];

        $incoming = trim((string) $request->header('If-None-Match'));
        if ($incoming !== '' && ($incoming === $etag || $incoming === 'W/'.$etag)) {
            return new Response('', Response::HTTP_NOT_MODIFIED, $headers);
        }

        return new JsonResponse([
            'schemaVersion' => 1,
            'generatedAt' => now()->utc()->format('Y-m-d\TH:i:s\Z'),
            'servers' => (object) $servers,
        ], Response::HTTP_OK, $headers);
    }

    private function badRequest(string $message): JsonResponse
    {
        return new JsonResponse(
            ['message' => $message],
            Response::HTTP_BAD_REQUEST,
            ['Cache-Control' => 'no-store']
        );
    }
}
