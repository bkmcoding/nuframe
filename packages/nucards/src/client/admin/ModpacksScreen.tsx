import React, { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { http, httpErrorToHuman, toast } from '@pterodactyl/sdk';
import { resolveArtSources, resolveDetectByName } from '../theme';
import {
  MODPACK_LOADER_OPTIONS,
  MODPACK_PAGE_SIZE,
  MODPACK_SORT_OPTIONS,
  formatDownloadCount,
  isHttpsImageUrl,
  mergeModpackHits,
  modpackSearchUrl,
  parseAdminServers,
  parseModpackInput,
  parseModpackProject,
  parseModpackSearch,
  withModrinth,
  type AdminServer,
  type ModpackHit,
  type ModpackSort,
} from './modpacks';

const API = '/api/admin/extensions/nucards';

/**
 * Admin → NuCards.
 *
 * Lists servers, then lets an administrator attach a Modrinth modpack or a
 * custom background URL to any of them. Both are stored by the extension's
 * backend in the same map the card reads from `config`, so a manually
 * installed pack can get real artwork without touching a slug by hand.
 */
export default function ModpacksScreen() {
  const [rows, setRows] = useState<AdminServer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [modpackFor, setModpackFor] = useState<AdminServer | null>(null);
  const [artFor, setArtFor] = useState<AdminServer | null>(null);
  const [modrinthOn, setModrinthOn] = useState(() => resolveArtSources().includes('modrinth'));
  const [enabling, setEnabling] = useState(false);
  const detectByName = resolveDetectByName();
  const unlinkedCount = rows.filter((row) => !row.modpack).length;

  // The API searches the whole panel, so the 50-row limit is a page, not a
  // filter. Typing asks the backend instead of hiding loaded rows.
  useEffect(() => {
    const controller = new AbortController();
    const search = query.trim();
    const timer = setTimeout(
      () => {
        setError(null);

        void http
          .get<{ data: unknown }>(`${API}/servers${search ? `?q=${encodeURIComponent(search)}` : ''}`, {
            signal: controller.signal,
          })
          .then((response) => {
            if (controller.signal.aborted) return;
            setRows(parseAdminServers(response.data));
            setLoading(false);
          })
          .catch(() => {
            if (controller.signal.aborted) return;
            setError('Could not load the server list.');
            setLoading(false);
          });
      },
      search ? 200 : 0
    );

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const patchRow = (uuid: string, patch: Partial<AdminServer>) => {
    setRows((current) => current.map((row) => (row.uuid === uuid ? { ...row, ...patch } : row)));
  };

  /** One save path for both maps; reports failures once, returns success. */
  const save = async (
    server: AdminServer,
    patch: { modpack?: string | null; art?: string | null }
  ): Promise<boolean> => {
    try {
      const { data } = await http.put<Partial<Pick<AdminServer, 'modpack' | 'art'>>>(
        `${API}/servers/${server.uuid}`,
        patch
      );
      patchRow(server.uuid, data);
      return true;
    } catch (error) {
      toast.error(httpErrorToHuman(error));
      return false;
    }
  };

  const clearField = async (server: AdminServer, field: 'modpack' | 'art') => {
    const patch = field === 'modpack' ? { modpack: null } : { art: null };
    if (await save(server, patch)) {
      toast.success(field === 'modpack' ? 'Modpack cleared.' : 'Background cleared.');
    }
  };

  const enableModrinth = async () => {
    setEnabling(true);
    try {
      await http.put(`${API}/preferences`, { artSource: withModrinth(resolveArtSources()) });
      setModrinthOn(true);
      toast.success('Modrinth artwork enabled. Reload the Panel to apply it.');
    } catch (cause) {
      toast.error(httpErrorToHuman(cause));
    } finally {
      setEnabling(false);
    }
  };

  return (
    <div className="ncd-admin">
      <header className="ncd-admin-head">
        <div>
          <h1 className="ncd-admin-title">NuCards</h1>
          <p className="ncd-admin-sub">
            Give a server the right artwork when its egg does not say which pack it runs. Pack and background changes reach every
            card after a page reload.
          </p>
        </div>

        <label className="ncd-admin-filter">
          <Search size={14} strokeWidth={1.75} aria-hidden={true} />
          <span className="ncd-sr-only">Filter servers</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter by name, UUID or egg"
          />
        </label>
      </header>

      {!modrinthOn && (
        <div className="ncd-admin-note">
          <span>Modrinth artwork is off, so picked packs will not render.</span>
          <button type="button" className="ncd-admin-btn" onClick={enableModrinth} disabled={enabling}>
            {enabling ? 'Enabling…' : 'Enable Modrinth artwork'}
          </button>
        </div>
      )}

      {modrinthOn && !loading && !error && unlinkedCount > 0 && (
        <div className="ncd-admin-note ncd-admin-note-quiet">
          <span>
            <strong>{unlinkedCount}</strong> {unlinkedCount === 1 ? 'server has' : 'servers have'} no explicit pack link in this
            view. Automatic egg{detectByName ? ' and name' : ''} detection may still provide artwork.
          </span>
          <span className="ncd-admin-meta">
            {detectByName
              ? 'Server-name detection is on. It only accepts one strong pack match after the egg lookup fails.'
              : 'Enable “Detect packs from server names” in Settings to also try server names.'}
          </span>
        </div>
      )}

      {loading ? (
        <p className="ncd-admin-muted">Loading servers…</p>
      ) : error ? (
        <p className="ncd-admin-error">{error}</p>
      ) : rows.length === 0 ? (
        <p className="ncd-admin-muted">
          {query.trim() ? 'No server matches that search.' : 'No servers on this Panel yet.'}
        </p>
      ) : (
        <div className="ncd-admin-table" role="table" aria-label="Servers">
          <div className="ncd-admin-row ncd-admin-row-head" role="row">
            <span role="columnheader">Server</span>
            <span role="columnheader">Modpack</span>
            <span role="columnheader">Background</span>
          </div>

          {rows.map((server) => (
            <div className="ncd-admin-row" role="row" key={server.uuid}>
              <div role="cell" className="ncd-admin-ident">
                <span className="ncd-admin-name">{server.name}</span>
                <span className="ncd-admin-meta">
                  {server.egg ?? 'Unknown egg'} · {server.uuid.slice(0, 8)}
                </span>
              </div>

              <div role="cell" className="ncd-admin-cell">
                <span className={server.modpack ? 'ncd-admin-value' : 'ncd-admin-missing'}>
                  {server.modpack ?? 'No pack linked'}
                </span>
                {!server.modpack && (
                  <span className="ncd-admin-meta">
                    {detectByName ? 'Automatic egg/name lookup may apply' : 'Automatic egg lookup may apply'}
                  </span>
                )}
                <span className="ncd-admin-actions">
                  <button type="button" className="ncd-admin-btn" onClick={() => setModpackFor(server)}>
                    {server.modpack ? 'Change' : 'Choose pack'}
                  </button>
                  {server.modpack && (
                    <button
                      type="button"
                      className="ncd-admin-btn ncd-admin-btn-quiet"
                      onClick={() => void clearField(server, 'modpack')}
                    >
                      Clear
                    </button>
                  )}
                </span>
              </div>

              <div role="cell" className="ncd-admin-cell">
                <span className={server.art ? 'ncd-admin-value ncd-admin-value-url' : 'ncd-admin-muted'}>
                  {server.art ?? 'Preset'}
                </span>
                <span className="ncd-admin-actions">
                  <button type="button" className="ncd-admin-btn" onClick={() => setArtFor(server)}>
                    {server.art ? 'Change URL' : 'Set URL'}
                  </button>
                  {server.art && (
                    <button
                      type="button"
                      className="ncd-admin-btn ncd-admin-btn-quiet"
                      onClick={() => void clearField(server, 'art')}
                    >
                      Remove
                    </button>
                  )}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {modpackFor && (
        <PackDialog
          server={modpackFor}
          onClose={() => setModpackFor(null)}
          onPick={async (hit) => {
            if (await save(modpackFor, { modpack: hit.slug })) {
              toast.success(`${hit.title} saved for ${modpackFor.name}.`);
              setModpackFor(null);
            }
          }}
        />
      )}

      {artFor && (
        <ArtDialog
          server={artFor}
          onClose={() => setArtFor(null)}
          onSave={async (url) => {
            if (await save(artFor, { art: url })) {
              toast.success(`Background saved for ${artFor.name}.`);
              setArtFor(null);
            }
          }}
        />
      )}
    </div>
  );
}

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="ncd-admin-scrim" role="presentation" onMouseDown={onClose}>
      <div
        className="ncd-admin-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="ncd-admin-dialog-head">
          <h2>{title}</h2>
          <button type="button" className="ncd-admin-btn ncd-admin-btn-quiet" onClick={onClose} aria-label="Close">
            <X size={15} strokeWidth={2} aria-hidden={true} />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

function PackDialog({
  server,
  onClose,
  onPick,
}: {
  server: AdminServer;
  onClose: () => void;
  onPick: (hit: ModpackHit) => Promise<void>;
}) {
  const [query, setQuery] = useState('');
  const [loader, setLoader] = useState('');
  const [gameVersion, setGameVersion] = useState('');
  const [sort, setSort] = useState<ModpackSort>('relevance');
  const [hits, setHits] = useState<ModpackHit[]>([]);
  const [offset, setOffset] = useState(0);
  const [totalHits, setTotalHits] = useState(0);
  const [searching, setSearching] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [picking, setPicking] = useState<string | null>(null);
  const [direct, setDirect] = useState('');
  const [directError, setDirectError] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);

  const filtersActive = loader !== '' || gameVersion.trim() !== '' || sort !== 'relevance';
  const hasMore = hits.length > 0 && offset + MODPACK_PAGE_SIZE < totalHits;

  useEffect(() => {
    const term = query.trim();
    const firstPage = offset === 0;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      if (firstPage) {
        setSearching(true);
        setLoadingMore(false);
        setHits([]);
        setTotalHits(0);
      } else {
        setLoadingMore(true);
        setSearching(false);
      }
      setFailed(false);

      void fetch(
        modpackSearchUrl(term, {
          loader,
          gameVersion,
          sort,
          offset,
          limit: MODPACK_PAGE_SIZE,
        }),
        { signal: controller.signal, headers: { Accept: 'application/json' } }
      )
        .then((response) => (response.ok ? response.json() : Promise.reject(new Error('search failed'))))
        .then((body) => {
          if (controller.signal.aborted) return;
          const page = parseModpackSearch(body);
          setHits((current) => (firstPage ? page.hits : mergeModpackHits(current, page.hits)));
          setTotalHits(page.totalHits);
        })
        .catch((cause) => {
          if (controller.signal.aborted || (cause as Error)?.name === 'AbortError') return;
          if (firstPage) setHits([]);
          setFailed(true);
        })
        .finally(() => {
          if (controller.signal.aborted) return;
          setSearching(false);
          setLoadingMore(false);
        });
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, loader, gameVersion, sort, offset]);

  const resetFilters = () => {
    setLoader('');
    setGameVersion('');
    setSort('relevance');
    setOffset(0);
  };

  const submitDirect = async () => {
    const ref = parseModpackInput(direct);
    if (!ref) {
      setDirectError('Enter a Modrinth slug, 8-character id, or modrinth.com/modpack URL.');
      return;
    }

    setResolving(true);
    setDirectError(null);

    try {
      // Confirm the project exists before saving, so a typo cannot leave a
      // card pointing at nothing.
      const response = await fetch(`https://api.modrinth.com/v2/project/${encodeURIComponent(ref)}`, {
        headers: { Accept: 'application/json' },
      });

      if (!response.ok) {
        setDirectError(
          response.status === 404
            ? `No Modrinth modpack at \u201c${ref}\u201d.`
            : 'Modrinth did not answer. Try again.'
        );
        return;
      }

      const hit = parseModpackProject(await response.json());
      if (!hit) {
        setDirectError(`No Modrinth modpack at \u201c${ref}\u201d.`);
        return;
      }

      await onPick(hit);
    } catch {
      setDirectError('Could not reach Modrinth.');
    } finally {
      setResolving(false);
    }
  };

  return (
    <Dialog title={`Modpack for ${server.name}`} onClose={onClose}>
      <label className="ncd-admin-field">
        <span>Search Modrinth</span>
        <input
          type="search"
          autoFocus
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setOffset(0);
          }}
          placeholder="Pack name, e.g. Prominence II"
        />
      </label>

      <div className="ncd-admin-search-filters">
        <label className="ncd-admin-filter-field">
          <span>Loader</span>
          <select
            value={loader}
            onChange={(event) => {
              setLoader(event.target.value);
              setOffset(0);
            }}
          >
            {MODPACK_LOADER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <label className="ncd-admin-filter-field">
          <span>Minecraft version</span>
          <input
            type="search"
            value={gameVersion}
            onChange={(event) => {
              setGameVersion(event.target.value);
              setOffset(0);
            }}
            placeholder="e.g. 1.20.1"
          />
        </label>

        <label className="ncd-admin-filter-field">
          <span>Sort by</span>
          <select
            value={sort}
            onChange={(event) => {
              setSort(event.target.value as ModpackSort);
              setOffset(0);
            }}
          >
            {MODPACK_SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          className="ncd-admin-btn ncd-admin-btn-quiet ncd-admin-filter-reset"
          onClick={resetFilters}
          disabled={!filtersActive}
        >
          Reset filters
        </button>
      </div>

      <div className="ncd-admin-result-stats">
        <span>
          {searching
            ? 'Searching Modrinth…'
            : failed && hits.length === 0
              ? 'Search unavailable'
              : `${hits.length}${totalHits > hits.length ? ` of ${totalHits}` : ''} result${hits.length === 1 ? '' : 's'}`}
        </span>
        {query.trim() === '' && !filtersActive && !searching && !failed && <span>Popular modpacks</span>}
      </div>

      <div className="ncd-admin-results">
        {searching && <p className="ncd-admin-muted">Searching Modrinth…</p>}
        {!searching && failed && (
          <p className="ncd-admin-error">
            {hits.length > 0 ? 'Could not load more results.' : 'Modrinth search is unavailable right now.'}
          </p>
        )}
        {!searching && !failed && hits.length === 0 && (
          <p className="ncd-admin-muted">
            {query.trim() || filtersActive
              ? 'No modpack matched. Try fewer words, reset filters, or enter its Modrinth slug or URL below.'
              : 'No popular modpacks returned. Enter a slug or Modrinth URL below.'}
          </p>
        )}

        {hits.map((hit) => (
          <button
            type="button"
            key={hit.id}
            className="ncd-admin-hit"
            disabled={picking !== null}
            onClick={() => {
              setPicking(hit.id);
              void onPick(hit).finally(() => setPicking(null));
            }}
          >
            <span className="ncd-admin-hit-icon">
              {hit.iconUrl ? <img src={hit.iconUrl} alt="" width={34} height={34} loading="lazy" /> : null}
            </span>
            <span className="ncd-admin-hit-text">
              <span className="ncd-admin-hit-title">{hit.title}</span>
              <span className="ncd-admin-meta">
                {hit.author ? `${hit.author} · ` : ''}
                {hit.downloads !== undefined ? `${formatDownloadCount(hit.downloads)} downloads · ` : ''}
                {hit.versions?.length ? `${hit.versions.slice(0, 3).join(', ')} · ` : ''}
                {hit.slug}
              </span>
            </span>
            <span className="ncd-admin-hit-cta">{picking === hit.id ? 'Saving…' : 'Use'}</span>
          </button>
        ))}

        {hasMore && (
          <button
            type="button"
            className="ncd-admin-btn ncd-admin-more"
            disabled={loadingMore || searching}
            onClick={() => {
              setLoadingMore(true);
              setOffset((current) => current + MODPACK_PAGE_SIZE);
            }}
          >
            {loadingMore ? 'Loading more…' : 'Load more results'}
          </button>
        )}
      </div>

      <form
        className="ncd-admin-direct"
        onSubmit={(event) => {
          event.preventDefault();
          void submitDirect();
        }}
      >
        <label className="ncd-admin-field" htmlFor="ncd-direct-pack">
          <span>Or enter a slug or Modrinth URL</span>
        </label>
        <span className="ncd-admin-inline">
          <input
            id="ncd-direct-pack"
            type="text"
            value={direct}
            onChange={(event) => {
              setDirect(event.target.value);
              setDirectError(null);
            }}
            placeholder="cobblemon-fabric or https://modrinth.com/modpack/…"
          />
          <button type="submit" className="ncd-admin-btn" disabled={resolving}>
            {resolving ? 'Checking…' : 'Use'}
          </button>
        </span>
        {directError && <p className="ncd-admin-error">{directError}</p>}
      </form>
    </Dialog>
  );
}

function ArtDialog({
  server,
  onClose,
  onSave,
}: {
  server: AdminServer;
  onClose: () => void;
  onSave: (url: string) => Promise<void>;
}) {
  const [url, setUrl] = useState(server.art ?? '');
  const [saving, setSaving] = useState(false);
  const valid = isHttpsImageUrl(url);

  return (
    <Dialog title={`Background for ${server.name}`} onClose={onClose}>
      <label className="ncd-admin-field">
        <span>Image URL</span>
        <input
          type="url"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="https://cdn.example.com/banners/survival.png"
          autoFocus
        />
      </label>

      <p className="ncd-admin-muted">
        Must be an absolute <code>https://</code> URL. It is drawn under the card&apos;s fixed scrim, so any image works.
      </p>

      {valid && (
        <div className="ncd-admin-preview">
          <img src={url} alt="" />
        </div>
      )}

      <div className="ncd-admin-dialog-actions">
        <button type="button" className="ncd-admin-btn ncd-admin-btn-quiet" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="ncd-admin-btn ncd-admin-btn-primary"
          disabled={!valid || saving}
          onClick={() => {
            setSaving(true);
            void onSave(url.trim()).finally(() => setSaving(false));
          }}
        >
          {saving ? 'Saving…' : 'Save background'}
        </button>
      </div>
    </Dialog>
  );
}
