// SPDX-License-Identifier: Apache-2.0

/**
 * Interactive task-list helpers — map the Nth rendered checkbox back to
 * the exact character offset of its `[ ]` / `[x]` marker in the source.
 * Shared by the reader toggle (viewer-page) and its unit tests.
 */

import type * as Y from 'yjs';

const TASK_LINE = /^(\s*(?:>\s*)*[-*+]\s+\[)[ xX](\])/;

/** Identifies the source file and character offset a rendered task came from. */
export interface TaskOrigin {
  /** File id owning the task line, or null for the root document. */
  sourceId: string | null;
  /** Offset of the checkbox character in that file's source. */
  offset: number;
}

/**
 * Absolute offsets (in the source string) of every task checkbox character,
 * counting the way the renderer does: skip frontmatter and fenced code
 * (neither produces a checkbox), include blockquote-nested tasks.
 */
export function taskToggleOffsets(content: string): number[] {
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
  const offsets: number[] = [];
  for (let i = start; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
    } else if (!inFence) {
      const m = TASK_LINE.exec(line);
      if (m) offsets.push(lineStart + m[1].length);
    }
    lineStart += line.length + 1;
  }
  return offsets;
}

/**
 * Absolute offset (in the source string) of the checkbox character for the
 * Nth task line. Returns null when the index doesn't exist.
 */
export function taskToggleOffset(content: string, index: number): number | null {
  if (index < 0) return null;
  return taskToggleOffsets(content)[index] ?? null;
}

/**
 * Drop the `disabled` attribute GFM puts on task-list checkboxes, so they
 * are interactive in the markup ITSELF. Loose lists wrap the input in <p>,
 * so match that too. Scoped to `li.task-list-item` inputs so a raw
 * `<input disabled>` a user wrote by hand keeps its own semantics.
 */
export function enableTaskCheckboxes(html: string): string {
  return html.replace(
    /<li class="task-list-item">\s*(?:<p>\s*)?<input\b[^>]*>/g,
    (tag) => tag.replace(/\sdisabled(?:="[^"]*")?(?=\s|\/?>)/, ''),
  );
}

function flipAt(content: string, offset: number, checked: boolean): string {
  return content.slice(0, offset) + (checked ? 'x' : ' ') + content.slice(offset + 1);
}

/** Flip the Nth task's checkbox character to `checked` and return the new
 *  content, or null when the index doesn't exist. */
export function toggleTaskAt(content: string, index: number, checked: boolean): string | null {
  const at = taskToggleOffset(content, index);
  if (at === null) return null;
  return flipAt(content, at, checked);
}

/** Flip the checkbox character at an exact source offset, refusing offsets
 *  that are no longer a task marker (stale expansion after an edit). */
export function toggleTaskAtOffset(content: string, offset: number, checked: boolean): string | null {
  if (!taskToggleOffsets(content).includes(offset)) return null;
  return flipAt(content, offset, checked);
}

function flipYTextAt(yText: Y.Text, at: number, checked: boolean): void {
  const apply = () => {
    yText.delete(at, 1);
    yText.insert(at, checked ? 'x' : ' ');
  };
  if (yText.doc) yText.doc.transact(apply);
  else apply();
}

/** Flip the Nth task's checkbox character directly in a shared Y.Text
 *  (one atomic Yjs transaction, so every peer sees a single edit).
 *  Returns false when the index doesn't exist. */
export function toggleTaskInYText(yText: Y.Text, index: number, checked: boolean): boolean {
  const at = taskToggleOffset(yText.toString(), index);
  if (at === null) return false;
  flipYTextAt(yText, at, checked);
  return true;
}

/** Flip a task marker identified by exact offset in a shared Y.Text. Refuses
 *  stale offsets that no longer point at a task checkbox. */
export function toggleTaskInYTextAtOffset(yText: Y.Text, offset: number, checked: boolean): boolean {
  if (!taskToggleOffsets(yText.toString()).includes(offset)) return false;
  flipYTextAt(yText, offset, checked);
  return true;
}
