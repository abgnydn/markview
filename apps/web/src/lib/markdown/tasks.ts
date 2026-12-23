// SPDX-License-Identifier: Apache-2.0

/**
 * Interactive task-list helpers — map the Nth rendered checkbox back to
 * the exact character offset of its `[ ]` / `[x]` marker in the source.
 * Shared by the reader toggle (viewer-page) and its unit tests.
 */

import type * as Y from 'yjs';

const TASK_LINE = /^(\s*(?:>\s*)*[-*+]\s+\[)[ xX](\])/;

/**
 * Absolute offset (in the source string) of the checkbox character for the
 * Nth task line, counting the way the renderer does: skip frontmatter and
 * fenced code (neither produces a checkbox), include blockquote-nested
 * tasks. Returns null when the index doesn't exist.
 */
export function taskToggleOffset(content: string, index: number): number | null {
  const lines = content.split('\n');
  let start = 0;
  if (lines[0]?.trim() === '---') {
    for (let i = 1; i < lines.length; i++) {
      if (/^---\s*$/.test(lines[i])) {
        start = i + 1;
        break;
      }
    }
  }
  let lineStart = 0;
  for (let i = 0; i < start; i++) lineStart += lines[i].length + 1;
  let inFence = false;
  let n = -1;
  for (let i = start; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
    } else if (!inFence) {
      const m = TASK_LINE.exec(line);
      if (m) {
        n += 1;
        if (n === index) return lineStart + m[1].length;
      }
    }
    lineStart += line.length + 1;
  }
  return null;
}

/** Flip the Nth task's checkbox character to `checked` and return the new
 *  content, or null when the index doesn't exist. */
export function toggleTaskAt(content: string, index: number, checked: boolean): string | null {
  const at = taskToggleOffset(content, index);
  if (at === null) return null;
  return content.slice(0, at) + (checked ? 'x' : ' ') + content.slice(at + 1);
}

/** Flip the Nth task's checkbox character directly in a shared Y.Text
 *  (one atomic Yjs transaction, so every peer sees a single edit).
 *  Returns false when the index doesn't exist. */
export function toggleTaskInYText(yText: Y.Text, index: number, checked: boolean): boolean {
  const at = taskToggleOffset(yText.toString(), index);
  if (at === null) return false;
  const apply = () => {
    yText.delete(at, 1);
    yText.insert(at, checked ? 'x' : ' ');
  };
  if (yText.doc) yText.doc.transact(apply);
  else apply();
  return true;
}
