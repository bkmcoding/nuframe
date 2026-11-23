<?php

declare(strict_types=1);

namespace NuCards\Visuals;

use Pterodactyl\Models\Server;

/**
 * The server does not search either catalogue by egg or name. It resolves only
 * an explicit config entry, a description tag or one of these verified bundled
 * maps, then reads cached project metadata.
 *
 * Provider order is explicit CurseForge map → explicit Modrinth map → tag →
 * manifest-derived CurseForge project → bundled Modrinth → bundled CurseForge.
 * Modrinth wins a bundled tie because its metadata usually includes a gallery
 * image; the admin can override either way without touching a file.
 */
final class ModpackCatalog
{
    /** @var list<array{pattern: string, id: string, slug: string}> */
    private const MODRINTH_ENTRIES = [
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
     * Mirror of src/client/curseforgeSlugs.ts. Keep the order and patterns in
     * sync; the browser and the shared visuals bridge must resolve the same egg
     * to the same project.
     *
     * @var list<array{pattern: string, id: string, slug: string}>
     */
    private const CURSEFORGE_ENTRIES = [
        ['pattern' => '/all the mods 9.*(no[\s_-]*frills)|\batm9[\s_-]*no[\s_-]*frills\b/i', 'id' => '959010', 'slug' => 'all-the-mods-9-no-frills'],
        ['pattern' => '/all the mods 9.*(expert)|\batm9[\s_-]*(e|expert)\b/i', 'id' => '1769568', 'slug' => 'all-the-mods-9-expert'],
        ['pattern' => '/all the mods 9.*(sky|atm9sky)|\batm9[\s_-]*sky\b/i', 'id' => '967745', 'slug' => 'all-the-mods-9-sky'],
        ['pattern' => '/\batm9\b|all the mods 9/i', 'id' => '715572', 'slug' => 'all-the-mods-9'],
        ['pattern' => '/all the mods 10.*(sky|atm10sky)|\batm10[\s_-]*sky\b/i', 'id' => '1298402', 'slug' => 'all-the-mods-10-sky'],
        ['pattern' => '/\batm10\b|all the mods 10/i', 'id' => '925200', 'slug' => 'all-the-mods-10'],
        ['pattern' => '/\batm11\b|all the mods 11/i', 'id' => '1148445', 'slug' => 'all-the-mods-11'],
        ['pattern' => '/\batm8\b|all the mods 8/i', 'id' => '520914', 'slug' => 'all-the-mods-8'],
        ['pattern' => '/\batm6\b|all the mods 6/i', 'id' => '381671', 'slug' => 'all-the-mods-6'],
        ['pattern' => '/vault hunters[\s_-]*(3(?:rd)?|third|iii)\b|\bvh3\b/i', 'id' => '711537', 'slug' => 'vault-hunters-1-18-2'],
        ['pattern' => '/vault hunters[\s_-]*(2(?:nd)?|second|ii)\b|\bvh2\b/i', 'id' => '458201', 'slug' => 'vault-hunters-official-modpack'],
        ['pattern' => '/rlcraft.*dregora/i', 'id' => '1003933', 'slug' => 'rlcraft-dregora'],
        ['pattern' => '/rlcraft/i', 'id' => '285109', 'slug' => 'rlcraft'],
        ['pattern' => '/dawn ?craft/i', 'id' => '829758', 'slug' => 'dawn-craft'],
        ['pattern' => '/better ?mc.*(fabric|bmc2)/i', 'id' => '873389', 'slug' => 'better-mc-fabric-bmc2'],
        ['pattern' => '/better ?mc.*(neo|bmc5)/i', 'id' => '462042', 'slug' => 'better-mc-neoforge-bmc5'],
        ['pattern' => '/better ?mc/i', 'id' => '876781', 'slug' => 'better-mc-forge-bmc4'],
        ['pattern' => '/pixelmon/i', 'id' => '389615', 'slug' => 'the-pixelmon-modpack'],
        ['pattern' => '/create.*astral/i', 'id' => '681792', 'slug' => 'create-astral'],
        ['pattern' => '/create.*above and beyond|create.*aab/i', 'id' => '542763', 'slug' => 'create-above-and-beyond'],
        ['pattern' => '/create.*arcane engineering/i', 'id' => '662191', 'slug' => 'create-arcane-engineering'],
        ['pattern' => '/skyfactory ?4/i', 'id' => '296062', 'slug' => 'skyfactory-4'],
        ['pattern' => '/sevtech/i', 'id' => '268208', 'slug' => 'sevtech-ages'],
        ['pattern' => '/meatball ?craft/i', 'id' => '411966', 'slug' => 'meatballcraft'],
        ['pattern' => '/greedy ?craft/i', 'id' => '440559', 'slug' => 'greedycraft'],
        ['pattern' => '/ftb.*skies/i', 'id' => '1091252', 'slug' => 'ftb-skies'],
        ['pattern' => '/ftb.*stone ?block ?3/i', 'id' => '1091305', 'slug' => 'ftb-stoneblock-3'],
    ];

    /**
     * @param  array{provider: string, id: string, slug: string|null}|null  $manifestTarget
     * @return array{provider: string, id: string|null, slug: string|null, source: string}|null
     */
    public static function targetFor(
        Server $server,
        VisualSettings $settings,
        ?array $manifestTarget = null
    ): ?array {
        $sources = $settings->artSources();
        $modrinth = in_array('modrinth', $sources, true);
        $curseforge = in_array('curseforge', $sources, true);

        if ($curseforge) {
            $value = $settings->curseforge($server->uuid);
            if ($value !== null) {
                $target = self::classify($value, 'curseforge');
                if ($target !== null) {
                    return [...$target, 'source' => 'config'];
                }
            }
        }

        if ($modrinth) {
            $value = $settings->modpack($server->uuid);
            if ($value !== null) {
                $target = self::classify($value, 'modrinth');
                if ($target !== null) {
                    return [...$target, 'source' => 'config'];
                }
            }
        }

        $description = (string) ($server->description ?? '');
        if (preg_match('/\[modpack:\s*([^\]]+?)\s*\]/i', $description, $match) === 1) {
            $value = trim($match[1]);
            $provider = preg_match('/^curseforge:/i', $value) === 1 ? 'curseforge' : 'modrinth';
            $enabled = $provider === 'curseforge' ? $curseforge : $modrinth;

            if ($enabled) {
                $target = self::classify(preg_replace('/^curseforge:/i', '', $value) ?? '', $provider);
                if ($target !== null) {
                    return [...$target, 'source' => 'tag'];
                }
            }
        }

        if (
            $curseforge
            && $manifestTarget !== null
            && ($manifestTarget['provider'] ?? null) === 'curseforge'
            && is_string($manifestTarget['id'] ?? null)
            && preg_match('/^\d{1,10}$/', $manifestTarget['id']) === 1
        ) {
            return [
                'provider' => 'curseforge',
                'id' => $manifestTarget['id'],
                'slug' => null,
                'source' => 'manifest',
            ];
        }

        $eggName = (string) ($server->egg?->name ?? '');
        $image = (string) ($server->image ?? '');
        $haystack = trim($eggName.' '.$image);
        if ($haystack === '') {
            return null;
        }

        if ($modrinth) {
            foreach (self::MODRINTH_ENTRIES as $entry) {
                if (preg_match($entry['pattern'], $haystack) === 1) {
                    return [
                        'provider' => 'modrinth',
                        'id' => $entry['id'],
                        'slug' => $entry['slug'],
                        'source' => 'catalogue',
                    ];
                }
            }
        }

        if ($curseforge) {
            foreach (self::CURSEFORGE_ENTRIES as $entry) {
                if (preg_match($entry['pattern'], $haystack) === 1) {
                    return [
                        'provider' => 'curseforge',
                        'id' => $entry['id'],
                        'slug' => $entry['slug'],
                        'source' => 'catalogue',
                    ];
                }
            }
        }

        return null;
    }

    /**
     * @return array{provider: string, id: string|null, slug: string|null}|null
     */
    private static function classify(string $value, string $provider): ?array
    {
        $value = trim($value);
        if ($provider === 'curseforge' && preg_match('/^\d{1,10}$/', $value) === 1) {
            return ['provider' => 'curseforge', 'id' => $value, 'slug' => null];
        }

        if ($provider === 'modrinth' && preg_match('/^[A-Za-z0-9]{8}$/', $value) === 1) {
            return ['provider' => 'modrinth', 'id' => $value, 'slug' => null];
        }

        if (preg_match('/^[a-z0-9][a-z0-9_-]{1,63}$/i', $value) === 1) {
            return ['provider' => $provider, 'id' => null, 'slug' => $value];
        }

        return null;
    }
}
