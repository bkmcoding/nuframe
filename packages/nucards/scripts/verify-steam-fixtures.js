import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Executes the PHP Steam matcher against its committed fixtures.
 *
 * The workspace itself has no PHP runtime, so this reports an explicit skip
 * instead of a silent pass. On a panel or dev host with PHP 8.3 the same
 * command is a real test.
 */

const runner = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'run-steam-fixtures.php'
);

const result = spawnSync('php', [runner], { stdio: 'inherit' });

if (result.error && result.error.code === 'ENOENT') {
  console.warn('⚠ Skipped the Steam matcher fixtures: no `php` binary on this machine.');
  console.warn('  Run this command again on a host with PHP 8.3 to execute them.');
  process.exit(0);
}

if (result.error) {
  console.error(`Could not run the Steam matcher fixtures: ${result.error.message}`);
  process.exit(1);
}

process.exit(result.status ?? 1);
