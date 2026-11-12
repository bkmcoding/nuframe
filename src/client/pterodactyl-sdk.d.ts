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
    register: (id: string, importer: () => Promise<any>) => void;
  }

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

  export interface ExtensionSetupContext {
    meta: ExtensionMeta;
    config: ExtensionConfig;
    slots: ExtensionSlots;
    screens: ExtensionScreens;
    components: ExtensionComponents;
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
