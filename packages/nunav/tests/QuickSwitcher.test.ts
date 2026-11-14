import { describe, it, expect } from 'vitest';
import QuickSwitcher, {
  QuickSwitcher as NamedQuickSwitcher,
  quickSwitcherEmptyState,
  resolveServerDestination,
  serverCountLabel,
} from '../src/client/QuickSwitcher';

describe('QuickSwitcher component', () => {
  it('exports the palette as its default and named component', () => {
    expect(typeof NamedQuickSwitcher).toBe('function');
    expect(QuickSwitcher).toBe(NamedQuickSwitcher);
  });

  it('uses singular count labels', () => {
    expect(serverCountLabel(1, 1, 'rust')).toBe('1 server');
    expect(serverCountLabel(3, 3, '')).toBe('3 servers');
    expect(serverCountLabel(100, 140, '')).toBe('100 of 140 servers');
    expect(serverCountLabel(2, 140, 'rust')).toBe('2 of 140 servers');
    expect(serverCountLabel(2, 2, 'rust')).toBe('2 servers');
  });

  it('distinguishes an empty fleet from a search with no matches', () => {
    expect(quickSwitcherEmptyState(false, '')).toEqual({
      title: 'No servers available',
      detail: 'Your panel account does not have access to any servers yet.',
    });
    expect(quickSwitcherEmptyState(false, 'atlas')).toEqual({
      title: 'No matching servers',
      detail: 'No accessible server matches this search.',
    });
    expect(quickSwitcherEmptyState(true, 'atlas')).toEqual({
      title: 'No matching servers',
      detail: 'Try another name, node, or address.',
    });
    expect(quickSwitcherEmptyState(true, '', 2)).toEqual({
      title: 'All servers are hidden',
      detail: '2 offline servers are hidden by the “Show offline servers” setting.',
    });
    expect(quickSwitcherEmptyState(true, 'atlas', 1)).toEqual({
      title: 'No matching online servers',
      detail: '1 offline server is hidden by the “Show offline servers” setting.',
    });
  });

  it('keeps the current sub-route when choosing another server', () => {
    expect(
      resolveServerDestination('/server/atlas001/files/edit?path=server.properties', {
        uuid: '22222222-2222-4222-8222-222222222222',
        identifier: 'rust002',
        name: 'Rust',
      })
    ).toBe('/server/rust002/files/edit?path=server.properties');
  });
});
