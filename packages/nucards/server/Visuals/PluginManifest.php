<?php

declare(strict_types=1);

namespace NuCards\Visuals;

/**
 * The manifest is untrusted server-owner data. It is never a source of paths,
 * URLs or plugin identity without a SHA-512 match through Modrinth.
 */
final class PluginManifest
{
    public const MAX_BYTES = 262_144;
    public const MAX_PLUGINS = 100;

    /**
     * @return list<array{file: string, sha512: string, projectId: string|null, name: string}>|null
     */
    public static function parse(string $json): ?array
    {
        if (strlen($json) > self::MAX_BYTES) {
            return null;
        }

        try {
            $data = json_decode($json, true, 32, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            return null;
        }

        if (! is_array($data) || array_is_list($data) || ($data['schemaVersion'] ?? null) !== 1) {
            return null;
        }

        $rawPlugins = $data['plugins'] ?? null;
        if (! is_array($rawPlugins) || array_is_list($rawPlugins) === false || count($rawPlugins) > self::MAX_PLUGINS) {
            return null;
        }

        $plugins = [];
        $files = [];
        $hashes = [];

        foreach ($rawPlugins as $raw) {
            if (! is_array($raw) || array_is_list($raw)) {
                return null;
            }

            $source = $raw['source'] ?? 'modrinth';
            if (! is_string($source) || $source !== 'modrinth') {
                // Phase 1 only resolves Modrinth icons. Other sources are
                // ignored, not treated as a verified identity.
                continue;
            }

            $file = $raw['file'] ?? null;
            if (! is_string($file) || ! self::validFile($file)) {
                return null;
            }

            $sha = $raw['sha512'] ?? null;
            if ($sha === null || $sha === '') {
                // A project-ID-only entry cannot become an automatic icon.
                continue;
            }

            if (! is_string($sha) || preg_match('/^[a-f0-9]{128}$/i', $sha) !== 1) {
                return null;
            }

            $sha = mb_strtolower($sha);
            $fileKey = mb_strtolower($file);
            if (isset($files[$fileKey]) || isset($hashes[$sha])) {
                return null;
            }

            $projectId = $raw['projectId'] ?? null;
            if ($projectId !== null && (! is_string($projectId) || preg_match('/^[A-Za-z0-9]{8}$/', $projectId) !== 1)) {
                return null;
            }

            $name = $raw['name'] ?? pathinfo($file, PATHINFO_FILENAME);
            if (! is_string($name) || trim($name) === '' || mb_strlen($name) > 120) {
                return null;
            }

            $files[$fileKey] = true;
            $hashes[$sha] = true;
            $plugins[] = [
                'file' => $file,
                'sha512' => $sha,
                'projectId' => $projectId,
                'name' => trim($name),
            ];
        }

        return $plugins;
    }

    private static function validFile(string $file): bool
    {
        if ($file === '' || mb_strlen($file) > 255) {
            return false;
        }

        if (str_contains($file, '/') || str_contains($file, '\\') || str_contains($file, "\0")) {
            return false;
        }

        if ($file === '.' || $file === '..' || str_contains($file, '..')) {
            return false;
        }

        return preg_match('/^[^\/\\\\]+\.jar$/i', $file) === 1;
    }
}
