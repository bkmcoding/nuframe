import { describe, expect, it } from 'vitest';
import {
  buildDebugReport,
  classifyLine,
  countLogCategories,
  extractLogTimestamp,
  filterLogEntries,
  filterLogLines,
  formatLogCopy,
  highlightSegments,
  isContinuationLine,
  normaliseLogLine,
  shouldDisplayLine,
} from '../src/client/logEngine';

describe('logEngine', () => {
  it('strips ANSI sequences, NUL bytes, and normalises carriage returns', () => {
    expect(normaliseLogLine('\u001b[31m[Server thread/ERROR]: failure\u001b[0m')).toBe(
      '[Server thread/ERROR]: failure'
    );
    expect(normaliseLogLine('one\rtwo\r\nthree\u0000')).toBe('one\ntwo\nthree');
  });

  it('classifies errors, warnings, chat, and information', () => {
    expect(classifyLine('[Server thread/ERROR]: boom')).toBe('error');
    expect(classifyLine('[Server thread/WARN]: lag')).toBe('warn');
    expect(classifyLine('[Chat] <Alex> hello')).toBe('chat');
    expect(classifyLine('[Server thread/INFO]: done')).toBe('all');
  });

  it('combines warnings and errors behind the Problems filter', () => {
    expect(shouldDisplayLine('warn', 'problem')).toBe(true);
    expect(shouldDisplayLine('error', 'problem')).toBe(true);
    expect(shouldDisplayLine('chat', 'problem')).toBe(false);
    expect(shouldDisplayLine('all', 'problem')).toBe(false);
  });

  it('filters by category and query without changing the source lines', () => {
    const lines = [
      '[Server thread/INFO]: Done',
      '[Server thread/WARN]: Can not keep up',
      '[Server thread/ERROR]: Encountered an unexpected exception',
      '[Chat] <Alex> hello',
    ];

    expect(filterLogLines(lines, 'problem', '')).toEqual([lines[1], lines[2]]);
    expect(filterLogLines(lines, 'error', 'unexpected')).toEqual([lines[2]]);
    expect(filterLogLines(lines, 'chat', 'ALEX')).toEqual([lines[3]]);
    expect(lines).toHaveLength(4);
  });

  it('filters entries without changing their ids', () => {
    const entries = [
      { id: 11, text: '[Server thread/INFO]: Done' },
      { id: 12, text: '[Server thread/WARN]: Can not keep up' },
      { id: 13, text: '[Server thread/ERROR]: Encountered an unexpected exception' },
    ];

    expect(filterLogEntries(entries, 'problem', '').map((entry) => entry.id)).toEqual([12, 13]);
    expect(filterLogEntries(entries, 'error', 'UNEXPECTED').map((entry) => entry.id)).toEqual([
      13,
    ]);
    expect(entries).toHaveLength(3);
  });

  it('counts problems once and counts chat separately', () => {
    expect(
      countLogCategories([
        '[Server thread/INFO]: done',
        '[Server thread/WARN]: lag',
        '[Server thread/ERROR]: boom',
        '[Chat] <Alex> hello',
      ])
    ).toEqual({ all: 4, problem: 2, error: 1, warn: 1, chat: 1 });
  });

  it('recognises stack-trace continuations', () => {
    expect(isContinuationLine('\tat java.base/java.lang.Thread.run')).toBe(true);
    expect(isContinuationLine('at java.base/java.lang.Thread.run')).toBe(false);
  });

  it('highlights every case-insensitive search match', () => {
    expect(highlightSegments('Alex and alex', 'ALEX')).toEqual([
      { text: 'Alex', match: true },
      { text: ' and ', match: false },
      { text: 'alex', match: true },
    ]);
    expect(highlightSegments('plain', '')).toEqual([{ text: 'plain', match: false }]);
  });

  it('extracts a leading source timestamp without losing the rest of the line', () => {
    expect(extractLogTimestamp('[12:00:00] [Server thread/INFO]: Done')).toEqual({
      timestamp: '12:00:00',
      text: '[Server thread/INFO]: Done',
    });
    expect(extractLogTimestamp('2026-11-14T12:00:00.123Z INFO starting')).toEqual({
      timestamp: '11-14 12:00:00',
      text: 'INFO starting',
    });
    expect(extractLogTimestamp('[Chat] <Alex> hello')).toBeNull();
    expect(extractLogTimestamp('[Server thread/INFO]: Done')).toBeNull();
  });

  it('supports plain line, report, and Markdown copy formats', () => {
    const input = {
      serverName: 'Atlas SMP',
      serverIdentifier: 'atlas001',
      state: 'running',
      lines: ['[Server thread/ERROR]: boom'],
      category: 'problem' as const,
      query: 'boom',
      live: true,
      generatedAt: new Date('2026-11-14T12:00:00.000Z'),
    };

    expect(formatLogCopy('lines', input)).toBe('[Server thread/ERROR]: boom');

    const report = formatLogCopy('report', input);
    expect(report).toContain('NuConsole debug report');
    expect(report).toContain('Server: Atlas SMP (atlas001)');
    expect(report).toContain('Capture: Live session');
    expect(report).toContain('Filter: Problems — search “boom”');
    expect(report).toContain('[Server thread/ERROR]: boom');

    const markdown = formatLogCopy('markdown', input);
    expect(markdown).toContain('```text');
    expect(markdown).toContain('Server: Atlas SMP (atlas001)');
    expect(markdown).toContain('[Server thread/ERROR]: boom');
  });
});
