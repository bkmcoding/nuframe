import { definePterodactylExtension } from '@pterodactyl/sdk';
import TerminalWithLogs from './TerminalWithLogs';
import {
  buildDebugReport,
  classifyLine,
  filterLogLines,
  shouldDisplayLine,
} from './logEngine';
import { setNuConsoleConfig } from './settings';
import './styles.css';

export default definePterodactylExtension({
  setup: (context) => {
    setNuConsoleConfig(context?.config);
    console.info(`[${context.meta.id}] Loaded v${context.meta.version} — console log inspector ready`);

    if (context.views && typeof context.views.override === 'function') {
      context.views.override('server.terminal', TerminalWithLogs);
    }
  },
});

export {
  TerminalWithLogs,
  buildDebugReport,
  classifyLine,
  filterLogLines,
  shouldDisplayLine,
};
