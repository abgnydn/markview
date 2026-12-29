// SPDX-License-Identifier: Apache-2.0

import { test, expect } from './fixtures';
import { openWithFiles, revealSidebar } from './helpers';

// Full collab flow with two real pages. Both pages live in the same browser
// context, so y-webrtc's encrypted BroadcastChannel path carries the sync
// between them — no signaling server or live WebRTC needed for the test.
test.describe('collab guest editing', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('guest joins a share link, browses shared files, and edits live with the host', async ({ context, page }) => {
    test.setTimeout(180_000);

    await openWithFiles(page, [
      { name: 'intro.md', content: '# Intro\n\nHost original text.\n\nSee [[notes]].\n\nOr [open notes](notes.md).' },
      { name: 'notes.md', content: '# Notes\n\nSecond shared file.\n\nSee [[intro]].\n\nOr [open intro](intro.md).' },
    ]);

    // Host switches to notes.md before sharing — the guest should land on
    // whatever file the host is on, not the first one in the workspace.
    await revealSidebar(page);
    await page.locator('.sidebar-item', { hasText: 'notes' }).click();
    await expect(page.locator('.markdown-content').first()).toContainText('Second shared file.', { timeout: 15_000 });
    // The host's local right rail resolves backlinks from its local files —
    // intro links to [[notes]]. (Guests must NOT get this local-only panel;
    // see the guest assertion below.)
    await expect(page.locator('.viewer-right-rail .related-notes-header', { hasText: 'Linked from' })).toContainText('Linked from (1)', { timeout: 15_000 });

    // Host starts sharing from the sidebar Share button.
    await page.locator('.collab-share-btn').click();
    await page.locator('.collab-btn-primary').click();
    const urlBox = page.locator('.collab-share-url');
    await expect(urlBox).toBeVisible({ timeout: 20_000 });
    const shareUrl = (await urlBox.textContent())!.trim();
    expect(shareUrl).toContain('?room=');
    expect(shareUrl).toContain('#k=');
    await page.keyboard.press('Escape');

    // Guest opens the link in a second page of the same browser context.
    const guest = await context.newPage();
    await guest.goto(shareUrl);
    await expect(guest.locator('.collab-dialog')).toBeVisible({ timeout: 20_000 });
    await guest.locator('.collab-input').fill('Guest');
    await guest.locator('.collab-btn-primary').click();

    // Host gets a presence cue that someone joined.
    await expect(page.locator('.mv-saved-whisper')).toContainText('Guest joined the session', { timeout: 20_000 });

    // Guest lands on the host's current file (notes.md), with the shared
    // title + file list in the sidebar.
    await expect(guest.locator('.viewer-layout')).toBeVisible({ timeout: 30_000 });
    await expect(guest.locator('.markdown-content').first()).toContainText('Second shared file.', { timeout: 30_000 });
    // The guest page shares this context's IndexedDB, so its local workspace
    // is the host's intro/notes set (notes.md links [[intro]] → the local
    // right rail would show "Linked from (1)" for the local intro.md). In
    // guest mode the local-only panels must stay hidden: they describe local
    // files, not the shared doc on screen.
    await expect(guest.locator('.viewer-right-rail')).toHaveCount(1);
    await expect(guest.locator('.viewer-right-rail .related-notes')).toHaveCount(0);

    // A guest dropping a .md file gets no "add to workspace" overlay and
    // no silent local-workspace import — the host owns the shared files.
    await guest.evaluate(() => {
      const dt = new DataTransfer();
      dt.items.add(new File(['# Dropped'], 'dropped.md', { type: 'text/markdown' }));
      document.querySelector('.app')!.dispatchEvent(
        new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true }),
      );
    });
    await expect(guest.locator('.viewer-drop-overlay')).toHaveCount(0);
    await guest.evaluate(() => {
      const dt = new DataTransfer();
      dt.items.add(new File(['# Dropped'], 'dropped.md', { type: 'text/markdown' }));
      document.querySelector('.app')!.dispatchEvent(
        new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }),
      );
    });
    await expect(guest.locator('.mv-saved-whisper')).toContainText('shared session', { timeout: 10_000 });
    await expect(guest.locator('.sidebar-nav')).not.toContainText('dropped');
    await revealSidebar(guest);
    await expect(guest.locator('.sidebar-title')).toHaveText('intro');
    await expect(guest.locator('.sidebar-nav')).toContainText('notes');

    // Internal markdown link inside the shared doc ([open intro](intro.md)):
    // must navigate the shared viewer — the local workspace handler would
    // call the guest's local setActiveFile and leave the shared view on
    // notes.md unchanged.
    await guest.locator('.markdown-content a', { hasText: 'open intro' }).click();
    await expect(guest.locator('.markdown-content').first()).toContainText('Host original text.', { timeout: 15_000 });

    // Guest switches back to notes via the sidebar, then to intro again
    // (the guest sidebar used to be invisible without a local workspace).
    await revealSidebar(guest);
    await guest.locator('.sidebar-item', { hasText: 'notes' }).click();
    await expect(guest.locator('.markdown-content').first()).toContainText('Second shared file.', { timeout: 15_000 });
    await guest.locator('.sidebar-item', { hasText: 'intro' }).click();
    await expect(guest.locator('.markdown-content').first()).toContainText('Host original text.', { timeout: 15_000 });

    // Arrow keys step through the SHARED file list for a guest — local
    // workspace navigation would leave the shared view unchanged.
    await guest.keyboard.press('ArrowDown');
    await expect(guest.locator('.markdown-content').first()).toContainText('Second shared file.', { timeout: 15_000 });
    await guest.keyboard.press('ArrowUp');
    await expect(guest.locator('.markdown-content').first()).toContainText('Host original text.', { timeout: 15_000 });

    // Guest presentation mode renders the shared doc, and its deck follows
    // the guest's shared file — switching files must not leave a stale
    // previous-file deck (regression guard for the guest content-key fix).
    await guest.hover('.zen-zone-top');
    await guest.locator('button[title="Presentation mode (P)"]').click();
    await expect(guest.locator('.presentation-overlay')).toBeVisible({ timeout: 15_000 });
    await expect(guest.locator('.presentation-stage .presentation-slide').first()).toContainText('Host original text.', { timeout: 15_000 });
    await guest.keyboard.press('Escape');
    await expect(guest.locator('.presentation-overlay')).toHaveCount(0, { timeout: 10_000 });

    await revealSidebar(guest);
    await guest.locator('.sidebar-item', { hasText: 'notes' }).click();
    await expect(guest.locator('.markdown-content').first()).toContainText('Second shared file.', { timeout: 15_000 });
    await guest.hover('.zen-zone-top');
    await guest.locator('button[title="Presentation mode (P)"]').click();
    await expect(guest.locator('.presentation-overlay')).toBeVisible({ timeout: 15_000 });
    await expect(guest.locator('.presentation-stage .presentation-slide').first()).toContainText('Second shared file.', { timeout: 15_000 });
    await expect(guest.locator('.presentation-stage .presentation-slide').first()).not.toContainText('Host original text.');
    await guest.keyboard.press('Escape');
    await expect(guest.locator('.presentation-overlay')).toHaveCount(0, { timeout: 10_000 });
    await revealSidebar(guest);
    await guest.locator('.sidebar-item', { hasText: 'intro' }).click();
    await expect(guest.locator('.markdown-content').first()).toContainText('Host original text.', { timeout: 15_000 });

    // Follow-host: the host is on notes.md, but the guest stays on its
    // manual pick until "Follow host" is enabled from the ShareStatus card.
    // Enabling jumps to the host's current file, then tracks the host's
    // next switch.
    await guest.locator('.collab-status-pill').click();
    await guest.locator('.collab-status-follow').click();
    await expect(guest.locator('.collab-status-follow')).toHaveAttribute('aria-pressed', 'true');
    await expect(guest.locator('.markdown-content').first()).toContainText('Second shared file.', { timeout: 15_000 });
    await revealSidebar(page);
    await page.locator('.sidebar-item', { hasText: 'intro' }).click();
    await expect(guest.locator('.markdown-content').first()).toContainText('Host original text.', { timeout: 15_000 });

    // Escape collapses the guest's card (focus returns to the pill).
    await guest.keyboard.press('Escape');
    await expect(guest.locator('.collab-status-card')).toHaveCount(0, { timeout: 10_000 });
    // The collapsed pill keeps a visible cue that the guest follows the
    // host's file.
    await expect(guest.locator('.collab-status-pill .collab-status-following')).toHaveCount(1);

    // Host adds a file mid-session: the guest's sidebar picks it up live
    // (reconcileHostWorkspace seeds its Y.Text) and the guest can open it.
    await page.locator('input[type="file"]').first().setInputFiles({
      name: 'extra.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from('# Extra\n\nAdded mid-session.'),
    });
    await revealSidebar(guest);
    await expect(guest.locator('.sidebar-nav')).toContainText('extra', { timeout: 15_000 });
    await guest.locator('.sidebar-item', { hasText: 'extra' }).click();
    await expect(guest.locator('.markdown-content').first()).toContainText('Added mid-session.', { timeout: 15_000 });
    // Back to intro (where the host is) before the editor leg. A manual
    // file pick stops following → the pill's follow cue disappears.
    await guest.locator('.sidebar-item', { hasText: 'intro' }).click();
    await expect(guest.locator('.markdown-content').first()).toContainText('Host original text.', { timeout: 15_000 });
    await expect(guest.locator('.collab-status-pill .collab-status-following')).toHaveCount(0);

    // The guest opens the editor (E) on intro and types — the edit streams
    // to the host.
    await guest.keyboard.press('e');
    await expect(guest.locator('.editor-overlay')).toBeVisible({ timeout: 30_000 });

    // While editing, the collab pill + toast sink must stack above the
    // editor overlay — otherwise a guest editing never sees the host
    // disconnect toast or the Save a copy card.
    const layers = await guest.evaluate(() => {
      const z = (sel: string) => Number(getComputedStyle(document.querySelector(sel)!).zIndex);
      return {
        editor: z('.editor-overlay'),
        status: z('.collab-status'),
        whisper: z('.mv-saved-whisper'),
        cluster: z('.mv-presence-cluster'),
      };
    });
    expect(layers.status).toBeGreaterThan(layers.editor);
    expect(layers.whisper).toBeGreaterThan(layers.editor);
    expect(layers.cluster).toBeGreaterThan(layers.editor);
    const pillBox = await guest.locator('.collab-status-pill').boundingBox();
    expect(pillBox).not.toBeNull();
    const pillOnTop = await guest.evaluate(
      ({ x, y }) => {
        const el = document.elementFromPoint(x, y);
        return !!el && !!el.closest('.collab-status');
      },
      { x: pillBox!.x + pillBox!.width / 2, y: pillBox!.y + pillBox!.height / 2 },
    );
    expect(pillOnTop).toBe(true);

    const cm = guest.locator('.cm-content');
    await expect(cm).toContainText('Host original text.', { timeout: 30_000 });
    await cm.click();
    await guest.keyboard.press('Control+End');
    await guest.keyboard.type(' GUEST-EDIT-TOKEN');

    // Host switches to intro.md and sees the guest's edit.
    await revealSidebar(page);
    await page.locator('.sidebar-item', { hasText: 'intro' }).click();
    await expect(page.locator('.markdown-content').first()).toContainText('GUEST-EDIT-TOKEN', { timeout: 20_000 });

    // Presence sees both peers while the session is live.
    await expect(page.locator('.collab-status-count')).toContainText('2', { timeout: 20_000 });

    // Host stops sharing → the guest is told, keeps the last-synced copy,
    // and the status card opens itself on the host-disconnected notice.
    await guest.keyboard.press('Escape'); // close the editor overlay
    await expect(guest.locator('.editor-overlay')).toHaveCount(0, { timeout: 10_000 });
    await page.locator('.collab-status-pill').click();
    await page.locator('.collab-status-stop').click();
    await expect(guest.locator('.mv-saved-whisper')).toContainText('Host disconnected', { timeout: 20_000 });
    await expect(guest.locator('.collab-status-notice')).toContainText('Host disconnected', { timeout: 10_000 });
    await expect(guest.locator('.markdown-content').first()).toContainText('GUEST-EDIT-TOKEN', { timeout: 10_000 });
    await expect(page.locator('.collab-status')).toHaveCount(0, { timeout: 10_000 });

    // Guest tries to reconnect while the host is truly gone — after the
    // wait the toast says the host is still unreachable and the copy stays.
    await guest.locator('.collab-status-reconnect').click();
    await expect(guest.locator('.mv-saved-whisper')).toContainText('reach the host', { timeout: 15_000 });

    // Guest saves a local copy of the shared workspace before leaving — the
    // saved local workspace keeps the guest's edited copy once the session
    // is gone. The card is already expanded by the disconnect notice.
    await guest.locator('.collab-status-save').click();
    await expect(guest.locator('.mv-saved-whisper')).toContainText('Saved a copy', { timeout: 10_000 });
    await guest.locator('.collab-status-stop').click();
    await expect(guest.locator('.collab-status')).toHaveCount(0, { timeout: 10_000 });
    await revealSidebar(guest);
    // Both pages share this browser context's IndexedDB, so the host's
    // "intro" workspace is already present locally — the guest's save
    // takes the unique copy suffix instead of duplicating the title.
    await expect(guest.locator('.sidebar-title')).toHaveText('intro (copy)');
    // The saved copy preserves the shared order (intro, notes, extra), so
    // the guest lands on the shared first file with the edit intact; the
    // mid-session file was copied too and remains reachable.
    await expect(guest.locator('.markdown-content').first()).toContainText('GUEST-EDIT-TOKEN', { timeout: 15_000 });
    await expect(guest.locator('.sidebar-nav .sidebar-item-name')).toHaveText(['intro', 'notes', 'extra']);
    await guest.locator('.sidebar-item', { hasText: 'extra' }).click();
    await expect(guest.locator('.markdown-content').first()).toContainText('Added mid-session.', { timeout: 15_000 });

    await guest.close();
  });

  test('host renames and deletes a shared file mid-session; the guest follows both live', async ({ context, page }) => {
    test.setTimeout(180_000);

    await openWithFiles(page, [
      { name: 'intro.md', content: '# Intro\n\nHost original text.' },
      { name: 'notes.md', content: '# Notes\n\nSecond shared file.' },
    ]);

    // Host shares while viewing notes.md so the guest lands there.
    await revealSidebar(page);
    await page.locator('.sidebar-item', { hasText: 'notes' }).click();
    await expect(page.locator('.markdown-content').first()).toContainText('Second shared file.', { timeout: 15_000 });
    await page.locator('.collab-share-btn').click();
    await page.locator('.collab-btn-primary').click();
    const urlBox = page.locator('.collab-share-url');
    await expect(urlBox).toBeVisible({ timeout: 20_000 });
    const shareUrl = (await urlBox.textContent())!.trim();
    await page.keyboard.press('Escape');

    const guest = await context.newPage();
    await guest.goto(shareUrl);
    await expect(guest.locator('.collab-dialog')).toBeVisible({ timeout: 20_000 });
    await guest.locator('.collab-input').fill('Guest');
    await guest.locator('.collab-btn-primary').click();
    await expect(guest.locator('.markdown-content').first()).toContainText('Second shared file.', { timeout: 30_000 });
    await revealSidebar(guest);
    await expect(guest.locator('.sidebar-nav')).toContainText('notes');

    // Host renames notes.md (sidebar double-click): the new filename +
    // display name reach the guest's shared file list live.
    await revealSidebar(page);
    await page.locator('.sidebar-item', { hasText: 'notes' }).locator('.sidebar-item-name').dblclick();
    const renameInput = page.locator('.sidebar-rename-input');
    await renameInput.fill('Meeting Notes');
    await renameInput.press('Enter');
    await revealSidebar(guest);
    await expect(guest.locator('.sidebar-nav')).toContainText('Meeting Notes', { timeout: 15_000 });

    // Host deletes the shared file the guest is reading → the guest falls
    // back to the remaining shared file instead of a blank pane, and the
    // deleted file leaves both sidebars.
    await revealSidebar(page);
    await page.locator('.sidebar-item', { hasText: 'Meeting Notes' }).locator('.sidebar-item-remove').click();
    await expect(page.locator('.mv-confirm-card')).toBeVisible({ timeout: 10_000 });
    await page.locator('.mv-confirm-confirm').click();
    await expect(guest.locator('.markdown-content').first()).toContainText('Host original text.', { timeout: 20_000 });
    await revealSidebar(guest);
    await expect(guest.locator('.sidebar-nav')).not.toContainText('Meeting Notes');
    await expect(guest.locator('.sidebar-nav')).toContainText('intro');
    // Host's own sidebar dropped the deleted file as well.
    await revealSidebar(page);
    await expect(page.locator('.sidebar-nav')).not.toContainText('Meeting Notes');

    await guest.close();
  });
});
