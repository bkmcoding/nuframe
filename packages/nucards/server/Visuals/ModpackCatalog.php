<?php

declare(strict_types=1);

namespace NuCards\Visuals;

use Pterodactyl\Models\Server;

/**
 * The server does not search Modrinth by egg or name in Phase 1. It resolves
 * only an explicit config entry, a description tag or this verified bundled
 * map, then reads cached project metadata.
 */
final class ModpackCatalog
{
    /** @var list<array{pattern: string, id: string, slug: string}> */
    private const ENTRIES = [
        ['pattern' => '/cobblemon[^a-z]*(delta)/i', 'id' => 'C9FChyZ3', 'slug' => 'cobblemondelta'],
        ['pattern' => '/cobbleverse/i', 'id' => 'Jkb29YJU', 'slug' => 'cobbleverse'],
        ['pattern' => '/(cobblemon.*(neo|neoforge)|(neo|neoforge).*cobblemon)/i', 'id' => 'mHMxXbIu', 'slug' => 'cobblemon-neoforge'],
        ['pattern' => '/cobblemon/i', 'id' => '5FFgwNNP', 'slug' => 'cobblemon-fabric'],
        ['pattern' => '/better ?mc.*(fabric|bmc2)/i', 'id' => 'shFhR8Vx', 'slug' => 'better-mc-fabric-bmc2'],
        ['pattern' => '/better ?mc/i', 'id' => '4BV47HRn', 'slug' => 'better-mc-forge-bmc4'],
        ['pattern' => '/prominence/i', 'id' => 'EGs3lC8D', 'slug' => 'prominence-2-fabric'],
        ['pattern' => '/pixelmon/i', 'id' => 'vwgtbO0y', 'slug' => 'the-pixelmon-modpack'],
        ['pattern' => '/pokemon elysium/i', 'id' => 'fgUCZ5nU', 'slug' => 'pokemon-elysium'],
        ['pattern' => '/fabulously optimized/i', 'id' => '1KVo5zza', 'slug' => 'fabulously-optimized'],
        ['pattern' => '/vanilla perfected/i', 'id' => '1ocGzRHv', 'slug' => 'vanilla-perfected'],
        ['pattern' => '/sodium ?plus/i', 'id' => 'ch7UHY2J', 'slug' => 'sodiumplus'],
        ['pattern' => '/create ?\+|create plus/i', 'id' => 't1tOiUHZ', 'slug' => 'create_plus'],
        ['pattern' => '/skyblock enhanced/i', 'id' => 'e0oMrxjp', 'slug' => 'skyblock-enhanced'],
    ];

    /**
     * @return array{id: string|null, slug: string|null}|null
     */
    public static function targetFor(Server $server, VisualSettings $settings): ?array
    {
        $value = $settings->modpack($server->uuid);
        if ($value !== null) {
            $target = self::classify($value);
            if ($target !== null) {
                return $target;
            }
        }

        $description = (string) ($server->description ?? '');
        if (preg_match('/\[modpack:\s*([^\]]+?)\s*\]/i', $description, $match) === 1) {
            $target = self::classify($match[1]);
            if ($target !== null) {
                return $target;
            }
        }

        $eggName = (string) ($server->egg?->name ?? '');
        $image = (string) ($server->image ?? '');
        $haystack = trim($eggName.' '.$image);
        if ($haystack === '') {
            return null;
        }

        foreach (self::ENTRIES as $entry) {
            if (preg_match($entry['pattern'], $haystack) === 1) {
                return ['id' => $entry['id'], 'slug' => $entry['slug']];
            }
        }

        return null;
    }

    /**
     * @return array{id: string|null, slug: string|null}|null
     */
    private static function classify(string $value): ?array
    {
        $value = trim($value);
        if (preg_match('/^[A-Za-z0-9]{8}$/', $value) === 1) {
            return ['id' => $value, 'slug' => null];
        }

        if (preg_match('/^[a-z0-9][a-z0-9_-]{1,63}$/i', $value) === 1) {
            return ['id' => null, 'slug' => $value];
        }

        return null;
    }
}
