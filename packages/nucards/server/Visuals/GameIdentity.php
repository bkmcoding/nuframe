<?php

declare(strict_types=1);

namespace NuCards\Visuals;

use Pterodactyl\Models\Server;

/**
 * Server-side parity for the card's game detector. The pattern order matters:
 * first match wins, and Minecraft is last because a shared Java image must not
 * swallow a SteamCMD game whose egg or startup names the real title.
 */
final class GameIdentity
{
    /** @var list<array{key: string, pattern: string}> */
    private const PATTERNS = [
        ['key' => 'rust', 'pattern' => '/\brust\b|rustdedicated|rust-linux|rust-staging/i'],
        ['key' => 'ark', 'pattern' => '/\bark\b|survival evolved|shootergameserver/i'],
        ['key' => 'valheim', 'pattern' => '/valheim/i'],
        ['key' => 'palworld', 'pattern' => '/palworld|palserver/i'],
        ['key' => '7dtd', 'pattern' => '/7 days to die|7dtd|sdtd|7daystodie/i'],
        ['key' => 'terraria', 'pattern' => '/terraria|tmodloader|terrariaserver/i'],
        ['key' => 'gmod', 'pattern' => "/garry'?s mod|gmod|garrysmod/i"],
        ['key' => 'zomboid', 'pattern' => '/zomboid|projectzomboid/i'],
        ['key' => 'dayz', 'pattern' => '/\bdayz\b|dayzserver/i'],
        ['key' => 'satisfactory', 'pattern' => '/satisfactory|factoryserver/i'],
        ['key' => 'squad', 'pattern' => '/\bsquad\b|squadgameserver/i'],
        ['key' => 'cs2', 'pattern' => '/counter[- ]strike|cs2|csgo/i'],
        ['key' => 'conan', 'pattern' => '/conan exiles|conansandbox/i'],
        ['key' => 'forest', 'pattern' => '/the forest|sons of the forest|theforest/i'],
        ['key' => 'vrising', 'pattern' => '/v rising|vrising/i'],
        [
            'key' => 'minecraft',
            'pattern' => '/paper|spigot|bukkit|purpur|fabric|forge|quilt|neoforge|bungee|velocity|minecraft|vanilla|yolks:java|games:minecraft/i',
        ],
    ];

    /** @var array<string, array{label: string, glyph: string}> */
    private const IDENTITIES = [
        'minecraft' => ['label' => 'Minecraft', 'glyph' => 'gamepad'],
        'rust' => ['label' => 'Rust', 'glyph' => 'flame'],
        'ark' => ['label' => 'ARK', 'glyph' => 'boxes'],
        'valheim' => ['label' => 'Valheim', 'glyph' => 'leaf'],
        'palworld' => ['label' => 'Palworld', 'glyph' => 'sparkles'],
        '7dtd' => ['label' => '7 Days to Die', 'glyph' => 'boxes'],
        'terraria' => ['label' => 'Terraria', 'glyph' => 'sparkles'],
        'gmod' => ['label' => 'Garry’s Mod', 'glyph' => 'gamepad'],
        'zomboid' => ['label' => 'Project Zomboid', 'glyph' => 'boxes'],
        'dayz' => ['label' => 'DayZ', 'glyph' => 'boxes'],
        'satisfactory' => ['label' => 'Satisfactory', 'glyph' => 'boxes'],
        'squad' => ['label' => 'Squad', 'glyph' => 'gamepad'],
        'cs2' => ['label' => 'Counter-Strike 2', 'glyph' => 'gamepad'],
        'conan' => ['label' => 'Conan Exiles', 'glyph' => 'boxes'],
        'forest' => ['label' => 'The Forest', 'glyph' => 'leaf'],
        'vrising' => ['label' => 'V Rising', 'glyph' => 'sparkles'],
    ];

    /** @var array<string, int> */
    private const STEAM_APP_IDS = [
        'rust' => 252490,
        'ark' => 346110,
        'valheim' => 892970,
        'palworld' => 1623730,
        '7dtd' => 251570,
        'terraria' => 105600,
        'gmod' => 4000,
        'zomboid' => 108600,
        'dayz' => 221100,
        'satisfactory' => 526870,
        'squad' => 393380,
        'cs2' => 730,
        'conan' => 440900,
        'forest' => 242760,
        'vrising' => 1604030,
    ];

    /** @return array{label: string, glyph: string, gameKey: string|null} */
    public static function resolve(Server $server): array
    {
        $eggName = $server->egg?->name ?? '';
        $image = (string) ($server->image ?? '');
        $tags = implode(' ', $server->tagSlugs());
        $invocation = (string) ($server->startup ?? '');
        $haystack = trim(implode(' ', [$eggName, $image, $tags, $invocation]));

        $gameKey = null;
        if ($haystack !== '') {
            foreach (self::PATTERNS as $pattern) {
                if (preg_match($pattern['pattern'], $haystack) === 1) {
                    $gameKey = $pattern['key'];
                    break;
                }
            }
        }

        $identity = $gameKey !== null ? (self::IDENTITIES[$gameKey] ?? null) : null;

        return [
            'label' => $identity['label'] ?? 'Server',
            'glyph' => $identity['glyph'] ?? 'server',
            'gameKey' => $gameKey,
        ];
    }

    /** @return list<string> */
    public static function steamHeaderUrls(?string $gameKey): array
    {
        $appId = $gameKey !== null ? (self::STEAM_APP_IDS[$gameKey] ?? null) : null;
        if ($appId === null) {
            return [];
        }

        return [
            "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{$appId}/header.jpg",
            "https://cdn.cloudflare.steamstatic.com/steam/apps/{$appId}/header.jpg",
        ];
    }
}
