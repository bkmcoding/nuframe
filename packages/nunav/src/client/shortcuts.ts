/**
 * NuNav keyboard shortcuts.
 *
 * Settings store a canonical string such as `mod+k` or `mod+shift+p`. `mod`
 * means Command on macOS and Control elsewhere, but — for backwards
 * compatibility with the original Ctrl+K listener — also accepts Control on
 * macOS. A shortcut always needs at least one of mod, ctrl, meta or alt, so a
 * plain letter can never swallow normal typing.
 */

export const DEFAULT_SHORTCUT = 'mod+k';

export interface ParsedShortcut {
  key: string;
  mod: boolean;
  ctrl: boolean;
  meta: boolean;
  alt: boolean;
  shift: boolean;
}

export interface ShortcutEvent {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

const NAMED_KEYS = new Set([
  'space',
  'enter',
  'escape',
  'tab',
  'backspace',
  'delete',
  'arrowup',
  'arrowdown',
  'arrowleft',
  'arrowright',
]);

// A single character, F1-F12, or a named key. Punctuation is intentionally
// limited to keys that are safe to identify through event.key.
const KEY_PATTERN = /^(?:[a-z0-9]|f(?:[1-9]|1[0-2])|[?\/\[\],.;`=_-])$/;

function keyToken(value: string): string {
  const token = value.trim().toLowerCase();
  if (token === 'esc') return 'escape';
  if (token === 'return') return 'enter';
  if (token === 'spacebar') return 'space';
  return token;
}

function eventKey(value: string): string {
  return keyToken(value === ' ' ? 'space' : value);
}

/** Parse stored/admin text; invalid input returns null rather than guessing. */
export function parseShortcut(value: unknown): ParsedShortcut | null {
  if (typeof value !== 'string') return null;

  const tokens = value
    .trim()
    .toLowerCase()
    .split('+')
    .map((token) => token.trim());
  if (tokens.length < 2 || tokens.some((token) => token === '')) return null;

  const rawKey = tokens.pop();
  if (!rawKey) return null;
  const key = keyToken(rawKey);
  if (!KEY_PATTERN.test(key) && !NAMED_KEYS.has(key)) return null;

  const parsed: ParsedShortcut = {
    key,
    mod: false,
    ctrl: false,
    meta: false,
    alt: false,
    shift: false,
  };

  for (const token of tokens) {
    switch (token) {
      case 'mod':
        parsed.mod = true;
        break;
      case 'ctrl':
      case 'control':
        parsed.ctrl = true;
        break;
      case 'meta':
      case 'cmd':
      case 'command':
        parsed.meta = true;
        break;
      case 'alt':
      case 'option':
        parsed.alt = true;
        break;
      case 'shift':
        parsed.shift = true;
        break;
      default:
        return null;
    }
  }

  if (!parsed.mod && !parsed.ctrl && !parsed.meta && !parsed.alt) return null;
  return parsed;
}

/** Canonical setting value, or the safe default for invalid admin input. */
export function normalizeShortcut(value: unknown): string {
  const parsed = parseShortcut(value);
  return parsed ? serializeShortcut(parsed) : DEFAULT_SHORTCUT;
}

function serializeShortcut(shortcut: ParsedShortcut): string {
  const parts: string[] = [];
  if (shortcut.mod) parts.push('mod');
  if (shortcut.ctrl) parts.push('ctrl');
  if (shortcut.meta) parts.push('meta');
  if (shortcut.alt) parts.push('alt');
  if (shortcut.shift) parts.push('shift');
  parts.push(shortcut.key);
  return parts.join('+');
}

export function detectMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return true;
  return /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');
}

function keyLabel(key: string): string {
  if (/^[a-z0-9]$/.test(key)) return key.toUpperCase();
  if (key === 'space') return 'Space';
  if (key === 'arrowup') return '↑';
  if (key === 'arrowdown') return '↓';
  if (key === 'arrowleft') return '←';
  if (key === 'arrowright') return '→';
  return key.charAt(0).toUpperCase() + key.slice(1);
}

/** Human label used by the header trigger and hints. */
export function shortcutLabel(value: unknown, isMac = detectMacPlatform()): string {
  const parsed = parseShortcut(value) ?? parseShortcut(DEFAULT_SHORTCUT);
  if (!parsed) return '';

  const parts: string[] = [];
  if (parsed.mod) parts.push(isMac ? '⌘' : 'Ctrl');
  if (parsed.ctrl) parts.push(isMac ? '⌃' : 'Ctrl');
  if (parsed.meta) parts.push(isMac ? '⌘' : 'Meta');
  if (parsed.alt) parts.push(isMac ? '⌥' : 'Alt');
  if (parsed.shift) parts.push(isMac ? '⇧' : 'Shift');

  // `mod+ctrl` is unusual but valid; don't render "Ctrl Ctrl" on Windows.
  const unique = Array.from(new Set(parts));
  const key = keyLabel(parsed.key);
  return isMac ? `${unique.join('')}${key}` : [...unique, key].join(' ');
}

const SUPPRESSED_SELECTOR = [
  'input',
  'textarea',
  '[contenteditable]:not([contenteditable="false"])',
  '.bg-terminal',
  '.xterm',
  '[data-terminal]',
].join(', ');

/**
 * True when a global shortcut must not fire because focus is in a text field,
 * a contenteditable region, or the server terminal. The terminal is checked by
 * its wrappers rather than the canvas so the same rule works for both the
 * Ghostty surface and xterm-based builds.
 */
export function isShortcutSuppressed(target: EventTarget | null): boolean {
  if (typeof Element === 'undefined' || !(target instanceof Element)) return false;
  return target.closest(SUPPRESSED_SELECTOR) !== null;
}

/**
 * Match a keydown event against a parsed shortcut.
 *
 * `mod` accepts either Command or Control on macOS because that is what the
 * original Ctrl/Cmd+K handler did. Other combinations require their modifiers
 * exactly, so a custom shortcut does not fire while an extra modifier is held.
 */
export function matchesShortcut(
  event: ShortcutEvent,
  shortcut: ParsedShortcut,
  isMac = detectMacPlatform()
): boolean {
  if (eventKey(event.key) !== shortcut.key) return false;
  if (event.altKey !== shortcut.alt || event.shiftKey !== shortcut.shift) return false;

  if (shortcut.mod) {
    if (isMac) {
      if (!event.metaKey && !event.ctrlKey) return false;
    } else if (!event.ctrlKey) {
      return false;
    }

    if (shortcut.ctrl && !event.ctrlKey) return false;
    if (shortcut.meta && !event.metaKey) return false;
    return true;
  }

  return event.metaKey === shortcut.meta && event.ctrlKey === shortcut.ctrl;
}
