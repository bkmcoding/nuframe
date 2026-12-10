<?php

declare(strict_types=1);

require __DIR__.'/../server/Visuals/CachedProjectClient.php';
require __DIR__.'/../server/Visuals/VisualUrl.php';
require __DIR__.'/../server/Visuals/ImageSize.php';
require __DIR__.'/../server/Visuals/CurseForgeClient.php';

use NuCards\Visuals\CurseForgeClient;

function check(bool $condition, string $message): void
{
    if (! $condition) {
        fwrite(STDERR, "FAIL: {$message}\n");
        exit(1);
    }
}

$fixture = __DIR__.'/../server/Visuals/fixtures/curseforge-gallery.json';
$cases = json_decode((string) file_get_contents($fixture), true, 512, JSON_THROW_ON_ERROR);
check(is_array($cases) && $cases !== [], 'the gallery fixture loads');

$reflection = new ReflectionClass(CurseForgeClient::class);
$client = $reflection->newInstanceWithoutConstructor();
$candidates = $reflection->getMethod('galleryCandidates');
$candidates->setAccessible(true);

foreach ($cases as $case) {
    $name = (string) ($case['name'] ?? 'unnamed case');
    $list = $candidates->invoke($client, $case['screenshots'] ?? []);
    check(is_array($list), "{$name}: candidates are a list");

    $chosen = CurseForgeClient::pickGallery($list);
    check(
        $chosen === $case['expected'],
        "{$name}: expected {$case['expected']}, got ".var_export($chosen, true)
    );
}

// The fixture always carries dimensions, so the probe path is not exercised
// here: this asserts the rule that a single candidate still wins.
$only = $candidates->invoke($client, [
    ['url' => 'https://media.forgecdn.net/attachments/9/1/only.png'],
]);
check(
    CurseForgeClient::pickGallery($only) === 'https://media.forgecdn.net/attachments/9/1/only.png',
    'a single unmeasured screenshot is used as-is'
);

echo "CurseForge gallery fixture tests passed.\n";
