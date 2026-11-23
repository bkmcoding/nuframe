<?php

declare(strict_types=1);

namespace NuCards\Visuals;

/**
 * Only HTTPS resources cross the bridge. Data URIs, protocol-relative URLs and
 * URLs with credentials are never returned to a client.
 */
final class VisualUrl
{
    private const MODRINTH_HOSTS = ['cdn.modrinth.com', 'cdn-raw.modrinth.com'];
    private const CURSEFORGE_HOSTS = ['media.forgecdn.net', 'edge.forgecdn.net'];

    public static function https(mixed $value): ?string
    {
        if (! is_string($value)) {
            return null;
        }

        $value = trim($value);
        if ($value === '' || mb_strlen($value) > 2048) {
            return null;
        }

        $parts = parse_url($value);
        if (! is_array($parts) || ($parts['scheme'] ?? null) !== 'https') {
            return null;
        }

        if (isset($parts['user']) || isset($parts['pass'])) {
            return null;
        }

        $host = mb_strtolower((string) ($parts['host'] ?? ''));
        if ($host === '') {
            return null;
        }

        return $value;
    }

    public static function modrinthAsset(mixed $value): ?string
    {
        $url = self::https($value);
        if ($url === null) {
            return null;
        }

        $host = mb_strtolower((string) parse_url($url, PHP_URL_HOST));
        return in_array($host, self::MODRINTH_HOSTS, true) ? $url : null;
    }

    public static function curseforgeAsset(mixed $value): ?string
    {
        $url = self::https($value);
        if ($url === null) {
            return null;
        }

        $host = mb_strtolower((string) parse_url($url, PHP_URL_HOST));
        return in_array($host, self::CURSEFORGE_HOSTS, true) ? $url : null;
    }
}
