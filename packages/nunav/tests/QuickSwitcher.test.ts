import { describe, it, expect } from 'vitest';
import { QuickSwitcher } from '../src/client/QuickSwitcher';

describe('QuickSwitcher component', () => {
  it('exports QuickSwitcher function component', () => {
    expect(typeof QuickSwitcher).toBe('function');
  });
});
