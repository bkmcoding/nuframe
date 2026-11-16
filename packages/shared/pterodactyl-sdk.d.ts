declare module '@pterodactyl/sdk' {
  import type React from 'react';

  export interface ExtensionMeta {
    id: string;
    version?: string;
  }

  export type ExtensionConfigValue =
    | string
    | number
    | boolean
    | null
    | readonly ExtensionConfigValue[]
    | { readonly [key: string]: ExtensionConfigValue };

  export interface ExtensionConfig {
    readonly [key: string]: ExtensionConfigValue;
  }

  export interface ExtensionSlots {
    register: (name: string, component: React.ComponentType<any>) => void;
  }

  export interface ExtensionScreens {
    register: (
      id: string,
      importer: () => Promise<{ default: React.ComponentType<any> }>,
      options?: Record<string, unknown>
    ) => void;
  }

  export interface ExtensionViews {
    override: (
      name: string,
      layer:
        | React.ComponentType<any>
        | { load: () => Promise<{ default: React.ComponentType<any> }> }
    ) => void;
  }

  export interface ExtensionSetupContext {
    meta: ExtensionMeta;
    config: ExtensionConfig;
    slots: ExtensionSlots;
    screens: ExtensionScreens;
    views: ExtensionViews;
  }

  export interface ExtensionDefinition {
    setup(context: ExtensionSetupContext): void;
  }

  export function definePterodactylExtension(
    definition: ExtensionDefinition
  ): ExtensionDefinition;

  export interface HttpResponse<T> {
    data: T;
  }

  // The Panel's `http` is its Axios instance. This local subset keeps the
  // extension API typed without taking a dependency on Axios itself.
  export interface ExtensionHttp {
    get: <T = any>(
      url: string,
      config?: Record<string, unknown>
    ) => Promise<HttpResponse<T>>;
    post: <T = any>(
      url: string,
      data?: unknown,
      config?: Record<string, unknown>
    ) => Promise<HttpResponse<T>>;
    put: <T = any>(
      url: string,
      data?: unknown,
      config?: Record<string, unknown>
    ) => Promise<HttpResponse<T>>;
    delete: <T = any>(
      url: string,
      config?: Record<string, unknown>
    ) => Promise<HttpResponse<T>>;
  }

  export const http: ExtensionHttp;
  export function httpErrorToHuman(error: unknown): string;

  export const toast: {
    success: (message: string) => void;
    error: (message: string) => void;
  };

  export type PanelSearch = Record<
    string,
    ExtensionConfigValue | undefined
  >;

  export interface CorePanelDestination {
    to: string;
    search?: PanelSearch;
    hash?: string;
    replace?: boolean;
    params?: Record<string, string>;
  }

  export interface ExtensionPanelDestination {
    extension: string;
    screen: string;
    params?: Record<string, string>;
    search?: PanelSearch;
    hash?: string;
    replace?: boolean;
  }

  export type PanelDestination =
    | CorePanelDestination
    | ExtensionPanelDestination;

  export interface PanelLinkProps
    extends Omit<React.ComponentPropsWithoutRef<'a'>, 'href'> {
    destination: PanelDestination;
    exact?: boolean;
    includeSearch?: boolean;
  }

  export function PanelLink(props: PanelLinkProps): React.ReactElement;

  export interface RouteSlotData {
    pathname: string;
    search: unknown;
    params: Record<string, string>;
  }

  export function usePanelLocation(): RouteSlotData;

  export interface SdkUser {
    uuid: string;
    username: string;
    email: string;
    language: string;
    rootAdmin: boolean;
    avatar?: string | null;
    useTotp: boolean;
    createdAt: Date;
    updatedAt: Date;
    id?: number;
    firstName?: string;
    lastName?: string;
    externalId?: string | null;
  }

  export interface SdkServer {
    object: string;
    attributes: {
      uuid: string;
      identifier: string;
      name: string;
      description?: string | null;
      node?: string;
      status?:
        | 'installing'
        | 'install_failed'
        | 'reinstall_failed'
        | 'suspended'
        | 'restoring_backup'
        | null;
      is_suspended?: boolean;
      is_installing?: boolean;
      is_transferring?: boolean;
      egg_tags?: string[];
      server_owner?: boolean;
      limits?: {
        memory: number;
        swap: number;
        disk: number;
        io: number;
        cpu: number;
        threads: string | null;
        oom_disabled: boolean;
      };
      [key: string]: unknown;
    };
    meta?: {
      is_server_owner: boolean;
      user_permissions: string[];
    };
  }

  export function useCurrentServer<TData = SdkServer>(
    select?: (server: SdkServer) => TData
  ): TData | undefined;

  export function useCurrentUser(): SdkUser;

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
    event: string | typeof SocketEvent[keyof typeof SocketEvent],
    callback: (data: string) => void | Promise<void>
  ): void;

  export function useServerPermission(
    permission: string | string[],
    matchAny?: boolean
  ): boolean;

  export interface ServerListItem {
    readonly identifier: string;
    readonly uuid: string;
    readonly name: string;
    readonly server: SdkServer;
  }

  export interface ServerListModel {
    readonly servers: readonly ServerListItem[];
    readonly totals: {
      readonly servers: number;
      readonly runningOnPage: number;
      readonly offlineOnPage: number;
    };
    readonly loading: boolean;
    readonly pagination: {
      readonly total: number;
      readonly count: number;
      readonly perPage: number;
      readonly currentPage: number;
      readonly totalPages: number;
    } | null;
    readonly scope: 'mine' | 'others';
    readonly canViewOthers: boolean;
    readonly canCreateServers: boolean;
    readonly actions: {
      readonly setPage: (page: number) => void;
      readonly setScope: (scope: 'mine' | 'others') => void;
    };
  }

  // Generic UI primitives exposed by the Panel's import map. These names and
  // props are part of the host SDK; extension-specific view models stay out.
  type UiTone =
    | 'neutral'
    | 'success'
    | 'warning'
    | 'danger'
    | 'info'
    | 'accent';

  export interface AlertProps {
    type: 'success' | 'info' | 'warning' | 'danger';
    title?: React.ReactNode;
    className?: string;
    children: React.ReactNode;
  }

  export const Alert: React.ComponentType<AlertProps>;

  export interface BadgeProps
    extends React.HTMLAttributes<HTMLSpanElement> {
    tone?: UiTone;
    size?: 'sm' | 'md';
    variant?: 'solid' | 'soft';
  }

  export const Badge: React.ComponentType<BadgeProps>;

  export interface ButtonProps
    extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    isLoading?: boolean;
    size?: 'xsmall' | 'small' | 'large' | 'xlarge';
    color?: 'green' | 'red' | 'orange' | 'primary' | 'grey';
    isSecondary?: boolean;
  }

  interface ButtonComponent extends React.FC<ButtonProps> {
    Text: React.FC<ButtonProps>;
    Danger: React.FC<ButtonProps>;
  }

  export const Button: ButtonComponent;

  export interface CardProps {
    title?: React.ReactNode;
    icon?: React.ComponentType<{ className?: string }>;
    actions?: React.ReactNode;
    loading?: boolean;
    className?: string;
    bodyClassName?: string;
    children?: React.ReactNode;
  }

  export const Card: React.ComponentType<CardProps>;
  export const Input: React.ComponentType<
    React.InputHTMLAttributes<HTMLInputElement>
  >;

  interface SelectOption {
    value: string | number;
    label: React.ReactNode;
    textLabel?: string;
    disabled?: boolean;
  }

  export interface SelectProps {
    id?: string;
    options?: SelectOption[];
    groups?: Array<{
      id?: string | number;
      label: string;
      options: SelectOption[];
    }>;
    value?: string | number | null;
    onChange?: (value: string | number) => void;
    disabled?: boolean;
    placeholder?: string;
    searchPlaceholder?: string;
    emptyMessage?: string;
    hasError?: boolean;
    multiple?: boolean;
  }

  export const Select: React.ComponentType<SelectProps>;

  export interface SpinnerProps {
    size?: 'small' | 'base' | 'large';
    centered?: boolean;
    isBlue?: boolean;
    children?: React.ReactNode;
  }

  export const Spinner: React.ComponentType<SpinnerProps>;

  export interface StatProps
    extends Omit<React.HTMLAttributes<HTMLDivElement>, 'children'> {
    label: string;
    value: React.ReactNode;
    limit?: React.ReactNode;
    icon?: React.ComponentType<{ className?: string }>;
    meter?: number | null;
    tone?: UiTone;
    variant?: 'tile' | 'inline';
    unavailable?: boolean;
  }

  export const Stat: React.ComponentType<StatProps>;

  export interface SwitchProps {
    checked: boolean;
    onChange: (checked: boolean) => void;
    disabled?: boolean;
    id?: string;
    name?: string;
    label?: string;
    description?: string;
    controlPosition?: 'start' | 'end';
    className?: string;
    'aria-label'?: string;
    'aria-labelledby'?: string;
  }

  export const Switch: React.ComponentType<SwitchProps>;

  export interface NamedIconProps
    extends Omit<React.ComponentPropsWithoutRef<'svg'>, 'name'> {
    name: string;
    fallback?: React.ComponentType<{ className?: string }>;
  }

  export const NamedIcon: React.ComponentType<NamedIconProps>;

  export interface PageContentBlockProps {
    title?: string;
    className?: string;
    children?: React.ReactNode;
  }

  export const PageContentBlock: React.ComponentType<PageContentBlockProps>;

  export interface PageHeadingProps {
    title: React.ReactNode;
    description?: React.ReactNode;
    actions?: React.ReactNode;
    className?: string;
  }

  export const PageHeading: React.ComponentType<PageHeadingProps>;

  export interface DialogProps {
    open: boolean;
    onClose: () => void;
    title?: React.ReactNode;
    description?: React.ReactNode;
    hideCloseIcon?: boolean;
    preventExternalClose?: boolean;
    children?: React.ReactNode;
  }

  interface DialogConfirmProps extends Omit<DialogProps, 'children'> {
    children?: React.ReactNode;
    confirm?: string;
    pending?: boolean;
    onConfirmed: (event: React.MouseEvent<HTMLButtonElement>) => void;
  }

  export type DialogComponent = React.ComponentType<DialogProps> & {
    Footer: React.ComponentType<{ children: React.ReactNode }>;
    Confirm: React.ComponentType<DialogConfirmProps>;
  };

  export const Dialog: DialogComponent;
}

declare module '*.css' {
  const content: Record<string, string>;
  export default content;
}
