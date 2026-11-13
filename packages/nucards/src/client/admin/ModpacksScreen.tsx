import React, { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { http, toast } from '@pterodactyl/sdk';
import { resolveArtSources } from '../theme';
import {
  isHttpsImageUrl,
  modpackSearchUrl,
  parseAdminServers,
  parseModpackHits,
  parseModpackInput,
  parseModpackProject,
  withModrinth,
  type AdminServer,
  type ModpackHit,
} from './modpacks';

const API = '/api/admin/extensions/nucards';

function notify(kind: 'success' | 'error', message: string): void {
  try {
    if (typeof toast?.[kind] === 'function') toast[kind](message);
  } catch {
    /* the page still works without the SDK's toaster */
  }
}

function describeError(error: unknown): string {
  const response = (error as { response?: { data?: { errors?: Array<{ detail?: string }> } } })?.response;
  const first = response?.data?.errors?.[0]?.detail;
  return typeof first === 'string' ? first : 'The Panel did not accept that change.';
}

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
      const { data } = await http.put<{ modpack: string | null; art: string | null }>(
        `${API}/servers/${server.uuid}`,
        patch
      );
      patchRow(server.uuid, { modpack: data.modpack, art: data.art });
      return true;
    } catch (cause) {
      notify('error', describeError(cause));
      return false;
    }
  };

  const clearField = async (server: AdminServer, field: 'modpack' | 'art') => {
    const patch = field === 'modpack' ? { modpack: null } : { art: null };
    if (await save(server, patch)) {
      notify('success', field === 'modpack' ? 'Modpack cleared.' : 'Background cleared.');
    }
  };

  const enableModrinth = async () => {
    setEnabling(true);
    try {
      await http.put(`${API}/preferences`, { artSource: withModrinth(resolveArtSources()) });
      setModrinthOn(true);
      notify('success', 'Modrinth artwork enabled. Reload the Panel to apply it.');
    } catch (cause) {
      notify('error', describeError(cause));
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
                <span className={server.modpack ? 'ncd-admin-value' : 'ncd-admin-muted'}>
                  {server.modpack ?? 'Automatic'}
                </span>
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
              notify('success', `${hit.title} saved for ${modpackFor.name}.`);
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
              notify('success', `Background saved for ${artFor.name}.`);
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
  const [hits, setHits] = useState<ModpackHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [failed, setFailed] = useState(false);
  const [picking, setPicking] = useState<string | null>(null);
  const [direct, setDirect] = useState('');
  const [directError, setDirectError] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const term = query.trim();
    if (!term) {
      setHits([]);
      setFailed(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      setSearching(true);
      setFailed(false);

      void fetch(modpackSearchUrl(term), { signal: controller.signal, headers: { Accept: 'application/json' } })
        .then((response) => (response.ok ? response.json() : Promise.reject(new Error('search failed'))))
        .then((body) => setHits(parseModpackHits(body)))
        .catch((cause) => {
          if ((cause as Error)?.name !== 'AbortError') {
            setHits([]);
            setFailed(true);
          }
        })
        .finally(() => setSearching(false));
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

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

      if (response.status === 404) {
        setDirectError(`No Modrinth modpack at \u201c${ref}\u201d.`);
        return;
      }
      if (!response.ok) {
        setDirectError('Modrinth did not answer. Try again.');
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
          ref={inputRef}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Pack name, e.g. Prominence II"
        />
      </label>

      <div className="ncd-admin-results">
        {searching && <p className="ncd-admin-muted">Searching…</p>}
        {!searching && failed && <p className="ncd-admin-error">Modrinth search is unavailable right now.</p>}
        {!searching && !failed && query.trim() === '' && (
          <p className="ncd-admin-muted">
            Type a pack name to search, or enter a slug or Modrinth URL below. Only modpack projects are searched.
          </p>
        )}
        {!searching && !failed && query.trim() !== '' && hits.length === 0 && (
          <p className="ncd-admin-muted">
            No modpack matched. Try fewer words, or enter its Modrinth slug or URL below.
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
                {hit.slug}
              </span>
            </span>
            <span className="ncd-admin-hit-cta">{picking === hit.id ? 'Saving…' : 'Use'}</span>
          </button>
        ))}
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
