import { definePterodactylExtension } from '@pterodactyl/sdk';
import ServerCard from './ServerCard';
import './styles.css';

export default definePterodactylExtension({
  setup(context) {
    const extId = context?.meta?.id || 'nucards';
    console.info(`[${extId}] NuCards initialized with server egg banners and cards`);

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
  },
});

export { ServerCard };
