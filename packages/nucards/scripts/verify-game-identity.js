import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Executes the PHP game resolver against the shared startup corpus.
 *
 * This workspace has no Pterodactyl install, so the PHP side is exercised by
 * `run-game-identity-fixtures.php`, which stubs the server model and runs
 * GameIdentity::resolve over the same rows as the TypeScript suite. Without a
 * `php` binary the check reports a skip instead of a silent pass; CI installs
 * PHP 8.3 and runs the PHP file directly, so a skip there would be a failure.
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const runner = path.resolve(here, 'run-game-identity-fixtures.php');
const corpus = path.resolve(here, '../fixtures/startup-corpus.json');

const result = spawnSync('php', [runner, corpus], { stdio: 'inherit' });

if (result.error && result.error.code === 'ENOENT') {
  console.warn('⚠ Skipped the GameIdentity fixtures: no `php` binary on this machine.');
  console.warn('  CI runs them with PHP 8.3; install PHP locally to execute them here.');
  process.exit(0);
}

if (result.error) {
  console.error(`Could not run the GameIdentity fixtures: ${result.error.message}`);
  process.exit(1);
}

process.exit(result.status ?? 1);
