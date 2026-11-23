<?php

declare(strict_types=1);

require __DIR__.'/../server/Visuals/CachedProjectClient.php';
require __DIR__.'/../server/Visuals/VisualUrl.php';
require __DIR__.'/../server/Visuals/CurseForgeClient.php';

use NuCards\Visuals\CurseForgeClient;

function check(bool $condition, string $message): void
{
    if (! $condition) {
        fwrite(STDERR, "FAIL: {$message}\n");
        exit(1);
    }
}

$reflection = new ReflectionClass(CurseForgeClient::class);
$client = $reflection->newInstanceWithoutConstructor();
$match = $reflection->getMethod('matchByName');
$match->setAccessible(true);

$rows = [
    ['id' => 715572, 'name' => 'All the Mods 9 - ATM9', 'slug' => 'all-the-mods-9'],
    ['id' => 999, 'name' => 'All the Mods 9 - Extra', 'slug' => 'all-the-mods-9-extra'],
];

$exact = $match->invoke($client, 'All the Mods 9 - ATM9', $rows);
check(is_array($exact) && $exact['id'] === 715572, 'exact title wins');

$slug = $match->invoke($client, 'All the Mods 9', $rows);
check(is_array($slug) && $slug['id'] === 715572, 'exact slug wins');

$near = $match->invoke($client, 'All the Mods 9 - Missing', [
    ['id' => 1, 'name' => 'All the Mods 9 - Missing Extra', 'slug' => 'all-the-mods-9-missing-extra'],
]);
check($near === null, 'token-only near match rejected');

$duplicate = $match->invoke($client, 'All the Mods 9', [
    ['id' => 1, 'name' => 'All the Mods 9', 'slug' => 'atm9-one'],
    ['id' => 2, 'name' => 'All the Mods 9', 'slug' => 'atm9-two'],
]);
check($duplicate === null, 'ambiguous exact title rejected');

echo "CurseForgeClient matching tests passed.\n";
