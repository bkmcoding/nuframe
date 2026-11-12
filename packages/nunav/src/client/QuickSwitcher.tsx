import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { preserveSubRoute, filterServers, type ServerItem } from './routeUtils';

export interface QuickSwitcherProps {
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  servers?: ServerItem[];
  currentPath?: string;
  onSelectServer?: (server: ServerItem, targetPath: string) => void;
  showTrigger?: boolean;
  className?: string;
}

const DEFAULT_SERVERS: ServerItem[] = [
  {
    uuid: '1a2b3c4d-0001-4444-8888-000000000001',
    identifier: '1a2b3c4d',
    name: 'Production BungeeCord',
    description: 'Global proxy gateway and authentication router',
    node: 'us-east-1',
    ip: '198.51.100.10',
    port: 25577,
    status: 'running',
  },
  {
    uuid: '2b3c4d5e-0002-4444-8888-000000000002',
    identifier: '2b3c4d5e',
    name: 'Survival SMP (Paper 1.20.4)',
    description: 'Community survival world with grief prevention',
    node: 'us-east-1',
    ip: '198.51.100.11',
    port: 25565,
    status: 'running',
  },
  {
    uuid: '3c4d5e6f-0003-4444-8888-000000000003',
    identifier: '3c4d5e6f',
    name: 'Creative Build Arena',
    description: 'PlotSquared building world and staging',
    node: 'us-central-2',
    ip: '198.51.100.12',
    port: 25566,
    status: 'offline',
  },
  {
    uuid: '4d5e6f7a-0004-4444-8888-000000000004',
    identifier: '4d5e6f7a',
    name: 'Rust Experimental Wipe',
    description: 'Bi-weekly 2x vanilla procedural map',
    node: 'eu-west-1',
    ip: '198.51.100.20',
    port: 28015,
    status: 'starting',
  },
];

export const QuickSwitcher: React.FC<QuickSwitcherProps> = ({
  isOpen: controlledIsOpen,
  onOpenChange,
  servers = DEFAULT_SERVERS,
  currentPath,
  onSelectServer,
  showTrigger = true,
  className = '',
}) => {
  const [uncontrolledIsOpen, setUncontrolledIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const isModalOpen = controlledIsOpen ?? uncontrolledIsOpen;

  const setIsModalOpen = useCallback(
    (open: boolean) => {
      if (onOpenChange) {
        onOpenChange(open);
      } else {
        setUncontrolledIsOpen(open);
      }
    },
    [onOpenChange]
  );

  // Global Cmd+K / Ctrl+K keyboard shortcut listener
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsModalOpen(!isModalOpen);
      } else if (e.key === 'Escape' && isModalOpen) {
        e.preventDefault();
        setIsModalOpen(false);
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [isModalOpen, setIsModalOpen]);

  // Focus input on modal open and reset search/selection
  useEffect(() => {
    if (isModalOpen) {
      setSearchQuery('');
      setSelectedIndex(0);
      setTimeout(() => {
        inputRef.current?.focus();
      }, 30);
    }
  }, [isModalOpen]);

  const filteredServers = useMemo(() => {
    return filterServers(servers, searchQuery);
  }, [servers, searchQuery]);

  // Reset selected index when query changes
  useEffect(() => {
    setSelectedIndex(0);
  }, [searchQuery]);

  // Ensure selected item is scrolled into view
  useEffect(() => {
    if (!listRef.current) return;
    const activeEl = listRef.current.children[selectedIndex] as HTMLElement | undefined;
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  const getActiveRoute = () => {
    if (currentPath !== undefined) return currentPath;
    if (typeof window !== 'undefined') return window.location.pathname;
    return '/';
  };

  const handleSelect = (server: ServerItem) => {
    const currentRoute = getActiveRoute();
    const targetRoute = preserveSubRoute(currentRoute, server.identifier);

    setIsModalOpen(false);

    if (onSelectServer) {
      onSelectServer(server, targetRoute);
    } else if (typeof window !== 'undefined') {
      window.location.href = targetRoute;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filteredServers.length > 0) {
        setSelectedIndex((prev) => (prev + 1) % filteredServers.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filteredServers.length > 0) {
        setSelectedIndex((prev) => (prev - 1 + filteredServers.length) % filteredServers.length);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filteredServers[selectedIndex];
      if (target) {
        handleSelect(target);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setIsModalOpen(false);
    }
  };

  const getStatusDot = (status?: string) => {
    switch (status) {
      case 'running':
        return 'nn-bg-emerald-400 nn-shadow-[0_0_8px_rgba(16,185,129,0.7)]';
      case 'starting':
        return 'nn-bg-amber-400 nn-shadow-[0_0_8px_rgba(245,158,11,0.7)]';
      case 'stopping':
        return 'nn-bg-rose-400 nn-shadow-[0_0_8px_rgba(244,63,94,0.7)]';
      case 'offline':
      default:
        return 'nn-bg-slate-500';
    }
  };

  const currentSubRoute = (() => {
    const route = getActiveRoute();
    const match = route.match(/^\/server\/[^\/?#]+(\/?(?:[^?#]*))/);
    if (match && match[1] && match[1] !== '/') {
      return match[1];
    }
    return null;
  })();

  return (
    <div className={`nn-relative ${className}`}>
      {/* Header Search Trigger Button */}
      {showTrigger && (
        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          aria-label="Open Quick Switcher"
          className="nn-group nn-flex nn-items-center nn-gap-2.5 nn-rounded-xl nn-border nn-border-white/10 nn-bg-slate-900/70 nn-px-3.5 nn-py-1.5 nn-text-xs nn-font-medium nn-text-slate-400 nn-shadow-sm nn-backdrop-blur-md nn-transition-all hover:nn-border-cyan-500/40 hover:nn-bg-slate-800/80 hover:nn-text-slate-200 active:nn-scale-95"
        >
          <svg
            className="nn-h-3.5 nn-w-3.5 nn-text-slate-400 group-hover:nn-text-cyan-400 nn-transition-colors"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
            />
          </svg>
          <span className="nn-hidden sm:nn-inline">Quick Switch...</span>
          <kbd className="nn-flex nn-items-center nn-gap-0.5 nn-rounded-md nn-border nn-border-white/10 nn-bg-slate-800/80 nn-px-1.5 nn-py-0.5 nn-text-[10px] nn-font-mono nn-font-semibold nn-text-slate-400 group-hover:nn-border-cyan-500/30 group-hover:nn-text-cyan-300">
            <span className="nn-text-[11px]">⌘</span>K
          </kbd>
        </button>
      )}

      {/* Spotlight Modal Overlay */}
      {isModalOpen && (
        <div
          className="nn-fixed nn-inset-0 nn-z-[9999] nn-flex nn-items-start nn-justify-center nn-bg-black/70 nn-p-4 nn-backdrop-blur-md sm:nn-pt-24"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            className="nn-w-full nn-max-w-xl nn-overflow-hidden nn-rounded-2xl nn-border nn-border-white/15 nn-bg-[#0d1117]/95 nn-shadow-[0_25px_60px_-15px_rgba(0,0,0,0.9)] nn-backdrop-blur-xl nn-transition-all"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Search Input Bar */}
            <div className="nn-relative nn-flex nn-items-center nn-border-b nn-border-white/10 nn-px-4 nn-py-3.5">
              <svg
                className="nn-h-5 nn-w-5 nn-text-cyan-400 nn-shrink-0"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                />
              </svg>
              <input
                ref={inputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Search servers by name, node, IP, or status..."
                className="nn-w-full nn-bg-transparent nn-px-3 nn-text-sm nn-text-slate-100 placeholder:nn-text-slate-500 focus:nn-outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="nn-text-slate-400 hover:nn-text-slate-200 nn-text-xs nn-px-1.5 nn-py-0.5 nn-rounded nn-bg-slate-800/80"
                >
                  Clear
                </button>
              )}
            </div>

            {/* Sub-route notice if switching retains context */}
            {currentSubRoute && (
              <div className="nn-flex nn-items-center nn-gap-2 nn-border-b nn-border-white/5 nn-bg-cyan-950/30 nn-px-4 nn-py-2 nn-text-xs nn-text-cyan-300">
                <span className="nn-font-semibold">Retaining context:</span>
                <span className="nn-font-mono nn-text-cyan-200">{currentSubRoute}</span>
                <span className="nn-text-cyan-400/70">will be preserved across switch</span>
              </div>
            )}

            {/* Filtered Server List */}
            <div
              ref={listRef}
              className="nn-max-h-80 nn-overflow-y-auto nn-p-2 nn-space-y-1"
            >
              {filteredServers.length > 0 ? (
                filteredServers.map((server, index) => {
                  const isSelected = index === selectedIndex;
                  return (
                    <div
                      key={server.identifier || server.uuid || index}
                      onClick={() => handleSelect(server)}
                      onMouseEnter={() => setSelectedIndex(index)}
                      className={`nn-group nn-flex nn-cursor-pointer nn-items-center nn-justify-between nn-rounded-xl nn-p-3 nn-transition-all ${isSelected
                        ? 'nn-bg-cyan-500/15 nn-border nn-border-cyan-500/40 nn-shadow-[0_0_15px_rgba(6,182,212,0.15)]'
                        : 'nn-border nn-border-transparent hover:nn-bg-slate-800/50'
                        }`}
                    >
                      <div className="nn-flex nn-items-center nn-gap-3 nn-min-w-0">
                        {/* Status Indicator */}
                        <span
                          className={`nn-h-2.5 nn-w-2.5 nn-rounded-full nn-shrink-0 ${getStatusDot(
                            server.status
                          )}`}
                          title={`Status: ${server.status || 'unknown'}`}
                        />
                        <div className="nn-truncate">
                          <div className="nn-flex nn-items-center nn-gap-2">
                            <span className="nn-text-sm nn-font-semibold nn-text-slate-100 group-hover:nn-text-cyan-200">
                              {server.name}
                            </span>
                            <span className="nn-rounded nn-bg-slate-800/80 nn-px-1.5 nn-py-0.5 nn-text-[10px] nn-font-mono nn-text-slate-400">
                              {server.identifier}
                            </span>
                          </div>
                          {server.description && (
                            <p className="nn-truncate nn-text-xs nn-text-slate-400 nn-mt-0.5">
                              {server.description}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="nn-flex nn-items-center nn-gap-3 nn-shrink-0 nn-pl-3">
                        {server.node && (
                          <span className="nn-text-xs nn-text-slate-400 nn-hidden sm:nn-inline">
                            {server.node}
                          </span>
                        )}
                        {server.port !== undefined && (
                          <span className="nn-font-mono nn-text-xs nn-text-slate-500">
                            :{server.port}
                          </span>
                        )}
                        <span
                          className={`nn-text-xs nn-transition-transform ${isSelected ? 'nn-text-cyan-400 nn-translate-x-0.5' : 'nn-text-slate-600'
                            }`}
                        >
                          ↵
                        </span>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="nn-py-8 nn-text-center nn-text-xs nn-text-slate-500">
                  No servers matching "{searchQuery}"
                </div>
              )}
            </div>

            {/* Modal Footer Keybind Hints */}
            <div className="nn-flex nn-items-center nn-justify-between nn-border-t nn-border-white/10 nn-bg-slate-950/60 nn-px-4 nn-py-2.5 nn-text-[11px] nn-text-slate-500">
              <div className="nn-flex nn-items-center nn-gap-3">
                <span>
                  <kbd className="nn-rounded nn-bg-slate-800 nn-px-1.5 nn-py-0.5 nn-font-mono nn-text-slate-400">↑↓</kbd> navigate
                </span>
                <span>
                  <kbd className="nn-rounded nn-bg-slate-800 nn-px-1.5 nn-py-0.5 nn-font-mono nn-text-slate-400">↵</kbd> switch
                </span>
                <span>
                  <kbd className="nn-rounded nn-bg-slate-800 nn-px-1.5 nn-py-0.5 nn-font-mono nn-text-slate-400">esc</kbd> close
                </span>
              </div>
              <span className="nn-text-[10px] nn-font-mono nn-text-slate-600">NuNav v1.0.0</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default QuickSwitcher;
