import { describe, expect, it } from 'vitest';
import {
  appendLogLine,
  LOG_BUFFER_LIMIT,
  mergeSnapshotLines,
  parseConsoleOutputEvent,
  parseServerStateEvent,
  trimLogBuffer,
} from '../src/client/logStream';

describe('logStream', () => {
  it('appends normalized lines and trims to the hard cap', () => {
    let lines: string[] = [];
    for (let index = 0; index < LOG_BUFFER_LIMIT + 2; index += 1) {
      lines = appendLogLine(lines, `line ${index}`);
    }
    expect(lines).toHaveLength(LOG_BUFFER_LIMIT);
    expect(lines[0]).toBe('line 2');
    expect(lines[lines.length - 1]).toBe(`line ${LOG_BUFFER_LIMIT + 1}`);
    expect(trimLogBuffer(['a', 'b', 'c'], 2)).toEqual(['b', 'c']);
  });

  it('merges a snapshot with live lines and removes only the boundary duplicate', () => {
    expect(
      mergeSnapshotLines(
        ['one', 'two', 'three'],
        ['three', 'four', 'four', 'five']
      )
    ).toEqual(['one', 'two', 'three', 'four', 'four', 'five']);
  });

  it('parses run-state payloads from the status socket event', () => {
    expect(parseServerStateEvent('running')).toBe('running');
    expect(parseServerStateEvent({ status: 'Stopping' })).toBe('stopping');
    expect(parseServerStateEvent(['starting'])).toBe('starting');
    expect(parseServerStateEvent('  ')).toBeNull();
    expect(parseServerStateEvent(null)).toBeNull();
  });

  it('parses raw strings, args arrays, event objects, and rejects empty values', () => {
    expect(parseConsoleOutputEvent('  hello  ')).toBe('  hello  ');
    expect(parseConsoleOutputEvent(['hello'])).toBe('hello');
    expect(parseConsoleOutputEvent({ args: ['hello'] })).toBe('hello');
    expect(parseConsoleOutputEvent({ data: 'hello' })).toBe('hello');
    expect(parseConsoleOutputEvent('')).toBeNull();
    expect(parseConsoleOutputEvent(null)).toBeNull();
    expect(parseConsoleOutputEvent(42)).toBeNull();
  });
});
