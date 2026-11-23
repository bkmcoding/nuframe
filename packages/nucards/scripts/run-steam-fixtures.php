<?php

declare(strict_types=1);

/**
 * Runs the Steam matcher fixtures without booting Laravel.
 *
 * `SteamStore::searchTerm()` and `SteamStore::matchAppId()` are pure (no facade
 * access), so this harness only needs the class file. Execute through
 * `npm run verify:steam-fixtures`, which reports an explicit skip when PHP is
 * absent on the machine.
 */

require __DIR__.'/../server/Visuals/SteamStore.php';

$store = 'NuCards\\Visuals\\SteamStore';

$path = __DIR__.'/../server/Visuals/fixtures/steam-search.json';
$raw = file_get_contents($path);
if ($raw === false) {
    fwrite(STDERR, "Could not read {$path}\n");
    exit(1);
}

/** @var array<string, mixed> $fixtures */
$fixtures = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
$failures = 0;
$checks = 0;

function format_value(mixed $value): string
{
    return json_encode($value, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) ?: 'null';
}

foreach ($fixtures['terms'] ?? [] as $case) {
    $checks++;
    $actual = $store::searchTerm((string) ($case['input'] ?? ''));
    $expected = $case['expect'] ?? null;
    if ($actual !== $expected) {
        $failures++;
        fwrite(STDERR, sprintf(
            "FAIL term %s: expected %s, got %s\n",
            format_value($case['input'] ?? null),
            format_value($expected),
            format_value($actual)
        ));
    }
}

foreach ($fixtures['cases'] ?? [] as $case) {
    $checks++;
    $items = is_array($case['items'] ?? null) ? $case['items'] : [];
    $actual = $store::matchAppId($items, (string) ($case['term'] ?? ''));
    $expected = $case['expect'] ?? null;
    if ($actual !== $expected) {
        $failures++;
        fwrite(STDERR, sprintf(
            "FAIL %s: expected %s, got %s\n",
            format_value($case['name'] ?? 'unnamed case'),
            format_value($expected),
            format_value($actual)
        ));
    }
}

if ($failures > 0) {
    fwrite(STDERR, sprintf("Steam matcher fixtures failed: %d of %d checks.\n", $failures, $checks));
    exit(1);
}

echo sprintf("Steam matcher fixtures passed (%d checks).\n", $checks);
exit(0);
