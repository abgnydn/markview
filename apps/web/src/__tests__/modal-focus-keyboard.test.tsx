// @vitest-environment jsdom
// SPDX-License-Identifier: Apache-2.0

import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { CommandPalette } from '@/components/viewer/command-palette';
import { SearchDialog } from '@/components/viewer/search-dialog';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function pressTab(shiftKey = false) {
  window.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true }),
  );
}

function ConfirmHarness({ onConfirm }: { onConfirm: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button id="open-confirm" onClick={() => setOpen(true)}>open</button>
      <ConfirmDialog
        isOpen={open}
        title="Delete file?"
        description="This cannot be undone."
        onConfirm={() => { onConfirm(); setOpen(false); }}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}

describe('ConfirmDialog keyboard and focus', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    document.body.innerHTML = '';
  });

  it('never confirms when Enter is pressed on the focused Cancel button', async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    await act(async () => {
      root.render(
        <ConfirmDialog isOpen title="Delete?" description="d" onConfirm={onConfirm} onCancel={onCancel} />,
      );
    });
    const cancel = container.querySelector<HTMLButtonElement>('.mv-confirm-cancel')!;
    cancel.focus();
    await act(async () => {
      cancel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    });
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('keeps Tab inside the dialog, cancels on Escape, and returns focus to its trigger', async () => {
    const onConfirm = vi.fn();
    await act(async () => { root.render(<ConfirmHarness onConfirm={onConfirm} />); });
    const opener = container.querySelector<HTMLButtonElement>('#open-confirm')!;
    opener.focus();
    await act(async () => { opener.click(); });

    const cancel = container.querySelector<HTMLButtonElement>('.mv-confirm-cancel')!;
    const confirm = container.querySelector<HTMLButtonElement>('.mv-confirm-confirm')!;
    // autoFocus lands on Confirm; the trap leaves an in-dialog focus alone.
    expect(document.activeElement).toBe(confirm);

    await act(async () => { pressTab(); });
    expect(document.activeElement).toBe(cancel);
    await act(async () => { pressTab(true); });
    expect(document.activeElement).toBe(confirm);

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
    expect(container.querySelector('.mv-confirm-card')).toBeNull();
    expect(onConfirm).not.toHaveBeenCalled();
    // useFocusReturn restores the trigger that opened the dialog.
    expect(document.activeElement).toBe(opener);
  });
});

describe('CommandPalette and SearchDialog focus containment', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    document.body.innerHTML = '';
  });

  it('moves focus into the command palette on open and keeps Tab inside it', async () => {
    await act(async () => { root.render(<CommandPalette />); });
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', ctrlKey: true, bubbles: true, cancelable: true }));
    });
    const palette = container.querySelector<HTMLDivElement>('.mv-palette')!;
    expect(palette).not.toBeNull();
    const input = palette.querySelector<HTMLInputElement>('.mv-palette-input')!;
    expect(document.activeElement).toBe(input);

    // Focus lost to <body> is pulled back in on the next Tab.
    input.blur();
    expect(document.activeElement).toBe(document.body);
    await act(async () => { pressTab(); });
    expect(document.activeElement).toBe(input);
  });

  it('renders SearchDialog as a labelled modal that takes focus and wraps Tab', async () => {
    await act(async () => { root.render(<SearchDialog />); });
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }));
    });
    const dialog = container.querySelector<HTMLDivElement>('.search-dialog')!;
    expect(dialog).not.toBeNull();
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-label')).toBe('Search');
    const input = dialog.querySelector<HTMLInputElement>('.search-input')!;
    expect(input.getAttribute('aria-label')).toBe('Search documents');
    expect(document.activeElement).toBe(input);

    const modeButtons = dialog.querySelectorAll<HTMLButtonElement>('.search-mode-btn');
    const last = modeButtons[modeButtons.length - 1]!;
    last.focus();
    await act(async () => { pressTab(); });
    expect(document.activeElement).toBe(input);

    input.focus();
    await act(async () => { pressTab(true); });
    expect(document.activeElement).toBe(last);
  });
});
