import { definePterodactylExtension } from '@pterodactyl/sdk';
import QuickSwitcherSlot from './QuickSwitcherSlot';
import { filterServers, preserveSubRoute } from './routeUtils';
import { setNuNavConfig } from './settings';
import './styles.css';

export default definePterodactylExtension({
  setup: (context) => {
    setNuNavConfig(context?.config);
    console.info(`[${context.meta.id}] Loaded v${context.meta.version} — server switcher ready`);

    if (context.slots && typeof context.slots.register === 'function') {
      context.slots.register('nav.items.after', QuickSwitcherSlot);
    }
  },
});

export { QuickSwitcherSlot, filterServers, preserveSubRoute };
