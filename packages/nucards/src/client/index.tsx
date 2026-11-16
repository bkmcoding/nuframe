import { definePterodactylExtension } from '@pterodactyl/sdk';
import ServerCard from './ServerCard';
import ServerList from './ServerList';
import ModpacksScreen from './admin/ModpacksScreen';
import { setNuCardsConfig } from './theme';
import { installVisualStore } from './visuals/store';
import './styles.css';

export default definePterodactylExtension({
  setup(context) {
    const extId = context?.meta?.id || 'nucards';
    // Install before view registration: server pages and NuNav can then find
    // the same store even when no server list is mounted.
    installVisualStore();
    setNuCardsConfig(context?.config);

    // Current Panels expose views.override; older betas expose
    // components.replace. The latter is not part of the current SDK type, so
    // keep the compatibility probe local to this extension.
    const legacyComponents = (
      context as unknown as {
        components?: {
          replace?: (name: string, implementation: unknown) => void;
        };
      }
    ).components;

    if (context?.views && typeof context.views.override === 'function') {
      context.views.override('dashboard.serverCard', ServerCard);
      context.views.override('dashboard.serverList', ServerList);
    } else if (legacyComponents && typeof legacyComponents.replace === 'function') {
      legacyComponents.replace('dashboard.serverCard', {
        load: () => Promise.resolve({ default: ServerCard }),
      });
    } else {
      console.warn(`[${extId}] This Panel exposes neither views.override nor components.replace.`);
    }

    if (context?.screens && typeof context.screens.register === 'function') {
      // Static import on purpose: the entry must stay a single self-contained
      // file. A dynamic import here makes Rollup emit a hashed sibling chunk,
      // and the Panel only publishes ui.entry.
      context.screens.register('modpacks', () => Promise.resolve({ default: ModpacksScreen }));
    }

    console.info(`[${extId}] NuCards v2 initialized`);
  },
});

export { ServerCard };
