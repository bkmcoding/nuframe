<?php

declare(strict_types=1);

/**
 * Executes GameIdentity::resolve over the corpus the TypeScript suite uses.
 *
 * `tests/gameCatalog.parity.test.ts` only compares pattern text, so it cannot
 * notice the two engines disagreeing — PCRE and JavaScript differ on `\b`,
 * unicode and `.`. This runs the PHP resolver over the same rows and fails when
 * a key differs from the corpus expectation that the TypeScript matcher is
 * asserted against, which is how the two are held to the same behaviour.
 *
 * The workspace has no Pterodactyl install, so `Pterodactyl\Models\Server` is
 * stubbed with the surface resolve() touches: egg, image, startup, name and
 * tagSlugs(). Nothing else from the framework is loaded.
 *
 * Run:
 *   php scripts/run-game-identity-fixtures.php [fixtures/startup-corpus.json]
 */

namespace Pterodactyl\Models {
    final class Server
    {
        public ?object $egg = null;
        public string $image = '';
        public string $startup = '';
        public string $name = '';

        /** @var list<string> */
        public array $tags = [];

        /** @return list<string> */
        public function tagSlugs(): array
        {
            return $this->tags;
        }
    }
}

namespace {
    require __DIR__.'/../server/Visuals/GameIdentity.php';

    // A relative path keeps the script usable from the repository root and from
    // the package directory in CI.
    $corpusPath = $argv[1] ?? __DIR__.'/../fixtures/startup-corpus.json';
    $raw = @file_get_contents($corpusPath);
    if ($raw === false) {
        fwrite(STDERR, "Cannot read the corpus at {$corpusPath}\n");
        exit(1);
    }

    try {
        $rows = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
    } catch (JsonException $error) {
        fwrite(STDERR, "The corpus at {$corpusPath} is not valid JSON: {$error->getMessage()}\n");
        exit(1);
    }

    if (!is_array($rows) || $rows === []) {
        fwrite(STDERR, "The corpus at {$corpusPath} must be a non-empty JSON array.\n");
        exit(1);
    }

    $failures = 0;
    foreach ($rows as $index => $row) {
        $server = new \Pterodactyl\Models\Server();
        $server->egg = (object) ['name' => (string) ($row['egg'] ?? '')];
        $server->image = (string) ($row['image'] ?? '');
        $server->startup = (string) ($row['startup'] ?? '');
        // The corpus rows carry no server name, so both engines see the same
        // fields as the TypeScript test.
        $server->name = '';

        $expected = $row['key'] ?? null;
        $actual = \NuCards\Visuals\GameIdentity::resolve($server)['gameKey'];

        if ($actual !== $expected) {
            $failures++;
            printf(
                "✗ %s: expected %s, got %s\n",
                (string) ($row['label'] ?? "#{$index}"),
                var_export($expected, true),
                var_export($actual, true)
            );
        }
    }

    $total = count($rows);
    if ($failures > 0) {
        fwrite(STDERR, "\n{$failures}/{$total} corpus rows disagreed with the TypeScript matcher.\n");
        exit(1);
    }

    echo "All {$total} corpus rows resolve the same in PHP and TypeScript.\n";
}
