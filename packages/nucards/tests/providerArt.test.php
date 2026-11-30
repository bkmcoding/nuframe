<?php

declare(strict_types=1);

require __DIR__.'/../server/Visuals/VisualSettings.php';

use NuCards\Visuals\VisualSettings;

function check(bool $condition, string $message): void
{
    if (! $condition) {
        fwrite(STDERR, "FAIL: {$message}\n");
        exit(1);
    }
}

$settings = new VisualSettings([
    'providerArt' => '{"curseforge":"https://cdn.example.com/curseforge.jpg","modrinth":"  "}',
]);

check(
    $settings->providerArt('curseforge') === 'https://cdn.example.com/curseforge.jpg',
    'a provider entry is read from the JSON text the settings textarea stores'
);
check($settings->providerArt('modrinth') === null, 'a blank entry is not a background');
check($settings->providerArt('steam') === null, 'a provider with no entry is null');
check((new VisualSettings([]))->providerArt('curseforge') === null, 'an unset map is quiet');

$decoded = new VisualSettings([
    'providerArt' => ['modrinth' => ' https://cdn.example.com/modrinth.jpg '],
]);
check(
    $decoded->providerArt('modrinth') === 'https://cdn.example.com/modrinth.jpg',
    'a decoded map is accepted and trimmed'
);

$scalar = new VisualSettings(['providerArt' => 'nonsense']);
check($scalar->providerArt('curseforge') === null, 'an unparseable map is ignored');

echo "VisualSettings provider fallback tests passed.\n";
