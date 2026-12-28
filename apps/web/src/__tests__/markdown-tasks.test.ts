// @vitest-environment node
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import {
  enableTaskCheckboxes,
  taskToggleOffset,
  taskToggleOffsets,
  toggleTaskAt,
  toggleTaskAtOffset,
} from '@/lib/markdown/tasks';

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


describe('offset-addressed task toggling', () => {
  it('flips only an exact current task marker and rejects stale offsets', () => {
    const source = '- [ ] one\n- [ ] two';
    const offsets = taskToggleOffsets(source);
    expect(offsets).toHaveLength(2);
    const next = toggleTaskAtOffset(source, offsets[1], true);
    expect(next).toBe('- [ ] one\n- [x] two');
    expect(toggleTaskAtOffset(source, offsets[1] + 1, true)).toBeNull();
    expect(toggleTaskAtOffset(source, -1, true)).toBeNull();
    expect(toggleTaskAtOffset('- [ ] fenced\n```\n- [ ] nope\n```', 9, true)).toBeNull();
  });
});


describe('interactive task checkbox markup', () => {
  it('enables tight and loose task checkboxes and leaves other inputs alone', () => {
    const html = [
      '<ul><li class="task-list-item"><input type="checkbox" disabled> Tight</li></ul>',
      '<ul><li class="task-list-item">\n<p><input type="checkbox" checked disabled> Loose</p></li></ul>',
      '<p><input type="checkbox" disabled> Raw</p>',
    ].join('\n');
    const out = enableTaskCheckboxes(html);
    expect(out).toContain('<li class="task-list-item"><input type="checkbox"> Tight</li>');
    expect(out).toContain('<li class="task-list-item">\n<p><input type="checkbox" checked> Loose</p></li>');
    expect(out).toContain('<p><input type="checkbox" disabled> Raw</p>');
  });
});
