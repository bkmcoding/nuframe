export type LogLineKind = 'all' | 'chat' | 'warn' | 'error';
export type LogCategory = 'all' | 'problem' | LogLineKind;
export type CopyFormat = 'report' | 'lines' | 'markdown';

const ANSI_PATTERN =
  // eslint-disable-next-line no-control-regex
  /[\u001B\u009B][[\]()#;?]*(?:(?:(?:[a-zA-Z\d]*(?:;[-a-zA-Z\d/#&.:=?%@~_]+)*)?\u0007)|(?:(?:\d{1,4}(?:[;:]\d{0,4})*)?[\dA-PR-TZcf-nq-uy=><~]))/g;

/** Removes ANSI colour/control sequences and normalises carriage returns. */
export function normaliseLogLine(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(ANSI_PATTERN, '')
    .replace(/\u0000/g, '');
}

/**
 * Classifies a raw log line into a display kind. Problems are represented by
 * the warn/error kinds; the drawer combines them with the "problem" filter.
 */
export function classifyLine(text: string): LogLineKind {
  const line = normaliseLogLine(text);
  if (!line.trim()) {
    return 'all';
  }

  const errorPattern =
    /(\[.*?\/(?:ERROR|FATAL)\]|\[\s*(?:ERROR|FATAL)\s*\]|\bException in thread\b|^Error:|^FATAL:?|\b(?:SEVERE|CRITICAL)\b)/i;
  if (errorPattern.test(line)) {
    return 'error';
  }

  const warnPattern = /(\[.*?\/WARN\]|\[\s*WARN\s*\]|\bWARNING\b|\bWARN\b)/i;
  if (warnPattern.test(line)) {
    return 'warn';
  }

  const chatPattern =
    /(\[Chat\]|(?:^|:\s*)<[A-Za-z0-9_ -]{1,32}>|\[[A-Za-z0-9_]{1,16}:\s+[^\]]+\]|Async Chat Thread)/i;
  if (chatPattern.test(line)) {
    return 'chat';
  }

  return 'all';
}

/** Stack traces and wrapped output usually begin with indentation. */
export function isContinuationLine(text: string): boolean {
  return /^\s+\S/.test(text);
}

const LEADING_TIMESTAMP =
  /^\[?((?:\d{4}-\d{2}-\d{2}[T ])?\d{2}:\d{2}:\d{2}(?:[.,]\d{1,6})?(?:Z|[+-]\d{2}:?\d{2})?)\]?(?:\s+|$)/;

export interface LogTimestamp {
  timestamp: string;
  text: string;
}

/**
 * Hoist a timestamp already printed by the server into its own display column.
 * We do not invent timestamps: lines without a source timestamp are unchanged.
 */
export function extractLogTimestamp(value: string): LogTimestamp | null {
  const text = normaliseLogLine(value);
  const match = LEADING_TIMESTAMP.exec(text);
  if (!match) return null;

  const raw = match[1];
  const clock = /\d{2}:\d{2}:\d{2}/.exec(raw)?.[0] ?? raw;
  const date = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);

  return {
    timestamp: date ? `${date[2]}-${date[3]} ${clock}` : clock,
    text: text.slice(match[0].length),
  };
}

/**
 * Determines whether a classified line should be displayed under the active
 * category. Filtering is non-destructive: it never mutates the source buffer.
 */
export function shouldDisplayLine(kind: LogLineKind, category: LogCategory): boolean {
  if (category === 'all') return true;
  if (category === 'problem') return kind === 'warn' || kind === 'error';
  return kind === category;
}

function matchesLineFilters(line: string, category: LogCategory, needle: string): boolean {
  if (!shouldDisplayLine(classifyLine(line), category)) return false;
  return needle.length === 0 || normaliseLogLine(line).toLowerCase().includes(needle);
}

/** Filter a local log buffer by category and free-text query. */
export function filterLogLines(
  lines: string[],
  category: LogCategory,
  query: string
): string[] {
  const needle = query.trim().toLowerCase();
  return lines.filter((line) => matchesLineFilters(line, category, needle));
}

/**
 * Entry-preserving variant for rendered logs: ids survive filtering so a row
 * keeps its React key when the category or query changes.
 */
export function filterLogEntries<T extends { readonly text: string }>(
  entries: readonly T[],
  category: LogCategory,
  query: string
): T[] {
  const needle = query.trim().toLowerCase();
  return entries.filter((entry) => matchesLineFilters(entry.text, category, needle));
}

export interface LogCounts {
  all: number;
  problem: number;
  error: number;
  warn: number;
  chat: number;
}

/** Count each category from a single pass over the current buffer. */
export function countLogCategories(lines: string[]): LogCounts {
  const counts: LogCounts = { all: lines.length, problem: 0, error: 0, warn: 0, chat: 0 };

  for (const line of lines) {
    const kind = classifyLine(line);
    if (kind === 'error' || kind === 'warn') {
      counts[kind] += 1;
      counts.problem += 1;
    } else if (kind === 'chat') {
      counts.chat += 1;
    }
  }

  return counts;
}

export interface HighlightSegment {
  text: string;
  match: boolean;
}

/** Split a line into plain and matched segments for safe <mark> rendering. */
export function highlightSegments(text: string, query: string): HighlightSegment[] {
  const needle = query.trim();
  if (!needle) return [{ text, match: false }];

  const lowerText = text.toLowerCase();
  const lowerNeedle = needle.toLowerCase();
  const segments: HighlightSegment[] = [];
  let cursor = 0;

  while (cursor < text.length) {
    const index = lowerText.indexOf(lowerNeedle, cursor);
    if (index < 0) {
      segments.push({ text: text.slice(cursor), match: false });
      break;
    }
    if (index > cursor) {
      segments.push({ text: text.slice(cursor, index), match: false });
    }
    segments.push({ text: text.slice(index, index + needle.length), match: true });
    cursor = index + needle.length;
  }

  if (segments.length === 0) {
    segments.push({ text, match: false });
  }

  return segments;
}

export interface DebugReportInput {
  serverName: string;
  serverIdentifier: string;
  state: string;
  lines: string[];
  category: LogCategory;
  query: string;
  live: boolean;
  generatedAt?: Date;
}

/** Build a copyable incident report from the current, already-filtered view. */
export function buildDebugReport({
  serverName,
  serverIdentifier,
  state,
  lines,
  category,
  query,
  live,
  generatedAt = new Date(),
}: DebugReportInput): string {
  const filterLabel =
    category === 'problem'
      ? 'Problems'
      : category === 'all'
        ? 'All'
        : category === 'chat'
          ? 'Chat'
          : category === 'warn'
            ? 'Warnings'
            : 'Errors';

  return [
    'NuConsole debug report',
    `Server: ${serverName} (${serverIdentifier})`,
    `State: ${state || 'unknown'}`,
    `Captured: ${generatedAt.toISOString()}`,
    `Capture: ${live ? 'Live session' : 'Panel snapshot'}`,
    `Filter: ${filterLabel}${query.trim() ? ` — search “${query.trim()}”` : ''}`,
    `Visible lines: ${lines.length}`,
    '--- logs ---',
    ...lines,
  ].join('\n');
}

/** Copy the visible view in the operator's preferred shape. */
export function formatLogCopy(format: CopyFormat, input: DebugReportInput): string {
  if (format === 'lines') return input.lines.join('\n');

  const report = buildDebugReport(input);
  return format === 'markdown' ? ['```text', report, '```'].join('\n') : report;
}
