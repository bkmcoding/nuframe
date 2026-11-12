import { definePterodactylExtension } from '@pterodactyl/sdk';
import QuickSwitcher from './QuickSwitcher';
import { preserveSubRoute, filterServers } from './routeUtils';
import './styles.css';

export default definePterodactylExtension({
  setup: (context) => {
    console.info(`[${context.meta.id}] Loaded v${context.meta.version} - QuickSwitcher active (Cmd+K)`);

    if (context.slots && typeof context.slots.register === 'function') {
      context.slots.register('global.header.quickswitcher', QuickSwitcher);
      context.slots.register('navigation.quickswitcher', QuickSwitcher);
    }
  },
});

export { QuickSwitcher, preserveSubRoute, filterServers };
