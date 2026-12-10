<?php

declare(strict_types=1);

require __DIR__.'/../server/Visuals/ImageSize.php';

use NuCards\Visuals\ImageSize;

function check(bool $condition, string $message): void
{
    if (! $condition) {
        fwrite(STDERR, "FAIL: {$message}\n");
        exit(1);
    }
}

$png = "\x89PNG\r\n\x1a\n"
    .pack('N', 13).'IHDR'
    .pack('N', 1920).pack('N', 1080)
    ."\x08\x02\x00\x00\x00"."\x00\x00\x00\x00";
check(
    ImageSize::fromBytes($png) === ['width' => 1920, 'height' => 1080],
    'a PNG IHDR chunk reports its size'
);

$jpeg = "\xFF\xD8"
    ."\xFF\xE0".pack('n', 16).str_repeat("\x00", 14)
    ."\xFF\xC0".pack('n', 17)."\x08".pack('n', 720).pack('n', 1280)."\x03".str_repeat("\x00", 9);
check(
    ImageSize::fromBytes($jpeg) === ['width' => 1280, 'height' => 720],
    'a JPEG SOF0 segment reports its size'
);

$webp = 'RIFF'.pack('V', 26).'WEBP'.'VP8X'.pack('V', 10)
    ."\x00\x00\x00\x00"
    ."\x7F\x07\x00" // 1920 - 1
    ."\x37\x04\x00"; // 1080 - 1
check(
    ImageSize::fromBytes($webp) === ['width' => 1920, 'height' => 1080],
    'a WebP VP8X chunk reports its canvas size'
);

// VP8 stores the size in its first frame: three frame-tag bytes, the
// 9D 01 2A start code, then 14-bit width and height.
$vp8 = 'RIFF'.pack('V', 30).'WEBP'.'VP8 '.pack('V', 10)
    ."\x00\x00\x00"."\x9D\x01\x2A".pack('v', 1280).pack('v', 720);
check(
    ImageSize::fromBytes($vp8) === ['width' => 1280, 'height' => 720],
    'a WebP VP8 frame header reports its size'
);

// VP8L packs both 14-bit sizes into the four bytes after its 0x2F signature.
$bits = 1279 | (719 << 14);
$vp8l = 'RIFF'.pack('V', 22).'WEBP'.'VP8L'.pack('V', 5)
    ."\x2F".pack('V', $bits)."\x00\x00\x00\x00\x00";
check(
    ImageSize::fromBytes($vp8l) === ['width' => 1280, 'height' => 720],
    'a WebP VP8L header reports its size'
);

check(ImageSize::fromBytes('') === null, 'empty bytes are a miss');
check(ImageSize::fromBytes('not an image at all') === null, 'unknown formats are a miss');
check(ImageSize::fromBytes(substr($png, 0, 12)) === null, 'a truncated header is a miss');
check(
    ImageSize::fromBytes("\x89PNG\r\n\x1a\n".pack('N', 13).'IHDR'.pack('N', 0).pack('N', 0)) === null,
    'a zero size is a miss'
);

echo "ImageSize header tests passed.\n";
