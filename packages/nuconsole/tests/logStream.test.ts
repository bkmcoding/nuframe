import { beforeEach, describe, expect, it } from 'vitest';
import {
  appendLogEntries,
  createLogEntries,
  createLogPump,
  LOG_BUFFER_LIMIT,
  mergeSnapshotEntries,
  parseConsoleOutputEvent,
  parseServerStateEvent,
  resetLogIds,
  trimLogEntries,
  type LogEntry,
} from '../src/client/logStream';

beforeEach(() => resetLogIds());

describe('logStream', () => {
  it('coalesces pushed lines into one drained batch', () => {
    const pump = createLogPump(LOG_BUFFER_LIMIT);

    pump.push('one');
    pump.push('two');
    pump.push('three');

    expect(pump.size()).toBe(3);
    expect(pump.drain()).toEqual(['one', 'two', 'three']);
    expect(pump.size()).toBe(0);
    expect(pump.drain()).toEqual([]);
  });

  it('caps the pending batch and drops older lines when the limit shrinks', () => {
    const pump = createLogPump(2);

    pump.push('a');
    pump.push('b');
    pump.push('c');

    expect(pump.size()).toBe(2);
    expect(pump.drain()).toEqual(['b', 'c']);

    pump.push('x');
    pump.push('y');
    pump.setLimit(1);

    expect(pump.drain()).toEqual(['y']);
  });

  it('gives each accepted line a stable id and keeps it across a trim', () => {
    const first = createLogEntries(['one', 'two']);
    const [one, two] = first;

    expect(first.map((entry) => entry.text)).toEqual(['one', 'two']);
    expect(one.id).not.toBe(two.id);

    const next = appendLogEntries(first, createLogEntries(['three']), 3);
    expect(next.map((entry) => entry.text)).toEqual(['one', 'two', 'three']);
    expect(next[1].id).toBe(two.id);

    const trimmed = trimLogEntries(next, 2);
    expect(trimmed.map((entry) => entry.text)).toEqual(['two', 'three']);
    expect(trimmed[0].id).toBe(two.id);
    expect(new Set(next.map((entry) => entry.id)).size).toBe(3);
  });

  it('applies the hard cap to a batch append', () => {
    let entries: LogEntry[] = [];

    for (let index = 0; index < LOG_BUFFER_LIMIT + 2; index += 1) {
      entries = appendLogEntries(
        entries,
        createLogEntries([`line ${index}`]),
        LOG_BUFFER_LIMIT
      );
    }

    expect(entries).toHaveLength(LOG_BUFFER_LIMIT);
    expect(entries[0].text).toBe('line 2');
    expect(entries[entries.length - 1].text).toBe(`line ${LOG_BUFFER_LIMIT + 1}`);
    expect(new Set(entries.map((entry) => entry.id)).size).toBe(LOG_BUFFER_LIMIT);
  });

  it('drops empty lines and normalises before allocating an id', () => {
    const entries = createLogEntries(['', '\u001b[31mred\u001b[0m']);

    expect(entries.map((entry) => entry.text)).toEqual(['red']);
  });

  it('merges a snapshot with live entries and removes only the boundary duplicate', () => {
    const live = createLogEntries(['three', 'four', 'four', 'five']);
    const merged = mergeSnapshotEntries(['one', 'two', 'three'], live, 500);

    expect(merged.map((entry) => entry.text)).toEqual([
      'one',
      'two',
      'three',
      'four',
      'four',
      'five',
    ]);

    // Live rows keep the ids they were rendered with; only snapshot rows are new.
    expect(merged[3].id).toBe(live[1].id);
    expect(merged[4].id).toBe(live[2].id);
    expect(merged[5].id).toBe(live[3].id);
  });

  it('keeps the newest lines when a merged buffer exceeds the cap', () => {
    const merged = mergeSnapshotEntries(['one', 'two', 'three'], [], 2);

    expect(merged.map((entry) => entry.text)).toEqual(['two', 'three']);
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
