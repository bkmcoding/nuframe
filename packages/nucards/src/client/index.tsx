import { definePterodactylExtension } from '@pterodactyl/sdk';
import ServerCard from './ServerCard';
import './styles.css';

export default definePterodactylExtension({
  setup({ meta, components }) {
    console.info(`[${meta.id}] NuCards initialized with server egg banners and cards`);
    components.replace('dashboard.serverCard', {
      component: ServerCard,
      load: () => Promise.resolve({ default: ServerCard }),
    });
  },
});
