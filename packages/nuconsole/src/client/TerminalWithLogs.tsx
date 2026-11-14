import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { useCurrentServer, useServerPermission } from '@pterodactyl/sdk';
import ConsoleLogSection, { type ConsoleLogSummary } from './ConsoleLogSection';
import { resolveNuConsoleSettings } from './settings';

interface TerminalViewProps {
  model: unknown;
  Default: ComponentType<{
    model?: unknown;
    className?: string;
    children?: ReactNode;
  }>;
  className?: string;
  children?: ReactNode;
}

type ConsoleView = 'console' | 'logs';

const EMPTY_LOG_SUMMARY: ConsoleLogSummary = { errors: 0, warnings: 0 };

/**
 * Keeps the panel's terminal and command line untouched. Logs is an in-page tab,
 * not an extra card. The terminal stays mounted under Logs; it is remounted only
 * when its column width changes so Ghostty can fit its canvas instead of keeping
 * a stale width that would overflow the console.
 */
export default function TerminalWithLogs({
  model,
  Default,
  className,
  children,
}: TerminalViewProps) {
  const [initialSettings] = useState(() => resolveNuConsoleSettings());
  const [view, setView] = useState<ConsoleView>(() =>
    initialSettings.defaultTab === 'logs' ? 'logs' : 'console'
  );
  const [terminalRevision, setTerminalRevision] = useState(0);
  const [logSummary, setLogSummary] = useState<ConsoleLogSummary>(EMPTY_LOG_SUMMARY);
  const [problemAnnouncement, setProblemAnnouncement] = useState('');
  const previousProblems = useRef(0);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const terminalRef = useRef<HTMLDivElement | null>(null);
  const server = useCurrentServer();
  const canViewLogs = useServerPermission('websocket.connect');
  const problemCount = server ? logSummary.errors + logSummary.warnings : 0;
  const problemLabel = problemCount === 1 ? 'problem' : 'problems';

  const onLogSummary = useCallback((summary: ConsoleLogSummary) => {
    setLogSummary(summary);
  }, []);

  useEffect(() => {
    if (view !== 'logs' && problemCount > previousProblems.current) {
      setProblemAnnouncement(`${problemCount} ${problemLabel} in console logs.`);
    } else {
      setProblemAnnouncement('');
    }
    previousProblems.current = problemCount;
  }, [problemCount, problemLabel, view]);

  // Ghostty's fit observer watches its own canvas, not the column around it,
  // so a column resize leaves the canvas at its old width. Reset the stock
  // terminal when the column changes (tab switches alone do not), which keeps
  // its output intact during normal Terminal/Logs switching and avoids a stale,
  // overflowing canvas after a viewport or breakpoint change.
  // The stock command line stays visible in Logs. Only the canvas surface is
  // made inert, so keyboard focus cannot fall behind the colored feed.
  useEffect(() => {
    const root = terminalRef.current;
    if (!root) return;
    const surface =
      [...root.querySelectorAll<HTMLElement>('.bg-terminal')].find((el) =>
        el.querySelector('canvas')
      ) ?? root.querySelector<HTMLElement>('.bg-terminal');
    if (!surface) return;

    if (view === 'logs') {
      surface.setAttribute('inert', '');
      surface.setAttribute('aria-hidden', 'true');
    } else {
      surface.removeAttribute('inert');
      surface.removeAttribute('aria-hidden');
    }

    return () => {
      surface.removeAttribute('inert');
      surface.removeAttribute('aria-hidden');
    };
  }, [view, terminalRevision]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    let lastWidth = stage.getBoundingClientRect().width;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;
    const checkWidth = () => {
      const width = stage.getBoundingClientRect().width;
      if (Math.abs(width - lastWidth) < 1) return;
      lastWidth = width;
      if (settleTimer) clearTimeout(settleTimer);
      settleTimer = setTimeout(() => {
        settleTimer = null;
        setTerminalRevision((current) => current + 1);
      }, 160);
    };

    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(checkWidth);
    observer?.observe(stage);
    window.addEventListener('resize', checkWidth);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', checkWidth);
      if (settleTimer) clearTimeout(settleTimer);
    };
  }, []);

  const onTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const next: ConsoleView = view === 'console' ? 'logs' : 'console';
    setView(next);
    requestAnimationFrame(() =>
      document.getElementById(`nc-console-tab-${next}`)?.focus()
    );
  };

  if (!canViewLogs) {
    return (
      <Default model={model} className={className}>
        {children}
      </Default>
    );
  }

  return (
    <div className="nc-console-stack" data-view={view}>
      <div className="nc-console-switcher">
        <div
          className="nc-console-tabs"
          role="tablist"
          aria-label="Server console view"
          onKeyDown={onTabKeyDown}
        >
          <button
            id="nc-console-tab-console"
            type="button"
            role="tab"
            aria-selected={view === 'console'}
            aria-controls="nc-console-terminal-panel"
            tabIndex={view === 'console' ? 0 : -1}
            className={`nc-console-tab${view === 'console' ? ' is-active' : ''}`}
            onClick={() => setView('console')}
          >
            Terminal
          </button>
          <button
            id="nc-console-tab-logs"
            type="button"
            role="tab"
            aria-selected={view === 'logs'}
            aria-controls="nc-console-log-panel"
            aria-label={`Logs${problemCount > 0 ? `, ${problemCount} ${problemLabel}` : ''}`}
            tabIndex={view === 'logs' ? 0 : -1}
            className={`nc-console-tab${view === 'logs' ? ' is-active' : ''}`}
            onClick={() => setView('logs')}
          >
            Logs
            {problemCount > 0 ? (
              <span
                className={`nc-console-tab-count${logSummary.errors > 0 ? ' is-error' : ' is-warn'}`}
                aria-hidden="true"
              >
                {problemCount}
              </span>
            ) : null}
          </button>
        </div>
        <span className="nc-visually-hidden" role="status" aria-live="polite">
          {problemAnnouncement}
        </span>
      </div>

      {/*
        The terminal stays mounted under the Logs overlay. Hiding it with
        `display: none` made Ghostty keep the canvas width from before the tab
        switch, which overflowed the column on return. The overlay leaves the
        stock terminal's box untouched, so its canvas never has to refit after
        a tab switch and the console history stays intact.
      */}
      <div ref={stageRef} className="nc-console-stage">
        <div
          ref={terminalRef}
          id="nc-console-terminal-panel"
          className="nc-terminal-panel"
          role="tabpanel"
          aria-labelledby="nc-console-tab-console"
        >
          <Default key={terminalRevision} model={model} className={className}>
            {children}
          </Default>
        </div>

        <div
          id="nc-console-log-panel"
          className="nc-log-panel"
          role="tabpanel"
          aria-labelledby="nc-console-tab-logs"
          hidden={view !== 'logs'}
        >
          {server ? (
            <ConsoleLogSection
              server={server}
              active={view === 'logs'}
              onSummaryChange={onLogSummary}
            />
          ) : (
            <div className="nc-root nc-logs">
              <div className="nc-state" role="status">
                Logs are unavailable.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
