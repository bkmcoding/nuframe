import { useState } from 'react';
import { usePanelLocation } from '@pterodactyl/sdk';
import QuickSwitcher from './QuickSwitcher';
import { useServerList } from './useServerList';
import { resolveNuNavSettings } from './settings';

export default function QuickSwitcherSlot() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [settings] = useState(resolveNuNavSettings);
  const location = usePanelLocation();
  const { servers, loading, error, total, isLargeFleet, refetch } = useServerList(open, query);
  const browserSearch = typeof window === 'undefined' ? '' : `${window.location.search}${window.location.hash}`;

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) setQuery('');
  };

  return (
    <QuickSwitcher
      isOpen={open}
      onOpenChange={onOpenChange}
      servers={servers}
      loading={loading}
      error={error}
      total={total}
      isLargeFleet={isLargeFleet}
      onQueryChange={setQuery}
      onRetry={refetch}
      currentPath={`${location.pathname}${browserSearch}`}
      settings={settings}
    />
  );
}
