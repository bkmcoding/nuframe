declare module '@pterodactyl/sdk' {
  import type React from 'react';

  export interface ExtensionMeta {
    id: string;
    name: string;
    version: string;
  }

  export type ExtensionConfig = Record<string, unknown>;

  export interface ExtensionSlots {
    register: (name: string, component: React.ComponentType<any>) => void;
  }

  export interface ExtensionScreens {
    register: (id: string, importer: () => Promise<{ default: React.ComponentType<any> }>) => void;
  }

  export interface ScreenComponentProps {
    pathname?: string;
    search?: string;
    params?: Record<string, string>;
  }

  export interface HttpResponse<T> {
    data: T;
  }

  export interface ExtensionHttp {
    get: <T = any>(url: string, config?: Record<string, unknown>) => Promise<HttpResponse<T>>;
    post: <T = any>(url: string, data?: unknown, config?: Record<string, unknown>) => Promise<HttpResponse<T>>;
    put: <T = any>(url: string, data?: unknown, config?: Record<string, unknown>) => Promise<HttpResponse<T>>;
  }

  export const http: ExtensionHttp;

  export function httpErrorToHuman(error: unknown): string;

  export const toast: {
    success: (message: string) => void;
    error: (message: string) => void;
  };

  export type ServerCardModel = {
    uuid: string;
    name: string;
    description?: string;
    node: string;
    ip?: string;
    port?: number;
    status?: 'running' | 'starting' | 'stopping' | 'offline';
    [key: string]: any;
  };

  export type FileDetailsModel = {
    name: string;
    size: number;
    isEditable: boolean;
    isFile: boolean;
    isSymlink: boolean;
    mimetype: string;
    createdAt: string;
    modifiedAt: string;
    [key: string]: any;
  };

  export type ReplacementModels = {
    'dashboard.serverCard': ServerCardModel;
    'server.files.details': FileDetailsModel;
    'server.files.editor': any;
    'server.files.manager': any;
  };

  export type ComponentPartProps<T extends keyof ReplacementModels> = {
    model: ReplacementModels[T];
  };

  export type ReplacementProps<T extends keyof ReplacementModels> = {
    model: ReplacementModels[T];
    Default: React.ComponentType<{
      className?: string;
      parts?: Record<string, React.ComponentType<{ model: ReplacementModels[T] }>>;
    }>;
    parts: Record<string, React.ComponentType<{ model: ReplacementModels[T] }>>;
  };

  export interface ExtensionComponents {
    replace: <T extends keyof ReplacementModels>(
      name: T,
      implementation: {
        load?: () => Promise<{ default: React.ComponentType<ReplacementProps<T>> }>;
        component?: React.ComponentType<ReplacementProps<T>>;
      }
    ) => void;
  }

  export interface ExtensionColumns {
    register: (table: string, definition: { id: string; label: string; component: React.ComponentType<any> }) => void;
  }

  export interface ExtensionViews {
    override: (
      name: string,
      layer: React.ComponentType<any> | { load: () => Promise<{ default: React.ComponentType<any> }> }
    ) => void;
  }

  export interface ServerListItem {
    uuid: string;
    identifier: string;
    name: string;
    [key: string]: any;
    server: { attributes: Record<string, any> };
  }

  export interface ServerListModel {
    servers: ServerListItem[];
    loading: boolean;
    pagination: {
      total: number;
      count: number;
      perPage: number;
      currentPage: number;
      totalPages: number;
    } | null;
    totals?: { servers: number; runningOnPage: number; offlineOnPage: number };
    scope: 'mine' | 'others';
    canViewOthers: boolean;
    canCreateServers: boolean;
    actions: {
      setPage: (page: number) => void;
      setScope: (scope: 'mine' | 'others') => void;
    };
  }

  export interface PanelLinkProps {
    destination: { to: string; params?: Record<string, string> };
    className?: string;
    'aria-label'?: string;
    children?: React.ReactNode;
  }

  export function PanelLink(props: PanelLinkProps): React.ReactElement;

  export interface PanelLocation {
    pathname: string;
    params?: Record<string, string>;
    /** The panel returns parsed search values, not a query string. */
    search?: Record<string, unknown>;
    hash?: string;
  }

  export function usePanelLocation(): PanelLocation;

  export function useCurrentServer<T = Server>(
    select?: (server: Server) => T
  ): T | undefined;

  export const SocketEvent: {
    readonly CONSOLE_OUTPUT: 'console output';
    readonly STATUS: 'status';
    readonly STATS: 'stats';
    readonly DAEMON_MESSAGE: 'daemon message';
    readonly DAEMON_ERROR: 'daemon error';
    readonly INSTALL_OUTPUT: 'install output';
    readonly INSTALL_STARTED: 'install started';
    readonly INSTALL_COMPLETED: 'install completed';
    readonly TRANSFER_LOGS: 'transfer logs';
    readonly TRANSFER_STATUS: 'transfer status';
    readonly BACKUP_COMPLETED: 'backup completed';
    readonly BACKUP_RESTORE_COMPLETED: 'backup restore completed';
    readonly [key: string]: string;
  };

  export function useServerWebsocketEvent(
    event: string,
    callback: (data: string) => void
  ): void;

  export function useServerPermission(permission: string, matchAny?: boolean): boolean;

  export type ServerRunState = 'running' | 'starting' | 'stopping' | 'offline';

  export interface ServerAllocationAttributes {
    ip: string;
    ip_alias?: string | null;
    port: number;
    is_default?: boolean;
  }

  export interface ServerRelationships {
    allocations?: { data?: Array<{ attributes: ServerAllocationAttributes }> } | null;
  }

  export interface ServerAttributes {
    uuid: string;
    identifier: string;
    name: string;
    description?: string | null;
    node?: string;
    status?: 'installing' | 'install_failed' | 'reinstall_failed' | 'suspended' | 'restoring_backup' | null;
    is_suspended?: boolean;
    is_installing?: boolean;
    is_transferring?: boolean;
    egg_tags?: string[];
    relationships?: ServerRelationships;
  }

  export interface Server {
    attributes: ServerAttributes;
  }

  export interface ServerLayoutModel {
    name: string;
    identifier: string;
    uuid: string;
    internalId: number;
    state: ServerRunState | null;
    server: Server;
    [key: string]: unknown;
  }

  export interface ServerLayoutViewProps {
    model: ServerLayoutModel;
    Default: React.ComponentType<{
      model?: ServerLayoutModel;
      className?: string;
      children?: React.ReactNode;
    }>;
    className?: string;
    children?: React.ReactNode;
  }

  export interface ExtensionSetupContext {
    meta: ExtensionMeta;
    config: ExtensionConfig;
    slots: ExtensionSlots;
    screens: ExtensionScreens;
    components?: ExtensionComponents;
    views?: ExtensionViews;
    columns: ExtensionColumns;
  }

  export interface ExtensionDefinition {
    setup: (context: ExtensionSetupContext) => void;
  }

  export function definePterodactylExtension(definition: ExtensionDefinition): ExtensionDefinition;
}

declare module '*.css' {
  const content: Record<string, string>;
  export default content;
}
