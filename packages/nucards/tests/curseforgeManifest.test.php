<?php

declare(strict_types=1);

require __DIR__.'/../server/Visuals/CurseForgeManifest.php';

use NuCards\Visuals\CurseForgeManifest;

function check(bool $condition, string $message): void
{
    if (! $condition) {
        fwrite(STDERR, "FAIL: {$message}\n");
        exit(1);
    }
}

$manifest = json_encode([
    'minecraft' => [
        'version' => '1.20.1',
        'modLoaders' => [
            ['id' => 'forge-47.3.0', 'primary' => true],
        ],
    ],
    'manifestType' => 'minecraftModpack',
    'manifestVersion' => 1,
    'projectID' => 715572,
    'name' => 'All the Mods 9 - ATM9',
    'version' => '1.0.0',
    'files' => [
        ['projectID' => 238222, 'fileID' => 1, 'required' => true],
        ['projectID' => 238222, 'fileID' => 2, 'required' => true],
    ],
], JSON_THROW_ON_ERROR);

$parsed = CurseForgeManifest::parse($manifest);
check($parsed !== null, 'valid manifest parsed');
check($parsed['projectId'] === '715572', 'root project id retained');
check($parsed['name'] === 'All the Mods 9 - ATM9', 'name retained');
check(array_keys($parsed) === ['projectId', 'name'], 'only identity fields retained');

$standard = json_encode([
    'minecraft' => ['version' => '1.20.1', 'modLoaders' => []],
    'manifestType' => 'minecraftModpack',
    'manifestVersion' => 1,
    'name' => 'Fabulously Optimized',
    'files' => [
        ['projectID' => 844662, 'fileID' => 1, 'required' => true],
    ],
], JSON_THROW_ON_ERROR);

$standardParsed = CurseForgeManifest::parse($standard);
check($standardParsed !== null, 'standard manifest parsed');
check($standardParsed['projectId'] === null, 'child id is never promoted to pack id');
check($standardParsed['name'] === 'Fabulously Optimized', 'standard manifest keeps its name');

// Child file entries are diagnostics, not trusted pack identity. A malformed
// entry must not discard an otherwise valid manifest.
$malformedFiles = json_encode([
    'manifestType' => 'minecraftModpack',
    'manifestVersion' => 1,
    'projectID' => 715572,
    'name' => 'All the Mods 9 - ATM9',
    'files' => [['projectID' => 'not-a-project']],
], JSON_THROW_ON_ERROR);

check(CurseForgeManifest::parse($malformedFiles)['projectId'] === '715572', 'unused file entries ignored');

$wrongType = json_encode([
    'manifestType' => 'somethingElse',
    'manifestVersion' => 1,
    'name' => 'Not a CurseForge manifest',
    'files' => [],
], JSON_THROW_ON_ERROR);

check(CurseForgeManifest::parse($wrongType) === null, 'wrong manifest type rejected');

$instance = json_encode([
    'installedModpack' => [
        'projectID' => 715572,
        'name' => 'All the Mods 9 - ATM9',
    ],
], JSON_THROW_ON_ERROR);

$instanceParsed = CurseForgeManifest::parseInstance($instance);
check($instanceParsed !== null, 'instance metadata parsed');
check($instanceParsed['projectId'] === '715572', 'instance project id retained');

echo "CurseForgeManifest tests passed.\n";
