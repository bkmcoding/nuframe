// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import QuickSwitcher from '../src/client/QuickSwitcher';
import { DEFAULT_NU_NAV_SETTINGS } from '../src/client/settings';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const atlas = {
  uuid: '11111111-1111-4111-8111-111111111111',
  identifier: 'atlas001',
  name: 'Atlas SMP',
  status: 'running',
};

function keydown(target: EventTarget, init: KeyboardEventInit): void {
  target.dispatchEvent(
    new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
  );
}

const settings = { ...DEFAULT_NU_NAV_SETTINGS, shortcut: 'ctrl+k' };

describe('QuickSwitcher keyboard guards', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    document.body.innerHTML = '';
  });

  it('ignores Enter while an IME composition is active', async () => {
    const onSelectServer = vi.fn();

    await act(async () => {
      root.render(
        <QuickSwitcher
          isOpen
          servers={[atlas]}
          onSelectServer={onSelectServer}
          onOpenChange={() => {}}
          showTrigger={false}
        />
      );
    });

    const input = document.querySelector<HTMLInputElement>('input[role="combobox"]');
    expect(input).not.toBeNull();
    input!.focus();

    await act(async () => {
      keydown(input!, { key: 'Enter', isComposing: true });
    });
    expect(onSelectServer).not.toHaveBeenCalled();

    await act(async () => {
      keydown(input!, { key: 'Enter' });
    });
    expect(onSelectServer).toHaveBeenCalledTimes(1);
    expect(onSelectServer).toHaveBeenCalledWith(
      expect.objectContaining({ identifier: 'atlas001' })
    );
  });

  it('ignores repeated shortcut keydowns', async () => {
    await act(async () => {
      root.render(
        <QuickSwitcher servers={[]} showTrigger={false} settings={settings} />
      );
    });

    await act(async () => {
      keydown(document.body, { key: 'k', ctrlKey: true, repeat: true });
    });
    expect(document.querySelector('[role="dialog"]')).toBeNull();

    await act(async () => {
      keydown(document.body, { key: 'k', ctrlKey: true });
    });
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  });

  it('does not fire while an input, textarea, contenteditable or terminal has focus', async () => {
    await act(async () => {
      root.render(
        <QuickSwitcher servers={[]} showTrigger={false} settings={settings} />
      );
    });

    const input = document.createElement('input');
    const textarea = document.createElement('textarea');
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    const terminal = document.createElement('div');
    terminal.className = 'bg-terminal';
    const canvas = document.createElement('canvas');
    canvas.tabIndex = 0;
    terminal.append(canvas);
    document.body.append(input, textarea, editable, terminal);

    for (const target of [input, textarea, editable, canvas]) {
      target.focus();
      await act(async () => {
        keydown(target, { key: 'k', ctrlKey: true });
      });
      expect(document.querySelector('[role="dialog"]')).toBeNull();
    }

    // The same event on a non-editable target still opens the palette.
    await act(async () => {
      keydown(document.body, { key: 'k', ctrlKey: true });
    });
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  });
});
