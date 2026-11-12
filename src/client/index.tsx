import { definePterodactylExtension } from '@pterodactyl/sdk';
import './styles.css';

export default definePterodactylExtension({
  setup({ meta, components }) {
    console.info(`[NuFrame] Loaded v${meta.version} - Modern frontend styling active.`);

    // Register component replacements for the dashboard server card and file manager details
    components.replace('dashboard.serverCard', {
      load: () => import('./ServerCard'),
    });

    components.replace('server.files.details', {
      load: () => import('./FileDetails'),
    });
  },
});
