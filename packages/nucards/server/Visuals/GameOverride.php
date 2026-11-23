<?php

declare(strict_types=1);

namespace NuCards\Visuals;

use Pterodactyl\Models\Server;

/**
 * An explicit administrator choice for one server or one egg.
 *
 * Stored as JSON text in the `game` map, keyed by server UUID or egg name, and
 * accepted as a catalogue game key (`factorio`), a bare Steam app id (`730`) or
 * `steam:730`. A server UUID entry wins over an egg-name rule; both are matched
 * case-insensitively by VisualSettings::gameOverride().
 *
 * Only catalogue keys and positive app ids are accepted, so a typo can never
 * silently change what a card claims to be. Callers treat null as "no
 * override" and fall back to automatic detection.
 */
final readonly class GameOverride
{
    private const MAX_APP_ID = 99_999_999;

    public function __construct(public ?string $gameKey, public ?int $steamAppId) {}

    public static function parse(mixed $value): ?self
    {
        if (! is_string($value)) {
            return null;
        }

        $raw = mb_strtolower(trim($value));
        if ($raw === '') {
            return null;
        }

        if (preg_match('/^steam:(\d{1,8})$/', $raw, $match) === 1) {
            return self::appId((int) $match[1]);
        }

        if (preg_match('/^\d{1,8}$/', $raw) === 1) {
            return self::appId((int) $raw);
        }

        return GameIdentity::hasKey($raw) ? new self($raw, null) : null;
    }

    public static function for(Server $server, VisualSettings $settings): ?self
    {
        return self::parse($settings->gameOverride($server->uuid, $server->egg?->name));
    }

    /** Canonical value for the settings map. */
    public function toStorageValue(): ?string
    {
        if ($this->gameKey !== null) {
            return $this->gameKey;
        }

        return $this->steamAppId !== null ? (string) $this->steamAppId : null;
    }

    private static function appId(int $appId): ?self
    {
        return $appId > 0 && $appId <= self::MAX_APP_ID ? new self(null, $appId) : null;
    }
}
