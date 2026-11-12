import { definePterodactylExtension } from '@pterodactyl/sdk';
import './styles.css';

export default definePterodactylExtension({
  setup({ meta }) {
    console.info(`[NuFrame] Loaded v${meta.version} - Modern frontend styling & design tokens active.`);
  },
});
