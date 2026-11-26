import { useEffect, useMemo, useRef, useState } from 'react';
import type { SdkServer as Server } from '@pterodactyl/sdk';
import {
  classifyLine,
  countLogCategories,
  extractLogTimestamp,
  filterLogEntries,
  formatLogCopy,
  highlightSegments,
  isContinuationLine,
  type CopyFormat,
  type LogCategory,
} from './logEngine';
import {
  BUFFER_SIZE_OPTIONS,
  resolveNuConsoleSettings,
  type LogDensity,
} from './settings';
import { useConsoleLogs } from './useConsoleLogs';

export interface ConsoleLogSummary {
  errors: number;
  warnings: number;
}

export interface ConsoleLogSectionProps {
  server: Server;
  className?: string;
  active?: boolean;
  onSummaryChange?: (summary: ConsoleLogSummary) => void;
}

const CATEGORIES: Array<{ id: LogCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'problem', label: 'Problems' },
  { id: 'error', label: 'Errors' },
  { id: 'warn', label: 'Warnings' },
  { id: 'chat', label: 'Chat' },
];

const COPY_LABELS: Record<CopyFormat, string> = {
  report: 'Copy filtered report',
  lines: 'Copy filtered lines',
  markdown: 'Copy filtered Markdown',
};

type CopyState = 'idle' | 'copied' | 'error';

async function writeClipboard(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand('copy');
  textarea.remove();
  if (!copied) throw new Error('Clipboard is not available.');
}

export function ConsoleLogSection({
  server,
  className = '',
  active = true,
  onSummaryChange,
}: ConsoleLogSectionProps) {
  const [initialSettings] = useState(() => resolveNuConsoleSettings());
  const [category, setCategory] = useState<LogCategory>('all');
  const [query, setQuery] = useState('');
  const [bufferLimit, setBufferLimit] = useState(initialSettings.bufferSize);
  const [follow, setFollow] = useState(initialSettings.autoFollow);
  const [showTimestamps, setShowTimestamps] = useState(initialSettings.showTimestamps);
  const [density, setDensity] = useState<LogDensity>(initialSettings.density);
  const [copyFormat, setCopyFormat] = useState<CopyFormat>(initialSettings.copyFormat);
  const [newLines, setNewLines] = useState(0);
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const bodyRef = useRef<HTMLDivElement>(null);
  const lastCountRef = useRef(0);
  const {
    entries,
    loading,
    refreshing,
    error,
    live,
    serverState,
    refresh,
  } = useConsoleLogs(server, bufferLimit);

  const filtered = useMemo(
    () => filterLogEntries(entries, category, query),
    [category, entries, query]
  );
  const counts = useMemo(
    () => countLogCategories(entries.map((entry) => entry.text)),
    [entries]
  );
  const status = live ? 'Live' : error ? 'Unavailable' : loading ? 'Loading' : 'Snapshot view';
  const statusTone = live && !error ? 'live' : error ? 'error' : 'idle';
  const errorLabel = counts.error === 1 ? 'error' : 'errors';
  const warnLabel = counts.warn === 1 ? 'warning' : 'warnings';

  useEffect(() => {
    onSummaryChange?.({ errors: counts.error, warnings: counts.warn });
  }, [counts.error, counts.warn, onSummaryChange]);

  useEffect(() => {
    const current = filtered.length;
    if (follow) {
      bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight });
      setNewLines(0);
    } else if (current > lastCountRef.current) {
      setNewLines((value) => value + current - lastCountRef.current);
    }
    lastCountRef.current = current;
  }, [filtered.length, follow]);

  useEffect(() => {
    lastCountRef.current = filtered.length;
    setNewLines(0);
    if (follow) {
      requestAnimationFrame(() =>
        bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight })
      );
    }
    // Re-scroll when the filter changes, not on every appended line.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category, query]);

  useEffect(() => {
    if (!active || !follow) return;
    requestAnimationFrame(() =>
      bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight })
    );
  }, [active, follow]);

  useEffect(() => {
    if (copyState === 'idle') return undefined;
    const timer = window.setTimeout(() => setCopyState('idle'), 2200);
    return () => window.clearTimeout(timer);
  }, [copyState]);

  const selectCategory = (next: LogCategory) => {
    setCategory(next);
    setFollow(true);
    setNewLines(0);
    requestAnimationFrame(() =>
      bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight })
    );
  };

  const jumpToLatest = () => {
    setFollow(true);
    setNewLines(0);
    bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight });
  };

  const toggleFollow = () => {
    const next = !follow;
    setFollow(next);
    if (next) {
      setNewLines(0);
      requestAnimationFrame(() =>
        bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight })
      );
    }
  };

  const copyReport = async () => {
    const report = formatLogCopy(copyFormat, {
      serverName: server.attributes.name,
      serverIdentifier: server.attributes.identifier,
      state: serverState,
      lines: filtered.map((entry) => entry.text),
      category,
      query,
      live,
    });

    try {
      await writeClipboard(report);
      setCopyState('copied');
    } catch {
      setCopyState('error');
    }
  };

  const onBodyScroll = () => {
    const body = bodyRef.current;
    if (!body) return;
    const atBottom = body.scrollHeight - body.scrollTop - body.clientHeight < 28;
    setFollow(atBottom);
    if (atBottom) setNewLines(0);
  };

  return (
    <section
      className={`nc-root nc-logs ${className}`.trim()}
      aria-label="Console logs"
      data-density={density}
    >
      <div className="nc-log-toolbar">
        <span className="nc-log-status" role="status" aria-live="polite">
          <span className={`nc-log-dot nc-log-dot-${statusTone}`} aria-hidden="true" />
          {status}
        </span>

        <div className="nc-log-actions">
          <button
            type="button"
            className="nc-link-button"
            aria-label={follow ? 'Pause follow' : 'Resume follow'}
            aria-pressed={!follow}
            onClick={toggleFollow}
          >
            <span className="nc-label-wide">{follow ? 'Pause follow' : 'Resume follow'}</span>
            <span className="nc-label-short" aria-hidden="true">
              {follow ? 'Pause' : 'Resume'}
            </span>
          </button>
          <button
            type="button"
            className="nc-link-button"
            aria-label={refreshing ? 'Refreshing snapshot' : 'Refresh snapshot'}
            onClick={() => void refresh()}
            disabled={refreshing}
          >
            <span className="nc-label-wide">
              {refreshing ? 'Refreshing…' : 'Refresh snapshot'}
            </span>
            <span className="nc-label-short" aria-hidden="true">
              {refreshing ? 'Refreshing' : 'Refresh'}
            </span>
          </button>
          <button
            type="button"
            className="nc-link-button"
            aria-label={
              copyState === 'copied'
                ? 'Copied'
                : copyState === 'error'
                  ? 'Copy failed'
                  : COPY_LABELS[copyFormat]
            }
            onClick={() => void copyReport()}
          >
            {copyState === 'copied' || copyState === 'error' ? (
              copyState === 'copied' ? 'Copied' : 'Copy failed'
            ) : (
              <>
                <span className="nc-label-wide">{COPY_LABELS[copyFormat]}</span>
                <span className="nc-label-short" aria-hidden="true">
                  Copy
                </span>
              </>
            )}
          </button>
          <details className="nc-log-options">
            <summary className="nc-log-options-trigger">Options</summary>
            <div className="nc-log-options-panel">
              <label className="nc-log-option">
                <input
                  type="checkbox"
                  checked={showTimestamps}
                  onChange={(event) => setShowTimestamps(event.target.checked)}
                />
                <span>Show timestamps</span>
              </label>

              <label className="nc-log-option nc-log-option-select">
                <span>Row density</span>
                <select
                  value={density}
                  onChange={(event) => setDensity(event.target.value as LogDensity)}
                >
                  <option value="comfortable">Comfortable</option>
                  <option value="compact">Compact</option>
                </select>
              </label>

              <label className="nc-log-option nc-log-option-select">
                <span>Session buffer</span>
                <select
                  value={bufferLimit}
                  onChange={(event) => setBufferLimit(Number(event.target.value))}
                >
                  {BUFFER_SIZE_OPTIONS.map((size) => (
                    <option key={size} value={size}>
                      {size} lines
                    </option>
                  ))}
                </select>
              </label>

              <label className="nc-log-option nc-log-option-select">
                <span>Copy as</span>
                <select
                  value={copyFormat}
                  onChange={(event) => {
                    setCopyFormat(event.target.value as CopyFormat);
                    setCopyState('idle');
                  }}
                >
                  <option value="report">Incident report</option>
                  <option value="lines">Visible lines</option>
                  <option value="markdown">Markdown report</option>
                </select>
              </label>
            </div>
          </details>
        </div>
      </div>

      <div className="nc-log-controls">
        <div className="nc-log-filters" role="group" aria-label="Log category">
          {CATEGORIES.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={category === item.id}
              className={`nc-log-tab${category === item.id ? ' is-active' : ''}`}
              onClick={() => selectCategory(item.id)}
            >
              {item.label}
              <span>{counts[item.id]}</span>
            </button>
          ))}
        </div>

        <div className="nc-log-search">
          <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
            <circle cx="8.5" cy="8.5" r="4.5" />
            <path d="m12 12 4 4" />
          </svg>
          <input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setFollow(true);
              setNewLines(0);
            }}
            aria-label="Search console logs"
            placeholder="Search logs…"
            autoComplete="off"
            spellCheck={false}
          />
          {query ? (
            <button
              type="button"
              aria-label="Clear log search"
              onClick={() => {
                setQuery('');
                setFollow(true);
                setNewLines(0);
              }}
            >
              ×
            </button>
          ) : null}
        </div>
      </div>

      <div
        ref={bodyRef}
        id="nc-console-log-body"
        className="nc-log-body"
        onScroll={onBodyScroll}
        role="region"
        aria-label={`${category} console log lines`}
      >
        {error ? (
          <div className="nc-state nc-state-error" role="alert">
            <strong>Could not load logs</strong>
            <span>{error}</span>
            <button type="button" className="nc-link-button" onClick={() => void refresh()}>
              Try again
            </button>
          </div>
        ) : null}

        {loading && entries.length === 0 ? (
          <div className="nc-state" role="status">
            <span className="nc-spinner" aria-hidden="true" />
            Loading console logs…
          </div>
        ) : !error && filtered.length === 0 ? (
          <div className="nc-state" role="status">
            <strong>{entries.length === 0 ? 'No log lines yet' : 'No matching lines'}</strong>
            <span>
              {entries.length === 0
                ? 'The server has not produced output since this page opened.'
                : 'Try another category or search.'}
            </span>
          </div>
        ) : filtered.length > 0 ? (
          <>
            <ol className="nc-log-list" aria-label="Console log lines">
              {filtered.map((entry, index) => {
                const line = entry.text;
                const kind = classifyLine(line);
                const continuation = isContinuationLine(line);
                const timestamp = showTimestamps ? extractLogTimestamp(line) : null;
                const displayLine = timestamp?.text ?? line;
                return (
                  <li
                    key={entry.id}
                    className={`nc-log-line${showTimestamps ? ' has-time' : ''} nc-log-${kind}${
                      continuation ? ' is-continuation' : ''
                    }`}
                  >
                    <span className="nc-log-number" aria-hidden="true">
                      {continuation ? '' : index + 1}
                    </span>
                    {showTimestamps ? (
                      <time className="nc-log-time">
                        {timestamp?.timestamp ?? ''}
                      </time>
                    ) : null}
                    <span className="nc-log-text">
                      {displayLine ? (
                        highlightSegments(displayLine, query).map((segment, segmentIndex) =>
                          segment.match ? (
                            <mark key={`${segmentIndex}-${segment.text}`}>{segment.text}</mark>
                          ) : (
                            segment.text
                          )
                        )
                      ) : (
                        '\u00a0'
                      )}
                    </span>
                  </li>
                );
              })}
            </ol>
            {category === 'all' && !query.trim() && filtered.length < 8 ? (
              <p className="nc-log-tail-note" role="status">
                {live ? 'Following live output…' : 'Snapshot view.'}
              </p>
            ) : null}
          </>
        ) : null}
      </div>

      {!follow && newLines > 0 ? (
        <button type="button" className="nc-new-lines" onClick={jumpToLatest}>
          {newLines} new {newLines === 1 ? 'line' : 'lines'}
        </button>
      ) : null}

      <div className="nc-logs-foot">
        <span aria-live="polite">
          {filtered.length === entries.length
            ? `${entries.length} lines`
            : `${filtered.length} of ${entries.length} lines`}
        </span>
        <span>
          {counts.error} {errorLabel} · {counts.warn} {warnLabel}
        </span>
        <span>{live ? 'Live capture' : 'Snapshot view'} · session buffer · max {bufferLimit}</span>
      </div>
    </section>
  );
}

export default ConsoleLogSection;
