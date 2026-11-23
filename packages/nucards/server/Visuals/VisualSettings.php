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

    public function modpack(string $uuid): ?string
    {
        $value = $this->map('modpack')[$uuid] ?? null;
        return is_string($value) ? $value : null;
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
