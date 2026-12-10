<?php

declare(strict_types=1);

namespace NuCards\Visuals;

use Pterodactyl\Services\Extensions\ExtensionSettings;

/**
 * The extension's settings are JSON text for the map fields, exactly as the
 * admin textareas submit them. Parse once per request and keep the resolver
 * free of string decoding.
 */
final readonly class VisualSettings
{
    /** @param array<string, mixed> $values */
    public function __construct(private array $values) {}

    public static function load(): self
    {
        $settings = new ExtensionSettings('nucards');

        return new self($settings->all());
    }

    public function revision(): string
    {
        $values = $this->values;
        ksort($values);

        return hash('sha256', json_encode($values, JSON_THROW_ON_ERROR));
    }

    /** @return list<string> */
    public function artSources(): array
    {
        $raw = $this->values['artSource'] ?? [];
        $values = is_array($raw) ? $raw : (is_string($raw) ? [$raw] : []);
        $sources = array_values(array_unique(array_filter(
            $values,
            static fn (mixed $value): bool => is_string($value) && in_array($value, ['preset', 'steam', 'modrinth', 'curseforge'], true)
        )));

        return $sources === [] ? ['preset'] : $sources;
    }

    public function hasArtSource(string $source): bool
    {
        return in_array($source, $this->artSources(), true);
    }

    public function art(string $uuid): ?string
    {
        $value = $this->map('art')[$uuid] ?? null;
        return is_string($value) ? $value : null;
    }

    public function artByEgg(string $gameKey): ?string
    {
        $value = $this->map('artByEgg')[$gameKey] ?? null;
        return is_string($value) ? $value : null;
    }

    /**
     * A provider's default card background. It is the pack tier's last resort:
     * it renders only when the resolved pack has no usable screenshot, and
     * never ahead of a manual, per-game or owner banner URL.
     */
    public function providerArt(string $provider): ?string
    {
        $value = $this->map('providerArt')[$provider] ?? null;
        if (! is_string($value)) {
            return null;
        }

        $value = trim($value);

        return $value === '' ? null : $value;
    }

    public function modpack(string $uuid): ?string
    {
        $value = $this->map('modpack')[$uuid] ?? null;
        return is_string($value) ? $value : null;
    }

    /**
     * Raw `game` override for a server: a UUID entry wins over an egg-name rule,
     * and both keys are matched case-insensitively. Unparsed on purpose —
     * GameOverride::parse() owns what a value may mean.
     */
    public function gameOverride(string $uuid, ?string $eggName): ?string
    {
        $normalised = [];
        foreach ($this->map('game') as $key => $value) {
            if (is_string($key)) {
                $normalised[mb_strtolower(trim($key))] = $value;
            }
        }

        $candidates = [mb_strtolower(trim($uuid))];
        if ($eggName !== null) {
            $candidates[] = mb_strtolower(trim($eggName));
        }

        foreach ($candidates as $key) {
            if ($key !== '' && isset($normalised[$key]) && is_string($normalised[$key])) {
                return $normalised[$key];
            }
        }

        return null;
    }

    public function curseforge(string $uuid): ?string
    {
        $value = $this->map('curseforge')[$uuid] ?? null;
        return is_string($value) ? $value : null;
    }
    /** @return array<string, mixed> */
    private function map(string $key): array
    {
        $value = $this->values[$key] ?? [];
        if (is_string($value)) {
            $value = json_decode($value, true);
        }

        return is_array($value) && ! array_is_list($value) ? $value : [];
    }
}
