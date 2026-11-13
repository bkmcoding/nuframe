import { definePterodactylExtension } from '@pterodactyl/sdk';
import ServerCard from './ServerCard';
import ModpacksScreen from './admin/ModpacksScreen';
import { setNuCardsConfig } from './theme';
import './styles.css';

export default definePterodactylExtension({
  setup(context) {
    const extId = context?.meta?.id || 'nucards';
    setNuCardsConfig(context?.config);

    if (context?.components && typeof context.components.replace === 'function') {
      context.components.replace('dashboard.serverCard', {
        load: () => Promise.resolve({ default: ServerCard }),
      });
    } else if (context?.slots && typeof context.slots.register === 'function') {
      try {
        context.slots.register('dashboard.serverCard', ServerCard);
      } catch (err) {
        console.warn(`[${extId}] Could not register slot:`, err);
      }
    } else {
      console.warn(`[${extId}] Neither components.replace nor slots.register is available on context:`, context);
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
