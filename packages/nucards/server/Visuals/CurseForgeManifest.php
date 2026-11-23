<?php

declare(strict_types=1);

namespace NuCards\Visuals;

/**
 * Parser for the untrusted CurseForge files a server pack can expose.
 *
 * A standard `manifest.json` lists child mod project IDs. Some CurseForge
 * exports also include the parent pack's `projectID`; the CurseForge app's
 * `minecraftinstance.json` exposes it as `installedModpack.projectID`. Only
 * that explicit parent id is safe to use as a pack identity. The child
 * `files[].projectID` values are retained for diagnostics, never promoted to
 * the pack id.
 */
final class CurseForgeManifest
{
    public const MAX_BYTES = 1_048_576;
    public const MAX_FILES = 2_000;

    /**
     * @return array{
     *   projectId: string|null,
     *   name: string|null,
     *   version: string|null,
     *   minecraft: string|null,
     *   loader: string|null,
     *   modProjectIds: list<string>,
     *   revision: string
     * }|null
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

        if (! is_array($data) || array_is_list($data)) {
            return null;
        }

        if (($data['manifestType'] ?? null) !== 'minecraftModpack') {
            return null;
        }

        $manifestVersion = $data['manifestVersion'] ?? null;
        if (
            ! (is_int($manifestVersion) && $manifestVersion === 1)
            && ! (is_string($manifestVersion) && $manifestVersion === '1')
        ) {
            return null;
        }

        $files = $data['files'] ?? [];
        if (! is_array($files) || ! array_is_list($files) || count($files) > self::MAX_FILES) {
            return null;
        }

        $modProjectIds = [];
        foreach ($files as $file) {
            if (! is_array($file) || array_is_list($file)) {
                return null;
            }

            $projectId = self::id($file['projectID'] ?? null);
            if ($projectId === null) {
                return null;
            }

            if (! in_array($projectId, $modProjectIds, true)) {
                $modProjectIds[] = $projectId;
            }
        }

        $projectId = self::id(
            $data['projectID'] ?? $data['projectId'] ?? $data['project_id'] ?? null
        );

        // A pack cannot be one of its own dependencies. If a third-party
        // manifest puts a child mod id in the root field, do not treat it as
        // the pack identity.
        if ($projectId !== null && in_array($projectId, $modProjectIds, true)) {
            $projectId = null;
        }

        $name = self::text($data['name'] ?? null, 200);
        if ($projectId === null && $name === null) {
            return null;
        }

        $minecraft = null;
        $loader = null;
        $minecraftNode = $data['minecraft'] ?? null;
        if (is_array($minecraftNode) && ! array_is_list($minecraftNode)) {
            $minecraft = self::text($minecraftNode['version'] ?? null, 40);

            $loaders = $minecraftNode['modLoaders'] ?? null;
            if (is_array($loaders) && array_is_list($loaders)) {
                foreach ($loaders as $entry) {
                    if (! is_array($entry) || array_is_list($entry)) {
                        continue;
                    }

                    $id = self::text($entry['id'] ?? null, 80);
                    if ($id === null) {
                        continue;
                    }

                    $loader = $id;
                    if (($entry['primary'] ?? false) === true) {
                        break;
                    }
                }
            }
        }

        return [
            'projectId' => $projectId,
            'name' => $name,
            'version' => self::text($data['version'] ?? null, 80),
            'minecraft' => $minecraft,
            'loader' => $loader,
            'modProjectIds' => $modProjectIds,
            'revision' => hash('sha256', $json),
        ];
    }

    /**
     * CurseForge's own instance metadata names the installed pack explicitly.
     *
     * @return array{projectId: string|null, name: string|null, revision: string}|null
     */
    public static function parseInstance(string $json): ?array
    {
        if (strlen($json) > self::MAX_BYTES) {
            return null;
        }

        try {
            $data = json_decode($json, true, 32, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            return null;
        }

        if (! is_array($data) || array_is_list($data)) {
            return null;
        }

        $installed = $data['installedModpack'] ?? null;
        if (! is_array($installed) || array_is_list($installed)) {
            return null;
        }

        $projectId = self::id(
            $installed['projectID'] ?? $installed['projectId'] ?? $installed['addonID'] ?? null
        );
        $name = self::text($installed['name'] ?? null, 200);
        if ($projectId === null && $name === null) {
            return null;
        }

        return [
            'projectId' => $projectId,
            'name' => $name,
            'revision' => hash('sha256', $json),
        ];
    }

    private static function id(mixed $value): ?string
    {
        if (is_int($value)) {
            return $value > 0 && $value <= 9_999_999_999 ? (string) $value : null;
        }

        if (is_string($value) && preg_match('/^\d{1,10}$/', $value) === 1) {
            return $value;
        }

        return null;
    }

    private static function text(mixed $value, int $max): ?string
    {
        if (! is_string($value)) {
            return null;
        }

        $value = trim($value);
        if ($value === '' || mb_strlen($value) > $max) {
            return null;
        }

        return preg_match('/[\x00-\x1F\x7F]/', $value) === 1 ? null : $value;
    }
}
