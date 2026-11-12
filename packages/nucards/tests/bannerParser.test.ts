import { describe, it, expect } from 'vitest';
import { parseServerBanner } from '../src/client/bannerParser';
import { resolveEggPreset } from '../src/client/eggPresets';

describe('bannerParser', () => {
  describe('parseServerBanner', () => {
    it('parses valid https banner url tag from description', () => {
      const desc = 'Welcome to our survival server! [banner: https://example.com/banner.jpg] Join our discord!';
      expect(parseServerBanner(desc)).toBe('https://example.com/banner.jpg');
    });

    it('parses standalone banner tag', () => {
      expect(parseServerBanner('[banner: https://cdn.community.net/banners/rust.png]')).toBe(
        'https://cdn.community.net/banners/rust.png'
      );
    });

    it('handles whitespace inside the banner tag', () => {
      expect(parseServerBanner('[banner:    https://example.com/art.webp   ]')).toBe(
        'https://example.com/art.webp'
      );
    });

    it('returns null when description is undefined or empty', () => {
      expect(parseServerBanner(undefined)).toBeNull();
      expect(parseServerBanner('')).toBeNull();
      expect(parseServerBanner('   ')).toBeNull();
    });

    it('returns null when no banner tag is present', () => {
      expect(parseServerBanner('Just a normal server description without tags.')).toBeNull();
    });

    it('rejects non-https URLs for security and CSP safety', () => {
      expect(parseServerBanner('[banner: http://insecure.example.com/banner.jpg]')).toBeNull();
      expect(parseServerBanner('[banner: javascript:alert(1)]')).toBeNull();
      expect(parseServerBanner('[banner: data:image/png;base64,abc]')).toBeNull();
    });

    it('rejects malformed or invalid URLs', () => {
      expect(parseServerBanner('[banner: not-a-valid-url]')).toBeNull();
    });
  });

  describe('resolveEggPreset', () => {
    it('resolves Minecraft preset for Paper, Fabric, and Forge', () => {
      expect(resolveEggPreset('Paper').id).toBe('minecraft');
      expect(resolveEggPreset('Fabric').id).toBe('minecraft');
      expect(resolveEggPreset('Forge').id).toBe('minecraft');
      expect(resolveEggPreset('Minecraft Java').id).toBe('minecraft');
      expect(resolveEggPreset(undefined, 'ghcr.io/pterodactyl/yolks:java_17').id).toBe('minecraft');
    });

    it('resolves Rust preset', () => {
      expect(resolveEggPreset('Rust').id).toBe('rust');
      expect(resolveEggPreset(undefined, 'ghcr.io/pterodactyl/games:rust').id).toBe('rust');
    });

    it('resolves Ark preset', () => {
      expect(resolveEggPreset('ARK: Survival Evolved').id).toBe('ark');
      expect(resolveEggPreset('Ark Survival Ascended').id).toBe('ark');
    });

    it('resolves Valheim preset', () => {
      expect(resolveEggPreset('Valheim').id).toBe('valheim');
    });

    it('resolves Palworld preset', () => {
      expect(resolveEggPreset('Palworld').id).toBe('palworld');
    });

    it('resolves Node.js and Python presets', () => {
      expect(resolveEggPreset('NodeJS').id).toBe('nodejs');
      expect(resolveEggPreset('Node.js Generic').id).toBe('nodejs');
      expect(resolveEggPreset('Python').id).toBe('python');
    });

    it('gracefully falls back to generic preset for unknown eggs or missing info', () => {
      const fallback = resolveEggPreset('UnknownCustomGame', 'ghcr.io/custom/image:latest');
      expect(fallback.id).toBe('generic');
      expect(fallback.name).toBeDefined();
      expect(fallback.bannerUrl).toBeDefined();
      expect(fallback.accentColor).toBeDefined();

      const emptyFallback = resolveEggPreset(undefined, undefined);
      expect(emptyFallback.id).toBe('generic');
      expect(emptyFallback.bannerUrl).toBeTruthy();
    });
  });
});
