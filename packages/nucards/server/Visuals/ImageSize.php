<?php

declare(strict_types=1);

namespace NuCards\Visuals;

/**
 * Reads an image's pixel size from its header, so a warm run can tell a
 * low-resolution title card from a real screenshot without downloading the
 * image. Only the first bytes matter: PNG stores the size in IHDR, JPEG in a
 * SOF segment and WebP in its first chunk.
 *
 * Anything unrecognised returns null; the caller then keeps the API's order
 * rather than guessing.
 */
final class ImageSize
{
    /**
     * @return array{width: int, height: int}|null
     */
    public static function fromBytes(string $bytes): ?array
    {
        return self::png($bytes) ?? self::jpeg($bytes) ?? self::webp($bytes);
    }

    /**
     * @return array{width: int, height: int}|null
     */
    private static function png(string $bytes): ?array
    {
        if (strlen($bytes) < 24 || substr($bytes, 0, 8) !== "\x89PNG\r\n\x1a\n") {
            return null;
        }

        // IHDR is always the first chunk: width then height, big-endian.
        return self::pair(
            unpack('N', substr($bytes, 16, 4))[1] ?? 0,
            unpack('N', substr($bytes, 20, 4))[1] ?? 0
        );
    }

    /**
     * @return array{width: int, height: int}|null
     */
    private static function jpeg(string $bytes): ?array
    {
        $length = strlen($bytes);
        if ($length < 4 || substr($bytes, 0, 2) !== "\xFF\xD8") {
            return null;
        }

        $offset = 2;
        while ($offset + 4 < $length) {
            if ($bytes[$offset] !== "\xFF") {
                $offset++;
                continue;
            }

            $marker = ord($bytes[$offset + 1]);

            // Standalone markers (TEM, RSTn, SOI, EOI) carry no length.
            if ($marker === 0x01 || ($marker >= 0xD0 && $marker <= 0xD9)) {
                $offset += 2;
                continue;
            }

            $segment = unpack('n', substr($bytes, $offset + 2, 2))[1] ?? 0;
            if ($segment < 2) {
                return null;
            }

            $isFrame = $marker >= 0xC0 && $marker <= 0xCF
                && ! in_array($marker, [0xC4, 0xC8, 0xCC], true);

            if ($isFrame) {
                if ($offset + 9 > $length) {
                    return null;
                }

                return self::pair(
                    unpack('n', substr($bytes, $offset + 7, 2))[1] ?? 0,
                    unpack('n', substr($bytes, $offset + 5, 2))[1] ?? 0
                );
            }

            $offset += 2 + $segment;
        }

        return null;
    }

    /**
     * @return array{width: int, height: int}|null
     */
    private static function webp(string $bytes): ?array
    {
        if (
            strlen($bytes) < 30
            || substr($bytes, 0, 4) !== 'RIFF'
            || substr($bytes, 8, 4) !== 'WEBP'
        ) {
            return null;
        }

        $format = substr($bytes, 12, 4);

        if ($format === 'VP8X') {
            return self::pair(
                self::little24($bytes, 24) + 1,
                self::little24($bytes, 27) + 1
            );
        }

        if ($format === 'VP8 ') {
            $parts = unpack('v2', substr($bytes, 26, 4));

            return self::pair(($parts[1] ?? 0) & 0x3FFF, ($parts[2] ?? 0) & 0x3FFF);
        }

        if ($format === 'VP8L') {
            $value = unpack('V', substr($bytes, 21, 4))[1] ?? 0;

            return self::pair(($value & 0x3FFF) + 1, (($value >> 14) & 0x3FFF) + 1);
        }

        return null;
    }

    private static function little24(string $bytes, int $offset): int
    {
        $parts = unpack('C3', substr($bytes, $offset, 3));

        return ($parts[1] ?? 0) | (($parts[2] ?? 0) << 8) | (($parts[3] ?? 0) << 16);
    }

    /**
     * @return array{width: int, height: int}|null
     */
    private static function pair(int $width, int $height): ?array
    {
        return $width > 0 && $height > 0 ? ['width' => $width, 'height' => $height] : null;
    }
}
