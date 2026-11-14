import React from 'react';
import { PanelLink, type ServerListModel } from '@pterodactyl/sdk';
import ServerCard from './ServerCard';
import { useVisualBatch } from './visuals/useServerVisual';

/**
 * The stock dashboard is one full-width row per server. NuCards turns that
 * into an intrinsic card grid: one column on phones, as many 320px cards as
 * fit on desktop. The card itself stays a link handled by the Panel's router.
 */
export default function ServerList({
  model,
  className,
}: {
  model: ServerListModel;
  className?: string;
}) {
  const others = model.scope === 'others';
  const pagination = model.pagination;
  const total = model.totals?.servers ?? pagination?.total ?? model.servers.length;
  const running = model.totals?.runningOnPage;
  useVisualBatch(model.servers.map((item) => item.uuid));

  return (
    <div className={`ncd-list${className ? ` ${className}` : ''}`}>
      <header className="ncd-list-head">
        <div>
          <h1 className="ncd-list-title">Servers</h1>
          <p className="ncd-list-meta">
            {total} {total === 1 ? 'server' : 'servers'}
            {typeof running === 'number' ? ` · ${running} running` : ''}
          </p>
        </div>
        {model.canViewOthers && (
          <button
            type="button"
            className="ncd-list-scope"
            onClick={() => model.actions.setScope(others ? 'mine' : 'others')}
          >
            {others ? "Showing others' servers" : 'Showing your servers'}
          </button>
        )}
      </header>

      {model.loading ? (
        <p className="ncd-list-empty">Loading servers…</p>
      ) : model.servers.length > 0 ? (
        <ul className="ncd-grid">
          {model.servers.map((item) => (
            <li key={item.uuid}>
              <PanelLink
                destination={{ to: '/server/$id', params: { id: item.identifier } }}
                className="ncd-grid-link"
                aria-label={item.name}
              >
                <ServerCard model={item} server={item.server} />
              </PanelLink>
            </li>
          ))}
        </ul>
      ) : (
        <p className="ncd-list-empty">
          {others ? 'There are no servers owned by other users.' : 'No servers yet.'}
        </p>
      )}

      {pagination && pagination.totalPages > 1 && (
        <nav className="ncd-pager" aria-label="Server pages">
          <button
            type="button"
            className="ncd-pager-btn"
            disabled={pagination.currentPage <= 1}
            onClick={() => model.actions.setPage(pagination.currentPage - 1)}
          >
            Previous
          </button>
          <span className="ncd-pager-state">
            Page {pagination.currentPage} of {pagination.totalPages}
          </span>
          <button
            type="button"
            className="ncd-pager-btn"
            disabled={pagination.currentPage >= pagination.totalPages}
            onClick={() => model.actions.setPage(pagination.currentPage + 1)}
          >
            Next
          </button>
        </nav>
      )}
    </div>
  );
}
