// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { EditorState } from '@codemirror/state';
import { markdown } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { clipboardToTable, isInCodeContext } from '@/components/viewer/editor-paste';

function state(doc: string) {
  return EditorState.create({
    doc,
    extensions: [markdown({ codeLanguages: languages })],
  });
}

describe('smart-paste code-context guard', () => {
  it('detects fenced code block context (including nested language parsing)', () => {
    const doc = ['Before', '```js', 'const x = 1', '```', 'After'].join('\n');
    const s = state(doc);
    const inside = doc.indexOf('const x');
    const outside = doc.indexOf('Before');
    expect(isInCodeContext(s, inside, inside)).toBe(true);
    expect(isInCodeContext(s, outside, outside)).toBe(false);
  });

  it('detects inline code context but not the boundary after closing backtick', () => {
    const doc = 'Use `foo`bar please';
    const s = state(doc);
    const inside = doc.indexOf('foo');
    const afterClosingBacktick = doc.indexOf('bar'); // immediately after closing `
    const prose = doc.indexOf('please');
    expect(isInCodeContext(s, inside, inside)).toBe(true);
    expect(isInCodeContext(s, afterClosingBacktick, afterClosingBacktick)).toBe(false);
    expect(isInCodeContext(s, prose, prose)).toBe(false);
  });

  it('keeps TSV -> table conversion outside code (control)', () => {
    const table = clipboardToTable('name\tcount\nAda\t2', '');
    expect(table).toBe('| name | count |\n| --- | --- |\n| Ada | 2 |');
  });

  it('table conversion is available for literal-TSV input (handler must skip in code)', () => {
    // The conversion function itself is pure; the paste handler skips it when
    // isInCodeContext() is true. This asserts the input that was reproduced
    // live inside a fenced block would otherwise become a table.
    const reproduced = clipboardToTable('name\tcount\nAda\t2', '');
    expect(reproduced).toContain('| name | count |');
  });
});
