<?php

declare(strict_types=1);

namespace NuCards\Visuals;

use Pterodactyl\Models\Server;

/**
 * The third-party artwork work shared by `nucards:visuals:warm` and the
 * Admin → NuCards refresh action, so the page cannot resolve a server
 * differently from the command.
 *
 * It writes the caches the dashboard later reads and never renders anything.
 * Plugin icons are not artwork and stay in the command.
 */
final class VisualsWarmer
{
    public function __construct(
        private readonly ModrinthClient $modrinth,
        private readonly CurseForgeClient $curseforge,
        private readonly CurseForgeManifestReader $curseforgeManifests
    ) {}

    /**
     * Resolve a server's modpack project and Steam app id into the cache.
     *
     * `$force` re-reads manifests, re-resolves pack metadata and repeats
     * Steam store searches. `$retryFailures` ignores a target's failure
     * window, so an administrator who just clicked Refresh does not have to
     * wait out an outage that has already passed; it never repeats a cached
     * Steam search, which is a store query rather than a failed target.
     *
     * `$deadline` is an absolute `microtime(true)` value. It stops the steps
     * that have not started yet, so a view refresh cannot walk a whole fleet
     * after its budget is spent. A call already in flight finishes.
     *
     * @return list<string> notes for the command output
     */
    public function warmArtwork(
        Server $server,
        VisualSettings $settings,
        bool $force = false,
        bool $retryFailures = false,
        ?float $deadline = null
    ): array {
        // An explicit config or description tag already wins over manifest
        // detection. Skip the Wings read and name search for those servers;
        // only a cold target or a catalogue match still needs the manifest
        // checked before the catalogue wins.
        $known = ModpackCatalog::targetFor($server, $settings);
        $manifestTarget = ! self::expired($deadline)
            && $settings->hasArtSource('curseforge')
            && ($known === null || $known['source'] === 'catalogue')
            ? $this->curseforgeManifests->resolveTarget(
                $server,
                $this->curseforge,
                $force,
                $retryFailures,
                $deadline
            )
            : null;

        $target = ModpackCatalog::targetFor($server, $settings, $manifestTarget);
        if ($target !== null) {
            $client = $target['provider'] === 'curseforge' ? $this->curseforge : $this->modrinth;
            // The manifest step resolved this target and wrote the project to
            // the cache; on a forced run it re-resolved it too. Forcing the
            // main warm again would repeat the same CurseForge request.
            $client->warmProject($target, $retryFailures, $force && $manifestTarget === null, $deadline);
        }

        if (self::expired($deadline)) {
            return [];
        }

        return $this->warmSteam($server, $settings, $force);
    }

    private static function expired(?float $deadline): bool
    {
        return $deadline !== null && microtime(true) >= $deadline;
    }

    /**
     * Eggs the bundled catalogue cannot identify are looked up in Valve's
     * keyless store search, so their cards can show real key art. Only one
     * unambiguous result is accepted, and only while `artSource` includes
     * `steam` — otherwise a warm run would make third-party requests nobody
     * asked for.
     *
     * @return list<string>
     */
    private function warmSteam(Server $server, VisualSettings $settings, bool $force): array
    {
        if (! $settings->hasArtSource('steam')) {
            return [];
        }

        // An explicit admin choice is not something to second-guess by search.
        if (GameOverride::for($server, $settings) !== null) {
            return [];
        }

        $eggName = (string) ($server->egg?->name ?? '');
        if ($eggName === '' || GameIdentity::resolve($server)['gameKey'] !== null) {
            return [];
        }

        $appId = SteamStore::warmAppId($eggName, $force);
        if ($appId === null) {
            return [];
        }

        return [sprintf(
            'Steam: %s -> app %d (search: %s)',
            $eggName,
            $appId,
            (string) SteamStore::searchTerm($eggName)
        )];
    }
}
