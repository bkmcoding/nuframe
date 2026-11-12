import { definePterodactylExtension } from '@pterodactyl/sdk';
import ConsoleToolbar from './ConsoleToolbar';
import { classifyLine, shouldDisplayLine } from './filterEngine';
import './styles.css';

export default definePterodactylExtension({
  setup: (context) => {
    context.slots.register('server.console.before', ConsoleToolbar);
  },
});

export { ConsoleToolbar, classifyLine, shouldDisplayLine };
