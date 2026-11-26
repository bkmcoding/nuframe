import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import {
  filterServers,
  moveSelection,
  preserveSubRoute,
  type ServerItem,
} from './routeUtils';
import { contextInitial, statusTone } from './serverModel';
import { QUICK_SWITCHER_OPEN_EVENT } from './quickSwitcherBus';
import { useSharedVisuals, type SharedServerVisual } from './visuals';
import {
  coverAccentFor,
  glyphKeyFor,
  markStyle,
  washStyle,
  type IdentityGlyph,
} from './identity';
import {
  readFavorites,
  readRecents,
  recordRecent,
  serverKey,
  toggleFavorite,
  writeFavorites,
  writeRecents,
  type FavoriteServer,
  type RecentServer,
} from './preferences';
import {
  buildServerSections,
  splitOfflineServers,
  sortServers,
} from './serverOrder';
import {
  DEFAULT_SHORTCUT,
  detectMacPlatform,
  isShortcutSuppressed,
  matchesShortcut,
  parseShortcut,
  shortcutLabel,
} from './shortcuts';
import {
  resolveNuNavSettings,
  type NuNavSettings,
} from './settings';

export interface QuickSwitcherProps {
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  servers?: ServerItem[];
  loading?: boolean;
  error?: string | null;
  total?: number;
  isLargeFleet?: boolean;
  onQueryChange?: (query: string) => void;
  onRetry?: () => void;
  currentPath?: string;
  onSelectServer?: (server: ServerItem) => void;
  showTrigger?: boolean;
  settings?: NuNavSettings;
}

const STATUS_LABELS: Record<string, string> = {
  running: 'Running',
  starting: 'Starting',
  stopping: 'Stopping',
  offline: 'Offline',
  suspended: 'Suspended',
  installing: 'Installing',
  install_failed: 'Install failed',
  reinstall_failed: 'Reinstall failed',
  restoring_backup: 'Restoring',
  unknown: 'Unknown',
};

/**
 * The same six glyph roles the card uses for its identity tile. Drawn locally
 * so a row never depends on a third-party icon CDN (Steam publishes no square
 * icon) and never renders a broken image.
 */
const GLYPH_MARKS: Record<IdentityGlyph, ReactNode> = {
  gamepad: (
    <>
      <rect x="3" y="6.4" width="14" height="7.2" rx="3.6" />
      <path d="M6.6 10h2M7.6 9v2" />
      <circle cx="13.1" cy="9.4" r="0.75" fill="currentColor" stroke="none" />
      <circle cx="14.4" cy="10.6" r="0.75" fill="currentColor" stroke="none" />
    </>
  ),
  flame: (
    <path d="M10 3.2c2.4 2 3.6 4 3.6 6.6a3.6 3.6 0 0 1-7.2 0c0-1.7.8-3 1.8-4 0 1.1.5 1.9 1.3 2.3.4-1.8 1-3.4 2.5-4.9Z" />
  ),
  boxes: (
    <>
      <rect x="3.2" y="4" width="6.6" height="6.6" rx="1.4" />
      <rect x="10.2" y="9.4" width="6.6" height="6.6" rx="1.4" />
    </>
  ),
  leaf: (
    <>
      <path d="M5 15c.2-5 4-9 10-9 0 6-4 9.8-9 10" />
      <path d="M5.4 14.6 12 8" />
    </>
  ),
  sparkles: (
    <>
      <path d="M8 4.2 9.4 8l3.8 1.4L9.4 10.8 8 14.6 6.6 10.8 2.8 9.4 6.6 8Z" />
      <path d="M14.4 12.2l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8Z" />
    </>
  ),
  server: (
    <>
      <rect x="3.2" y="4.2" width="13.6" height="4.6" rx="1.4" />
      <rect x="3.2" y="11.2" width="13.6" height="4.6" rx="1.4" />
      <path d="M6 6.5h.01M6 13.5h.01" />
    </>
  ),
};

function RowVisual({
  server,
  visual,
}: {
  server: ServerItem;
  visual?: SharedServerVisual;
}) {
  const [artIndex, setArtIndex] = useState(0);
  const [iconFailed, setIconFailed] = useState(false);

  useEffect(() => {
    setArtIndex(0);
    setIconFailed(false);
  }, [visual?.revision]);

  const candidate = visual?.background?.candidates?.[artIndex];
  const iconUrl = visual?.icon?.url;
  const glyph = glyphKeyFor(visual);
  // Same seed contract as the card cover, so the wash is the cover's hue.
  const accent = visual
    ? coverAccentFor(server.uuid ?? server.identifier, visual.identity?.gameKey)
    : null;

  return (
    <>
      {candidate ? (
        <img
          className="nn-option-wash"
          src={candidate.url}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          aria-hidden="true"
          onError={() => setArtIndex((index) => index + 1)}
        />
      ) : accent ? (
        <span
          className="nn-option-wash nn-option-wash-tint"
          style={washStyle(accent)}
          aria-hidden="true"
        />
      ) : null}
      <span
        className={`nn-option-mark${glyph ? ' nn-option-mark-glyph' : ''}`}
        style={glyph && accent ? markStyle(accent) : undefined}
        aria-hidden="true"
      >
        {iconUrl && !iconFailed ? (
          <img
            className="nn-option-mark-art"
            src={iconUrl}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setIconFailed(true)}
          />
        ) : glyph ? (
          <svg viewBox="0 0 20 20" focusable="false">
            {GLYPH_MARKS[glyph]}
          </svg>
        ) : (
          contextInitial(server.name)
        )}
      </span>
    </>
  );
}

function serverMeta(server: ServerItem): string {
  const parts = [
    server.identifier,
    server.node,
    server.ip && server.port ? `${server.ip}:${server.port}` : null,
  ];
  return parts.filter((part): part is string => typeof part === 'string' && part.length > 0).join(' · ');
}

/** Copy for the palette's empty/error body, kept pure for unit coverage. */
export function quickSwitcherEmptyState(
  hasServers: boolean,
  query: string,
  hiddenOffline = 0
): { title: string; detail: string } {
  const searching = query.trim().length > 0;

  if (hiddenOffline > 0) {
    return {
      title: searching ? 'No matching online servers' : 'All servers are hidden',
      detail: `${hiddenOffline} offline ${
        hiddenOffline === 1 ? 'server is' : 'servers are'
      } hidden by the “Show offline servers” setting.`,
    };
  }

  if (hasServers) {
    return {
      title: 'No matching servers',
      detail: 'Try another name, node, or address.',
    };
  }

  if (searching) {
    return {
      title: 'No matching servers',
      detail: 'No accessible server matches this search.',
    };
  }

  return {
    title: 'No servers available',
    detail: 'Your panel account does not have access to any servers yet.',
  };
}

export function resolveServerDestination(currentPath: string, server: ServerItem): string {
  return preserveSubRoute(currentPath, server.identifier);
}

export default function QuickSwitcher({
  isOpen,
  onOpenChange,
  servers = [],
  loading = false,
  error = null,
  total = 0,
  isLargeFleet = false,
  onQueryChange,
  onRetry,
  currentPath,
  onSelectServer,
  showTrigger = true,
  settings: providedSettings,
}: QuickSwitcherProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = isOpen ?? uncontrolledOpen;
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const [favorites, setFavorites] = useState<FavoriteServer[]>(readFavorites);
  const [recents, setRecents] = useState<RecentServer[]>(readRecents);
  const visualUuids = useMemo(
    () =>
      servers
        .map((server) => server.uuid)
        .filter((uuid): uuid is string => typeof uuid === 'string' && uuid.length > 0),
    [servers]
  );
  const visuals = useSharedVisuals(open, visualUuids);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const favoriteFocusRef = useRef<string | null>(null);
  const baseId = useId().replace(/:/g, '');
  const titleId = `${baseId}-title`;
  const listId = `${baseId}-list`;
  const settings = useMemo(
    () => providedSettings ?? resolveNuNavSettings(),
    [providedSettings]
  );
  const isMac = useMemo(() => detectMacPlatform(), []);
  const shortcut = useMemo(
    () => parseShortcut(settings.shortcut) ?? parseShortcut(DEFAULT_SHORTCUT)!,
    [settings.shortcut]
  );
  const shortcutText = shortcutLabel(settings.shortcut, isMac);
  const optionId = useCallback(
    (index: number) => `${baseId}-option-${index}`,
    [baseId]
  );

  const setOpen = useCallback(
    (next: boolean) => {
      if (isOpen === undefined) setUncontrolledOpen(next);
      onOpenChange?.(next);
      if (!next) {
        setQuery('');
        setSelected(0);
      }
    },
    [isOpen, onOpenChange]
  );

  const filtered = useMemo(
    () => (query.trim() ? filterServers(servers, query) : servers),
    [query, servers]
  );
  const split = useMemo(
    () => splitOfflineServers(filtered, settings.showOffline),
    [filtered, settings.showOffline]
  );
  const sections = useMemo(() => {
    if (query.trim()) {
      const matches = sortServers(split.servers, settings.sortOrder, recents);
      return matches.length
        ? [{ id: 'all' as const, label: null, servers: matches }]
        : [];
    }

    return buildServerSections(split.servers, {
      favorites,
      recents,
      showFavorites: settings.showFavorites,
      showRecents: settings.showRecents,
      recentLimit: settings.recentLimit,
      sortOrder: settings.sortOrder,
    });
  }, [
    favorites,
    query,
    recents,
    settings.recentLimit,
    settings.showFavorites,
    settings.showOffline,
    settings.showRecents,
    settings.sortOrder,
    split.servers,
  ]);
  const sectionOffsets = useMemo(() => {
    let offset = 0;
    return sections.map((section) => {
      const start = offset;
      offset += section.servers.length;
      return start;
    });
  }, [sections]);
  const rowCount = useMemo(
    () => sections.reduce((count, section) => count + section.servers.length, 0),
    [sections]
  );
  const emptyState = quickSwitcherEmptyState(
    servers.length > 0,
    query,
    split.hiddenOffline
  );

  useEffect(() => {
    setSelected(0);
  }, [query, servers, settings.showOffline, settings.sortOrder]);

  useEffect(() => {
    if (selected < rowCount) return;
    setSelected(Math.max(0, rowCount - 1));
  }, [rowCount, selected]);

  useEffect(() => {
    if (!open) return;

    restoreFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : triggerRef.current;
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus());

    return () => {
      window.cancelAnimationFrame(frame);
      restoreFocusRef.current?.focus();
    };
  }, [open]);

  // Re-read browser-local rows when the palette opens so another tab's changes
  // are picked up without coupling storage writes to the API request.
  useEffect(() => {
    if (!open) return;
    setFavorites(readFavorites());
    setRecents(readRecents());
  }, [open]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Held keys must not toggle the palette open and closed, and a global
      // shortcut must never steal Ctrl+K from a text field or the terminal.
      if (event.repeat || isShortcutSuppressed(event.target)) return;

      if (matchesShortcut(event, shortcut, isMac)) {
        event.preventDefault();
        setOpen(!open);
      }
    };
    const onOpen = () => setOpen(true);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener(QUICK_SWITCHER_OPEN_EVENT, onOpen);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener(QUICK_SWITCHER_OPEN_EVENT, onOpen);
    };
  }, [isMac, open, setOpen, shortcut]);

  useEffect(() => {
    if (!open || rowCount === 0) return;
    document.getElementById(optionId(selected))?.scrollIntoView({ block: 'nearest' });
  }, [open, optionId, selected, rowCount]);

  // Toggling a star moves its row between sections. Restore focus to the same
  // server's star so keyboard users are not dropped at the top of the dialog.
  useEffect(() => {
    if (!open) {
      favoriteFocusRef.current = null;
      return;
    }
    const key = favoriteFocusRef.current;
    if (!key) return;
    favoriteFocusRef.current = null;

    // A keyboard-activated button that moves to another section is removed
    // from the DOM, so wait until the browser has finished its post-click focus
    // work before restoring the star.
    const timer = window.setTimeout(() => {
      const row = Array.from(
        document.querySelectorAll<HTMLElement>('[data-nn-server-key]')
      ).find((element) => element.dataset.nnServerKey === key);
      row?.querySelector<HTMLButtonElement>('.nn-favorite-button')?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [favorites, open]);

  const changeQuery = (value: string) => {
    setQuery(value);
    onQueryChange?.(value);
  };

  const choose = (server: ServerItem | undefined) => {
    if (!server) return;
    const nextRecents = recordRecent(recents, server);
    setRecents(nextRecents);
    writeRecents(nextRecents);
    setOpen(false);
    if (onSelectServer) {
      onSelectServer(server);
      return;
    }
    const path =
      currentPath ??
      (typeof window !== 'undefined'
        ? `${window.location.pathname}${window.location.search}${window.location.hash}`
        : '/');
    window.location.assign(resolveServerDestination(path, server));
  };

  const updateFavorite = (server: ServerItem) => {
    favoriteFocusRef.current = serverKey(server);
    const next = toggleFavorite(favorites, server);
    setFavorites(next);
    writeFavorites(next);
  };

  const onDialogKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    // Enter commits an IME composition before it means "open this row".
    // keyCode 229 covers older browsers that do not report isComposing.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      return;
    }

    if (event.key === 'Tab') {
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
        )
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setSelected((current) => moveSelection(current, 1, rowCount));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setSelected((current) => moveSelection(current, -1, rowCount));
    } else if (event.key === 'Home') {
      event.preventDefault();
      setSelected(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setSelected(Math.max(0, rowCount - 1));
    } else if (event.key === 'Enter' && event.target === inputRef.current) {
      // Let Enter activate a focused button (row, star, or close). Only the
      // combobox input opens the active option from this key handler.
      event.preventDefault();
      const server = sections
        .flatMap((section) => section.servers)
        .at(selected);
      choose(server);
    }
  };

  const favoriteKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const favorite of favorites) {
      keys.add(serverKey(favorite));
      keys.add(`i:${favorite.identifier}`);
    }
    return keys;
  }, [favorites]);

  const trigger = showTrigger ? (
    <span className="nn-root nn-nav-root">
      <button
        ref={triggerRef}
        type="button"
        className="nn-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        title={`Open server switcher (${shortcutText})`}
        onClick={() => setOpen(true)}
      >
        <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
          <rect x="3" y="3.5" width="14" height="5" rx="1.5" />
          <rect x="3" y="11.5" width="14" height="5" rx="1.5" />
          <path d="M6 6h.01M6 14h.01M9 6h5M9 14h5" />
        </svg>
        <span>Servers</span>
        <kbd>{shortcutText}</kbd>
      </button>
    </span>
  ) : null;

  const overlay = open
    ? createPortal(
        <div
          className="nn-root nn-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <div
            ref={dialogRef}
            className="nn-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            onKeyDown={onDialogKeyDown}
          >
            <div className="nn-dialog-head">
              <div>
                <p className="nn-kicker">NuNav</p>
                <h2 id={titleId}>Switch server</h2>
              </div>
              <button
                type="button"
                className="nn-icon-button"
                aria-label="Close server switcher"
                onClick={() => setOpen(false)}
              >
                <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                  <path d="m5 5 10 10M15 5 5 15" />
                </svg>
              </button>
            </div>

            <div className="nn-search">
              <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                <circle cx="8.5" cy="8.5" r="4.5" />
                <path d="m12 12 4 4" />
              </svg>
              <input
                ref={inputRef}
                value={query}
                onChange={(event) => changeQuery(event.target.value)}
                placeholder="Search by name, node, or address"
                role="combobox"
                aria-expanded="true"
                aria-controls={listId}
                aria-autocomplete="list"
                aria-activedescendant={rowCount > 0 ? optionId(selected) : undefined}
                autoComplete="off"
                spellCheck={false}
              />
              {loading ? <span className="nn-spinner" role="status" aria-label="Loading servers" /> : null}
            </div>

            <div className="nn-list" id={listId} role="listbox" aria-label="Your servers">
              {error ? (
                <div className="nn-state nn-state-error" role="alert">
                  <strong>Could not load servers</strong>
                  <span>{error}</span>
                  {onRetry ? (
                    <button type="button" className="nn-link-button" onClick={onRetry}>
                      Try again
                    </button>
                  ) : null}
                </div>
              ) : loading && rowCount === 0 ? (
                <div className="nn-state" role="status">
                  <span>Loading your servers…</span>
                </div>
              ) : rowCount === 0 ? (
                <div className="nn-state" role="status">
                  <strong>{emptyState.title}</strong>
                  <span>{emptyState.detail}</span>
                </div>
              ) : (
                sections.map((section, sectionIndex) => (
                  <div
                    key={section.id}
                    role={section.label ? 'group' : undefined}
                    aria-label={section.label ?? undefined}
                  >
                    {section.label ? (
                      <div className="nn-section-label" aria-hidden="true">
                        {section.label}
                      </div>
                    ) : null}
                    {section.servers.map((server, rowIndex) => {
                      const index = sectionOffsets[sectionIndex] + rowIndex;
                      const active = index === selected;
                      const label = server.status ? STATUS_LABELS[server.status] : null;
                      const favorite =
                        favoriteKeys.has(serverKey(server)) ||
                        favoriteKeys.has(`i:${server.identifier}`);

                      return (
                        <div
                          key={server.uuid ?? server.identifier}
                          className={`nn-option-row${active ? ' is-active' : ''}`}
                          data-nn-server-key={serverKey(server)}
                        >
                          <button
                            id={optionId(index)}
                            type="button"
                            role="option"
                            aria-selected={active}
                            className={`nn-option${active ? ' is-active' : ''}`}
                            title={serverMeta(server)}
                            onMouseEnter={() => setSelected(index)}
                            onClick={() => choose(server)}
                          >
                            <RowVisual
                              server={server}
                              visual={
                                server.uuid ? visuals[server.uuid.toLowerCase()] : undefined
                              }
                            />
                            <span className="nn-option-copy">
                              <span className="nn-option-name">{server.name}</span>
                              <span className="nn-option-meta">{serverMeta(server)}</span>
                            </span>
                            {label ? (
                              <span className={`nn-status nn-status-${statusTone(server.status)}`}>
                                {label}
                              </span>
                            ) : (
                              <span className="nn-option-status" aria-hidden="true" />
                            )}
                          </button>
                          {settings.showFavorites ? (
                            <button
                              type="button"
                              className={`nn-favorite-button${favorite ? ' is-favorite' : ''}`}
                              aria-label={
                                favorite
                                  ? `Remove ${server.name} from favorites`
                                  : `Add ${server.name} to favorites`
                              }
                              aria-pressed={favorite}
                              tabIndex={active ? 0 : -1}
                              title={favorite ? 'Remove from favorites' : 'Add to favorites'}
                              onClick={() => updateFavorite(server)}
                            >
                              <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                                <path d="m10 3.1 2.1 4.25 4.69.68-3.4 3.31.8 4.67L10 13.8l-4.19 2.2.8-4.67-3.4-3.31 4.69-.68Z" />
                              </svg>
                            </button>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                ))
              )}
            </div>

            <div className="nn-dialog-foot">
              <span aria-live="polite">
                {isLargeFleet && !query.trim()
                  ? `Showing the first 100 of ${total} servers. Type to search the rest.`
                  : serverCountLabel(rowCount, total, query)}
                {split.hiddenOffline > 0
                  ? ` · ${split.hiddenOffline} offline hidden`
                  : ''}
              </span>
              <span className="nn-hints">
                <span><kbd>↑</kbd><kbd>↓</kbd> navigate</span>
                <span><kbd>↵</kbd> open</span>
                <span><kbd>esc</kbd> close</span>
              </span>
            </div>
          </div>
        </div>,
        document.body
      )
    : null;

  return (
    <>
      {trigger}
      {overlay}
    </>
  );
}

export function serverCountLabel(shown: number, total: number, _query: string): string {
  // The API may return a filtered total above the current page. Always show
  // that scope, otherwise a search page reads as if it were the whole result.
  const scope = total > shown ? ` of ${total}` : '';
  const noun = total === 1 ? 'server' : 'servers';
  return `${shown}${scope} ${noun}`;
}

export { QuickSwitcher };
