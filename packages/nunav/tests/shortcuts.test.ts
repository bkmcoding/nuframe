import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SHORTCUT,
  matchesShortcut,
  normalizeShortcut,
  parseShortcut,
  shortcutLabel,
} from '../src/client/shortcuts';

function event(overrides: Partial<Parameters<typeof matchesShortcut>[0]> = {}) {
  return {
    key: 'k',
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    ...overrides,
  };
}

describe('shortcuts', () => {
  it('matches the original Command/Ctrl+K shortcut by default', () => {
    const shortcut = parseShortcut(DEFAULT_SHORTCUT);
    expect(shortcut).toMatchObject({ key: 'k', mod: true });
    expect(matchesShortcut(event({ metaKey: true }), shortcut!, true)).toBe(true);
    expect(matchesShortcut(event({ ctrlKey: true }), shortcut!, true)).toBe(true);
    expect(matchesShortcut(event({ ctrlKey: true }), shortcut!, false)).toBe(true);
    expect(matchesShortcut(event(), shortcut!, true)).toBe(false);
  });

  it('canonicalizes custom shortcuts and requires a command modifier', () => {
    expect(normalizeShortcut('MOD + SHIFT + P')).toBe('mod+shift+p');
    expect(normalizeShortcut('  control + /  ')).toBe('ctrl+/');
    expect(normalizeShortcut('k')).toBe(DEFAULT_SHORTCUT);
    expect(normalizeShortcut('shift+k')).toBe(DEFAULT_SHORTCUT);
    expect(normalizeShortcut('mod+')).toBe(DEFAULT_SHORTCUT);
    expect(normalizeShortcut(null)).toBe(DEFAULT_SHORTCUT);
  });

  it('renders platform-aware labels', () => {
    expect(shortcutLabel('mod+k', true)).toBe('⌘K');
    expect(shortcutLabel('mod+k', false)).toBe('Ctrl K');
    expect(shortcutLabel('mod+shift+p', true)).toBe('⌘⇧P');
    expect(shortcutLabel('mod+shift+p', false)).toBe('Ctrl Shift P');
    expect(shortcutLabel('invalid', false)).toBe('Ctrl K');
  });

  it('requires exact extra modifiers for a custom shortcut', () => {
    const shortcut = parseShortcut('alt+shift+j')!;
    expect(matchesShortcut(event({ key: 'J', altKey: true, shiftKey: true }), shortcut, false)).toBe(true);
    expect(matchesShortcut(event({ key: 'j', altKey: true }), shortcut, false)).toBe(false);
    expect(matchesShortcut(event({ key: 'j', altKey: true, shiftKey: true, ctrlKey: true }), shortcut, false)).toBe(
      false
    );
  });
});
