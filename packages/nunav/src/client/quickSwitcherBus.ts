export const QUICK_SWITCHER_OPEN_EVENT = 'nunav:open';

/** Ask the mounted NuNav palette to open without coupling the header to it. */
export function openQuickSwitcher(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(QUICK_SWITCHER_OPEN_EVENT));
  }
}
