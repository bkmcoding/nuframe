<?php

declare(strict_types=1);

namespace NuCards\Visuals;

use Pterodactyl\Models\Server;

/**
 * Server-side mirror of `src/client/gameCatalog.ts`.
 *
 * The three tables below are copied verbatim from that catalogue so the card
 * and the shared bridge agree on a game's key, label, glyph and Steam app id.
 * `tests/gameCatalog.parity.test.ts` reads this file and fails when they drift.
 *
 * Detection weighs fields instead of trusting one. The egg name and the startup
 * invocation are strong evidence; the image, tags and server name only rank
 * candidates, so `yolks:java` cannot make every Java egg Minecraft on its own.
 * The highest score wins, ties keep the earlier entry, and Minecraft (with
 * Bedrock just ahead of it) is last so a SteamCMD game on a shared Java image
 * is not swallowed by it. An entry may carry `exclude`, which vetoes it when it
 * matches the whole haystack — Minecraft uses it for Forgejo and Vanilla WoW.
 * Patterns never contain a `/`, so they stay readable as a single-quoted PHP
 * string and in the parity test.
 */
final class GameIdentity
{
    /** Strong evidence identifies; weak evidence only separates candidates. */
    private const FIELD_WEIGHTS = ['egg' => 3, 'startup' => 2, 'image' => 1, 'tags' => 1, 'name' => 1];

    /** @var list<array{key: string, pattern: string, exclude?: string}> */
    private const PATTERNS = [
        ['key' => 'rust', 'pattern' => '/\\brust\\b|rustdedicated|rust-linux|rust-staging|rustserver/i'],
        ['key' => 'ark', 'pattern' => '/\\bark\\b|survival evolved|shootergameserver/i'],
        ['key' => 'valheim', 'pattern' => '/valheim/i'],
        ['key' => 'palworld', 'pattern' => '/palworld|palserver/i'],
        ['key' => '7dtd', 'pattern' => '/7 days to die|7dtd|sdtd|7daystodie|7-days-to-die/i'],
        ['key' => 'terraria', 'pattern' => '/terraria|tmodloader|terrariaserver/i'],
        ['key' => 'gmod', 'pattern' => "/garry'?s mod|gmod|garrysmod/i"],
        ['key' => 'zomboid', 'pattern' => '/zomboid|projectzomboid/i'],
        ['key' => 'dayz', 'pattern' => '/\\bdayz\\b|dayzserver|dayz-linux/i'],
        ['key' => 'satisfactory', 'pattern' => '/satisfactory|factoryserver/i'],
        ['key' => 'squad', 'pattern' => '/\\bsquad\\b|squadgameserver/i'],
        ['key' => 'cs2', 'pattern' => '/counter[- ]strike|counterstrike|csgo|cs2/i'],
        ['key' => 'conan', 'pattern' => '/conan exiles|conansandbox/i'],
        ['key' => 'forest', 'pattern' => '/the forest|sons of the forest|theforest|sonsoftheforest/i'],
        ['key' => 'vrising', 'pattern' => '/\\bv rising\\b|vrising/i'],
        ['key' => 'tf2', 'pattern' => '/team fortress|tf2/i'],
        ['key' => 'l4d2', 'pattern' => '/left 4 dead|l4d2/i'],
        ['key' => 'unturned', 'pattern' => '/unturned/i'],
        ['key' => 'arma3', 'pattern' => '/arma 3|arma3|arma iii/i'],
        ['key' => 'spaceengineers', 'pattern' => '/space engineers|spaceengineers/i'],
        ['key' => 'barotrauma', 'pattern' => '/barotrauma/i'],
        ['key' => 'factorio', 'pattern' => '/factorio/i'],
        ['key' => 'rimworld', 'pattern' => '/rimworld/i'],
        ['key' => 'dst', 'pattern' => "/don'?t starve|dontstarve|\\bdst\\b/i"],
        ['key' => 'starbound', 'pattern' => '/starbound/i'],
        ['key' => 'astroneer', 'pattern' => '/astroneer/i'],
        ['key' => 'nomanssky', 'pattern' => "/no man'?s sky|nomanssky|\\bnms\\b/i"],
        ['key' => 'enshrouded', 'pattern' => '/enshrouded/i'],
        ['key' => 'grounded', 'pattern' => '/grounded/i'],
        ['key' => 'icarus', 'pattern' => '/icarus/i'],
        ['key' => 'eco', 'pattern' => '/\\beco\\b|ecoserver/i'],
        ['key' => 'stationeers', 'pattern' => '/stationeers/i'],
        ['key' => 'corekeeper', 'pattern' => '/core keeper|corekeeper/i'],
        ['key' => 'vintagestory', 'pattern' => '/vintage story|vintagestory/i'],
        ['key' => 'fivem', 'pattern' => '/\\bfivem\\b|five m|txadmin/i'],
        ['key' => 'redm', 'pattern' => '/\\bredm\\b|red dead/i'],
        ['key' => 'bedrock', 'pattern' => '/bedrock|pocketmine|nukkit|geyser/i'],
        [
            'key' => 'minecraft',
            'pattern' => '/paper|spigot|bukkit|purpur|fabric|forge|quilt|neoforge|bungee|velocity|minecraft|vanilla|yolks:java|games:minecraft|pufferfish|itzg/i',
            'exclude' => '/forgejo|gitea|vanilla wow/i',
        ],
    ];

    /** @var array<string, array{label: string, glyph: string}> */
    private const IDENTITIES = [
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
        'tf2' => ['label' => 'Team Fortress 2', 'glyph' => 'gamepad'],
        'l4d2' => ['label' => 'Left 4 Dead 2', 'glyph' => 'flame'],
        'unturned' => ['label' => 'Unturned', 'glyph' => 'boxes'],
        'arma3' => ['label' => 'Arma 3', 'glyph' => 'boxes'],
        'spaceengineers' => ['label' => 'Space Engineers', 'glyph' => 'boxes'],
        'barotrauma' => ['label' => 'Barotrauma', 'glyph' => 'boxes'],
        'factorio' => ['label' => 'Factorio', 'glyph' => 'boxes'],
        'rimworld' => ['label' => 'RimWorld', 'glyph' => 'sparkles'],
        'dst' => ['label' => 'Don’t Starve Together', 'glyph' => 'leaf'],
        'starbound' => ['label' => 'Starbound', 'glyph' => 'sparkles'],
        'astroneer' => ['label' => 'Astroneer', 'glyph' => 'sparkles'],
        'nomanssky' => ['label' => 'No Man’s Sky', 'glyph' => 'sparkles'],
        'enshrouded' => ['label' => 'Enshrouded', 'glyph' => 'leaf'],
        'grounded' => ['label' => 'Grounded', 'glyph' => 'leaf'],
        'icarus' => ['label' => 'Icarus', 'glyph' => 'leaf'],
        'eco' => ['label' => 'Eco', 'glyph' => 'leaf'],
        'stationeers' => ['label' => 'Stationeers', 'glyph' => 'boxes'],
        'corekeeper' => ['label' => 'Core Keeper', 'glyph' => 'boxes'],
        'vintagestory' => ['label' => 'Vintage Story', 'glyph' => 'boxes'],
        'fivem' => ['label' => 'FiveM', 'glyph' => 'gamepad'],
        'redm' => ['label' => 'RedM', 'glyph' => 'flame'],
        'bedrock' => ['label' => 'Minecraft Bedrock', 'glyph' => 'gamepad'],
        'minecraft' => ['label' => 'Minecraft', 'glyph' => 'gamepad'],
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
        'tf2' => 440,
        'l4d2' => 550,
        'unturned' => 304930,
        'arma3' => 107410,
        'spaceengineers' => 244850,
        'barotrauma' => 602960,
        'factorio' => 427520,
        'rimworld' => 294100,
        'dst' => 322330,
        'starbound' => 211820,
        'astroneer' => 361420,
        'nomanssky' => 275850,
        'enshrouded' => 1203620,
        'grounded' => 962130,
        'icarus' => 1149460,
        'eco' => 382310,
        'stationeers' => 544550,
        'corekeeper' => 1621690,
    ];

    /** Whether a key exists in the catalogue; used to validate admin overrides. */
    public static function hasKey(string $key): bool
    {
        return isset(self::IDENTITIES[$key]);
    }

    /**
     * An explicit admin override replaces detection entirely, so the label,
     * glyph, palette and Steam id all follow the chosen game.
     *
     * @return array{label: string, glyph: string, gameKey: string|null}
     */
    public static function resolve(Server $server, ?GameOverride $override = null): array
    {
        $eggName = $server->egg?->name ?? '';
        $image = (string) ($server->image ?? '');
        $tags = implode(' ', $server->tagSlugs());
        $invocation = (string) ($server->startup ?? '');
        // The card detector also weighs the server name. Keeping it here means a
        // panel that only exposes a name (no egg on the list endpoint) still
        // resolves the same identity in the bridge as it does on the card.
        $name = (string) ($server->name ?? '');
        // Egg names are typed by humans: "Garry’s Mod" carries U+2019 while the
        // patterns below spell an ASCII apostrophe.
        $fields = [
            'egg' => str_replace('’', "'", $eggName),
            'startup' => str_replace('’', "'", $invocation),
            'image' => str_replace('’', "'", $image),
            'tags' => str_replace('’', "'", $tags),
            'name' => str_replace('’', "'", $name),
        ];

        $gameKey = $override?->gameKey ?? self::detect($fields);

        $identity = $gameKey !== null ? (self::IDENTITIES[$gameKey] ?? null) : null;

        return [
            'label' => $identity['label'] ?? 'Server',
            'glyph' => $identity['glyph'] ?? 'server',
            'gameKey' => $gameKey,
        ];
    }

    /**
     * Highest score wins; a tie keeps the earlier entry. Only the egg name and
     * the startup invocation may identify a game, so an image or a tag never
     * does on its own.
     *
     * @param array{egg: string, image: string, tags: string, startup: string, name: string} $fields
     */
    private static function detect(array $fields): ?string
    {
        $haystack = trim(implode(' ', array_filter($fields, static fn (string $value): bool => $value !== '')));
        if ($haystack === '') {
            return null;
        }

        $bestKey = null;
        $bestScore = 0;
        foreach (self::PATTERNS as $entry) {
            if (isset($entry['exclude']) && preg_match($entry['exclude'], $haystack) === 1) {
                continue;
            }

            $score = 0;
            $strong = false;
            foreach (self::FIELD_WEIGHTS as $field => $weight) {
                if ($fields[$field] === '' || preg_match($entry['pattern'], $fields[$field]) !== 1) {
                    continue;
                }
                $score += $weight;
                if ($field === 'egg' || $field === 'startup') {
                    $strong = true;
                }
            }

            if (!$strong) {
                continue;
            }
            if ($score > $bestScore) {
                $bestScore = $score;
                $bestKey = $entry['key'];
            }
        }

        return $bestKey;
    }

    /**
     * Steam publishes wide key art, never a square icon, so this is a card
     * background tier only. Titles without a store page return an empty list and
     * fall through to the seeded cover.
     *
     * @return list<string>
     */
    public static function steamHeaderUrls(?string $gameKey): array
    {
        $appId = $gameKey !== null ? (self::STEAM_APP_IDS[$gameKey] ?? null) : null;

        return $appId === null ? [] : self::steamHeaderUrlsForAppId($appId);
    }

    /**
     * Key art for an app id resolved outside the catalogue (see SteamStore).
     *
     * @return list<string>
     */
    public static function steamHeaderUrlsForAppId(int $appId): array
    {
        if ($appId <= 0) {
            return [];
        }

        return [
            "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{$appId}/header.jpg",
            "https://cdn.cloudflare.steamstatic.com/steam/apps/{$appId}/header.jpg",
        ];
    }
}
