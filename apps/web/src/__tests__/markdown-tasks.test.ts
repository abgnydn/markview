// @vitest-environment node
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { taskToggleOffset, toggleTaskAt } from '@/lib/markdown/tasks';

const doc = [
  '---',
  'title: x',
  '---',
  '# Tasks',
  '- [ ] first',
  '```md',
  '- [ ] inside fence',
  '```',
  '> - [x] quoted task',
  '1. not a task',
  '- [X] upper',
].join('\n');

function lineOf(content: string, at: number): string {
  const start = content.lastIndexOf('\n', at - 1) + 1;
  const end = content.indexOf('\n', at);
  return content.slice(start, end === -1 ? undefined : end);
}

describe('task list toggling', () => {
  it('maps rendered checkbox order to the source character, skipping frontmatter and fences', () => {
    const at0 = taskToggleOffset(doc, 0);
    expect(at0).not.toBeNull();
    expect(doc[at0!]).toBe(' ');
    expect(lineOf(doc, at0!)).toBe('- [ ] first');

    const at1 = taskToggleOffset(doc, 1);
    expect(doc[at1!]).toBe('x');
    expect(lineOf(doc, at1!)).toBe('> - [x] quoted task');

    const at2 = taskToggleOffset(doc, 2);
    expect(doc[at2!]).toBe('X');
    expect(lineOf(doc, at2!)).toBe('- [X] upper');

    expect(taskToggleOffset(doc, 3)).toBeNull();
    expect(taskToggleOffset(doc, -1)).toBeNull();
  });

  it('flips only the checkbox character and leaves the rest of the doc untouched', () => {
    const checked = toggleTaskAt(doc, 0, true);
    expect(checked).not.toBeNull();
    expect(checked!.length).toBe(doc.length);
    expect(checked!.split('\n')[4]).toBe('- [x] first');
    expect(checked!.split('\n')[6]).toBe('- [ ] inside fence');

    const unchecked = toggleTaskAt(doc, 1, false);
    expect(unchecked!.split('\n')[8]).toBe('> - [ ] quoted task');

    const lowered = toggleTaskAt(doc, 2, false);
    expect(lowered!.split('\n')[10]).toBe('- [ ] upper');

    expect(toggleTaskAt(doc, 9, true)).toBeNull();
  });

  it('handles documents without frontmatter and other list markers', () => {
    const plain = '* [ ] star\n  + [x] plus';
    const at0 = taskToggleOffset(plain, 0);
    expect(at0).not.toBeNull();
    expect(plain[at0!]).toBe(' ');
    expect(plain.slice(0, at0!) + 'x' + plain.slice(at0! + 1)).toBe('* [x] star\n  + [x] plus');
    const at1 = taskToggleOffset(plain, 1);
    expect(at1).not.toBeNull();
    expect(plain[at1!]).toBe('x');
  });
});
