import { describe, it, expect, beforeEach } from 'vitest';
import { parseServerBanner } from '../src/client/bannerParser';
import {
  resolveArtChain,
  resolveEggIdentity,
  setNuCardsConfig,
} from '../src/client/theme';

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

  describe('resolveEggIdentity', () => {
    it('resolves Minecraft from the egg name or startup, never from a java image alone', () => {
      for (const egg of ['Paper', 'Fabric', 'Forge', 'Minecraft Java']) {
        const identity = resolveEggIdentity(egg);
        expect(identity.label).toBe('Minecraft');
        expect(identity.gameKey).toBe('minecraft');
        expect(identity.preset).toBe('grid');
      }
      // `yolks:java` is weak evidence: on its own it must not make a Java egg Minecraft.
      expect(resolveEggIdentity(undefined, 'ghcr.io/pterodactyl/yolks:java_17').gameKey).toBeNull();
      expect(
        resolveEggIdentity(undefined, 'ghcr.io/pterodactyl/yolks:java_17', [], 'java -jar app.jar')
          .gameKey
      ).toBeNull();
    });

    it('resolves Rust', () => {
      expect(resolveEggIdentity('Rust').label).toBe('Rust');
      // A game image is weak evidence; the startup executable confirms it.
      expect(resolveEggIdentity(undefined, 'ghcr.io/pterodactyl/games:rust').gameKey).toBeNull();
      expect(
        resolveEggIdentity(undefined, 'ghcr.io/pterodactyl/games:rust', [], './RustDedicated')
          .gameKey
      ).toBe('rust');
    });

    it('resolves ARK', () => {
      expect(resolveEggIdentity('ARK: Survival Evolved').gameKey).toBe('ark');
      expect(resolveEggIdentity('Ark Survival Ascended').gameKey).toBe('ark');
    });

    it('resolves Valheim and Palworld', () => {
      expect(resolveEggIdentity('Valheim').gameKey).toBe('valheim');
      expect(resolveEggIdentity('Palworld').gameKey).toBe('palworld');
    });

    it('uses the startup invocation when the list API has no egg name', () => {
      const steamImage = 'ghcr.io/parkervcp/steamcmd:debian';
      // Tags are weak evidence: they rank candidates but never identify one.
      expect(resolveEggIdentity(undefined, steamImage, ['rust']).gameKey).toBeNull();
      expect(resolveEggIdentity(undefined, steamImage).gameKey).toBeNull();
      expect(resolveEggIdentity(undefined, steamImage, [], 'RustDedicated -batchmode').gameKey).toBe(
        'rust'
      );
      expect(resolveEggIdentity(undefined, steamImage, [], './valheim_server.x86_64').gameKey).toBe(
        'valheim'
      );
      // A shared Java image must not swallow a specific SteamCMD game.
      expect(
        resolveEggIdentity(undefined, 'ghcr.io/pterodactyl/yolks:java_17', [], 'RustDedicated').gameKey
      ).toBe('rust');
    });

    it('weighs the server name as weak evidence, never as startup', () => {
      // The card used to append the name to the invocation, promoting it to strong
      // evidence; a generic Java egg named after a game must stay unidentified.
      expect(
        resolveEggIdentity(
          'Java 17',
          'ghcr.io/pterodactyl/yolks:java_17',
          [],
          'java -jar app.jar',
          undefined,
          'Paper'
        ).gameKey
      ).toBeNull();
      expect(
        resolveEggIdentity(
          'Paper',
          'ghcr.io/pterodactyl/yolks:java_17',
          [],
          'java -jar paper.jar',
          undefined,
          'Valheim'
        ).gameKey
      ).toBe('minecraft');
    });

    it('falls back to a neutral Server identity for non-game and unknown eggs', () => {
      for (const egg of ['NodeJS', 'Node.js Generic', 'Python', 'UnknownCustomGame']) {
        const identity = resolveEggIdentity(egg, 'ghcr.io/custom/image:latest');
        expect(identity.label).toBe('Server');
        expect(identity.glyph).toBe('server');
        expect(identity.preset).toBe('wash');
        expect(identity.gameKey).toBeNull();
      }
    });
  });

  describe('resolveArtChain', () => {
    beforeEach(() => setNuCardsConfig({}));

    it('always ends on the seeded cover so a card can never be empty', () => {
      const identity = resolveEggIdentity('Paper');
      const chain = resolveArtChain({
        uuid: 'abc',
        eggName: 'Paper',
        descriptionUrl: null,
        identity,
      });
      const last = chain[chain.length - 1];
      expect(last.tier).toBe('motif');
      expect(last.url.startsWith('data:image/svg+xml')).toBe(true);
    });

    it('puts an admin per-server URL ahead of everything else', () => {
      setNuCardsConfig({ art: { abc: 'https://cdn.example.com/art.png' } });
      const identity = resolveEggIdentity('Rust');
      const chain = resolveArtChain({
        uuid: 'abc',
        eggName: 'Rust',
        descriptionUrl: 'https://example.com/banner.jpg',
        identity,
      });
      expect(chain[0]).toEqual({ url: 'https://cdn.example.com/art.png', tier: 'config' });
      expect(chain.some((candidate) => candidate.tier === 'motif')).toBe(true);
    });

    it('ignores non-https admin URLs and falls through', () => {
      setNuCardsConfig({ art: { abc: 'http://insecure.example.com/art.png' } });
      const identity = resolveEggIdentity('Rust');
      const chain = resolveArtChain({ uuid: 'abc', eggName: 'Rust', descriptionUrl: null, identity });
      expect(chain[0].tier).toBe('motif');
    });

    it('adds Steam candidates only when artSource is "steam"', () => {
      const identity = resolveEggIdentity('Rust');
      const off = resolveArtChain({ uuid: 'abc', eggName: 'Rust', descriptionUrl: null, identity });
      expect(off.some((candidate) => candidate.tier === 'steam')).toBe(false);

      setNuCardsConfig({ artSource: 'steam' });
      const on = resolveArtChain({ uuid: 'abc', eggName: 'Rust', descriptionUrl: null, identity });
      const steam = on.filter((candidate) => candidate.tier === 'steam');
      expect(steam.length).toBe(2);
      expect(steam[0].url).toContain('steamstatic.com');
      expect(on[on.length - 1].tier).toBe('motif');
    });

    it('never offers Steam art for games without an app id', () => {
      setNuCardsConfig({ artSource: 'steam' });
      const identity = resolveEggIdentity('Paper');
      const chain = resolveArtChain({ uuid: 'abc', eggName: 'Paper', descriptionUrl: null, identity });
      expect(chain.some((candidate) => candidate.tier === 'steam')).toBe(false);
      expect(chain[chain.length - 1].tier).toBe('motif');
    });

    it('covers newly catalogued Steam titles and still ends on our own cover', () => {
      setNuCardsConfig({ artSource: 'steam' });
      const dockerImage = 'ghcr.io/parkervcp/steamcmd:debian';
      const identity = resolveEggIdentity('Factorio', dockerImage);
      const chain = resolveArtChain({
        uuid: 'abc',
        eggName: 'Factorio',
        dockerImage,
        descriptionUrl: null,
        identity,
      });

      expect(chain[0].tier).toBe('steam');
      expect(chain[0].url).toContain('/apps/427520/header.jpg');
      // Both hosts are offered so a CDN rename degrades instead of failing.
      expect(chain.filter((candidate) => candidate.tier === 'steam')).toHaveLength(2);
      // A broken Steam image advances once and lands on the seeded cover.
      expect(chain[chain.length - 1].tier).toBe('motif');
      expect(chain[chain.length - 1].url.startsWith('data:image/svg+xml')).toBe(true);
    });

    it('has no Steam tier for games with no store page, keeping our own art', () => {
      setNuCardsConfig({ artSource: 'steam' });

      for (const egg of ['Paper', 'PocketMine-MP', 'FiveM', 'UnknownCustomGame']) {
        const identity = resolveEggIdentity(egg);
        const chain = resolveArtChain({ uuid: 'abc', eggName: egg, descriptionUrl: null, identity });
        expect(chain.some((candidate) => candidate.tier === 'steam')).toBe(false);
        expect(chain[chain.length - 1].tier).toBe('motif');
      }
    });
  });
});
