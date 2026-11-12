import React, { useState, useMemo } from 'react';
import { classifyLine, type LogCategory } from './filterEngine';

export type FilterCategory = 'All' | 'Chat' | 'Warnings' | 'Errors';

export interface ConsoleToolbarProps {
  activeCategory?: FilterCategory;
  onSelectCategory?: (category: FilterCategory) => void;
  searchQuery?: string;
  onSearchChange?: (query: string) => void;
  matchCount?: number;
  lines?: string[];
  onSendCommand?: (command: string) => void;
  className?: string;
}

const CATEGORIES: Array<{
  id: FilterCategory;
  label: string;
  badgeClass: string;
  activeClass: string;
}> = [
  {
    id: 'All',
    label: 'All',
    badgeClass: 'nc-bg-slate-700 nc-text-slate-200',
    activeClass: 'nc-bg-cyan-500/20 nc-text-cyan-300 nc-border-cyan-500/40 nc-shadow-[0_0_12px_rgba(6,182,212,0.25)]',
  },
  {
    id: 'Chat',
    label: 'Chat',
    badgeClass: 'nc-bg-emerald-500/20 nc-text-emerald-300',
    activeClass: 'nc-bg-emerald-500/20 nc-text-emerald-300 nc-border-emerald-500/40 nc-shadow-[0_0_12px_rgba(16,185,129,0.25)]',
  },
  {
    id: 'Warnings',
    label: 'Warnings',
    badgeClass: 'nc-bg-amber-500/20 nc-text-amber-300',
    activeClass: 'nc-bg-amber-500/20 nc-text-amber-300 nc-border-amber-500/40 nc-shadow-[0_0_12px_rgba(245,158,11,0.25)]',
  },
  {
    id: 'Errors',
    label: 'Errors',
    badgeClass: 'nc-bg-rose-500/20 nc-text-rose-300',
    activeClass: 'nc-bg-rose-500/20 nc-text-rose-300 nc-border-rose-500/40 nc-shadow-[0_0_12px_rgba(244,63,94,0.25)]',
  },
];

const QUICK_COMMANDS = [
  { label: 'Restart', command: 'restart', desc: 'Restart server' },
  { label: 'Reload', command: 'reload', desc: 'Reload plugins/configs' },
  { label: 'TPS', command: 'tps', desc: 'Show server performance' },
];

export const ConsoleToolbar: React.FC<ConsoleToolbarProps> = ({
  activeCategory: controlledCategory,
  onSelectCategory,
  searchQuery: controlledSearch,
  onSearchChange,
  matchCount: controlledMatchCount,
  lines = [],
  onSendCommand,
  className = '',
}) => {
  const [internalCategory, setInternalCategory] = useState<FilterCategory>('All');
  const [internalSearch, setInternalSearch] = useState<string>('');
  const [lastExecutedCommand, setLastExecutedCommand] = useState<string | null>(null);

  const currentCategory = controlledCategory ?? internalCategory;
  const currentSearch = controlledSearch ?? internalSearch;

  const handleCategoryClick = (category: FilterCategory) => {
    if (onSelectCategory) {
      onSelectCategory(category);
    } else {
      setInternalCategory(category);
    }
  };

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    if (onSearchChange) {
      onSearchChange(val);
    } else {
      setInternalSearch(val);
    }
  };

  const handleClearSearch = () => {
    if (onSearchChange) {
      onSearchChange('');
    } else {
      setInternalSearch('');
    }
  };

  const handleCommandClick = (command: string) => {
    setLastExecutedCommand(command);
    setTimeout(() => setLastExecutedCommand(null), 1800);

    if (onSendCommand) {
      onSendCommand(command);
    } else {
      // Dispatch custom DOM event for host terminal integration
      window.dispatchEvent(
        new CustomEvent('ptero:console:command', {
          detail: { command },
          bubbles: true,
        })
      );
    }
  };

  // Compute match count if not provided
  const calculatedMatchCount = useMemo(() => {
    if (controlledMatchCount !== undefined) {
      return controlledMatchCount;
    }
    if (!currentSearch.trim()) {
      return lines.length;
    }
    const lower = currentSearch.toLowerCase();
    return lines.filter((l) => l.toLowerCase().includes(lower)).length;
  }, [controlledMatchCount, currentSearch, lines]);

  return (
    <div
      className={`nc-flex nc-flex-wrap nc-items-center nc-justify-between nc-gap-3 nc-rounded-xl nc-border nc-border-white/10 nc-bg-slate-900/90 nc-p-3 nc-backdrop-blur-md nc-shadow-lg ${className}`}
    >
      {/* Category Filter Pills */}
      <div className="nc-flex nc-items-center nc-gap-1.5 nc-overflow-x-auto nc-py-0.5">
        {CATEGORIES.map((cat) => {
          const isActive = currentCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => handleCategoryClick(cat.id)}
              className={`nc-flex nc-items-center nc-gap-1.5 nc-rounded-lg nc-border nc-px-3 nc-py-1.5 nc-text-xs nc-font-medium nc-transition-all nc-duration-150 ${
                isActive
                  ? cat.activeClass
                  : 'nc-border-transparent nc-bg-slate-800/60 nc-text-slate-400 hover:nc-bg-slate-800 hover:nc-text-slate-200'
              }`}
            >
              <span>{cat.label}</span>
            </button>
          );
        })}
      </div>

      {/* Quick Command Buttons */}
      <div className="nc-flex nc-items-center nc-gap-1.5">
        <span className="nc-text-[11px] nc-font-medium nc-uppercase nc-tracking-wider nc-text-slate-500 nc-mr-1">
          Quick:
        </span>
        {QUICK_COMMANDS.map((qc) => (
          <button
            key={qc.command}
            type="button"
            onClick={() => handleCommandClick(qc.command)}
            title={qc.desc}
            className="nc-rounded-lg nc-border nc-border-white/5 nc-bg-slate-800/80 nc-px-2.5 nc-py-1.5 nc-text-xs nc-font-mono nc-font-semibold nc-text-slate-300 nc-transition-all hover:nc-border-cyan-500/30 hover:nc-bg-slate-700 hover:nc-text-cyan-300 active:nc-scale-95"
          >
            {qc.label}
          </button>
        ))}
        {lastExecutedCommand && (
          <span className="nc-text-[11px] nc-text-emerald-400 nc-animate-fade-in nc-font-mono nc-ml-1">
            Sent!
          </span>
        )}
      </div>

      {/* Search Input with Match Count */}
      <div className="nc-relative nc-flex nc-items-center nc-min-w-[200px] nc-flex-1 sm:nc-flex-none">
        <input
          type="text"
          value={currentSearch}
          onChange={handleSearchChange}
          placeholder="Search logs..."
          className="nc-w-full nc-rounded-lg nc-border nc-border-white/10 nc-bg-slate-950/60 nc-py-1.5 nc-pl-3 nc-pr-20 nc-text-xs nc-text-slate-100 placeholder:nc-text-slate-500 focus:nc-border-cyan-500/50 focus:nc-outline-none focus:nc-ring-1 focus:nc-ring-cyan-500/50"
        />
        <div className="nc-absolute nc-right-2 nc-flex nc-items-center nc-gap-1.5">
          {currentSearch && (
            <button
              type="button"
              onClick={handleClearSearch}
              className="nc-text-slate-400 hover:nc-text-slate-200 nc-text-xs nc-font-bold nc-px-1"
              title="Clear search"
            >
              ×
            </button>
          )}
          <span className="nc-rounded nc-bg-slate-800/80 nc-px-1.5 nc-py-0.5 nc-text-[10px] nc-font-mono nc-text-slate-400">
            {calculatedMatchCount} {calculatedMatchCount === 1 ? 'match' : 'matches'}
          </span>
        </div>
      </div>
    </div>
  );
};

export default ConsoleToolbar;
