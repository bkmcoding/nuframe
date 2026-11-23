<?php

declare(strict_types=1);

namespace NuCards\Visuals;

/**
 * Parser for the untrusted CurseForge files a server pack can expose.
 *
 * A standard `manifest.json` lists child mod project IDs in `files`, but some
 * CurseForge exports also include the parent pack's `projectID`; the
 * CurseForge app's `minecraftinstance.json` exposes it as
 * `installedModpack.projectID`. Only that explicit parent id is safe to use as
 * a pack identity, so the child entries are intentionally ignored.
 */
final class CurseForgeManifest
{
    public const MAX_BYTES = 1_048_576;

    /**
     * @return array{projectId: string|null, name: string|null}|null
     */
    public static function parse(string $json): ?array
    {
        $data = self::decode($json);
        if ($data === null || ($data['manifestType'] ?? null) !== 'minecraftModpack') {
            return null;
        }

        $manifestVersion = $data['manifestVersion'] ?? null;
        if (
            ! (is_int($manifestVersion) && $manifestVersion === 1)
            && ! (is_string($manifestVersion) && $manifestVersion === '1')
        ) {
            return null;
        }

        $projectId = self::id(
            $data['projectID'] ?? $data['projectId'] ?? $data['project_id'] ?? null
        );
        $name = self::text($data['name'] ?? null, 200);
        if ($projectId === null && $name === null) {
            return null;
        }

        return [
            'projectId' => $projectId,
            'name' => $name,
        ];
    }

    /**
     * CurseForge's own instance metadata names the installed pack explicitly.
     *
     * @return array{projectId: string|null, name: string|null}|null
     */
    public static function parseInstance(string $json): ?array
    {
        $data = self::decode($json);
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
        ];
    }

    /** @return array<string, mixed>|null */
    private static function decode(string $json): ?array
    {
        if (strlen($json) > self::MAX_BYTES) {
            return null;
        }

        try {
            $data = json_decode($json, true, 32, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            return null;
        }

        return is_array($data) && ! array_is_list($data) ? $data : null;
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
