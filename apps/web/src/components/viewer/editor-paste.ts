// SPDX-License-Identifier: Apache-2.0

/**
 * Smart-paste helpers — turn pasted spreadsheet data into a GitHub-flavored
 * markdown table. Excel / Google Sheets put tab-separated text on the
 * clipboard (text/plain); web-page tables come as text/html. Both routes
 * funnel into rowsToMarkdownTable.
 */

import { syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';

function rowsToMarkdownTable(rows: string[][]): string | null {
  const clean = rows.filter((r) => r.length > 0);
  if (clean.length < 1) return null;
  const cols = Math.max(...clean.map((r) => r.length));
  if (cols < 2) return null; // a single column isn't worth a table
  const esc = (c: string) => c.replace(/\|/g, '\\|').replace(/\n/g, ' ').trim();
  const pad = (r: string[]) => {
    const out = r.map(esc);
    while (out.length < cols) out.push('');
    return out;
  };
  const header = pad(clean[0]);
  const sep = header.map(() => '---');
  const body = clean.slice(1).map(pad);
  const line = (cells: string[]) => `| ${cells.join(' | ')} |`;
  return [line(header), line(sep), ...body.map(line)].join('\n');
}

/** Tab-separated text (Excel / Sheets) → markdown table, or null. */
export function tsvToMarkdownTable(text: string): string | null {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\n+$/, '');
  if (!normalized.includes('\t')) return null;
  const rows = normalized.split('\n').map((r) => r.split('\t'));
  return rowsToMarkdownTable(rows);
}

/** An HTML clipboard fragment that is *essentially just* a <table> → markdown
 *  table, or null. Only fires when the table is the dominant content — pasting
 *  a whole rendered document that merely contains a table must fall through to
 *  a normal paste, not get collapsed to the single table. */
export function htmlTableToMarkdown(html: string): string | null {
  if (typeof DOMParser === 'undefined' || !/<table/i.test(html)) return null;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const tables = doc.querySelectorAll('table');
  // More than one table, or a table embedded in lots of other prose, means the
  // clipboard holds a real document — let the default paste handle it.
  if (tables.length !== 1) return null;
  const table = tables[0];
  const tableText = (table.textContent || '').replace(/\s+/g, '').length;
  const totalText = (doc.body.textContent || '').replace(/\s+/g, '').length;
  if (totalText > 0 && tableText / totalText < 0.6) return null; // table isn't the point
  const rows = Array.from(table.querySelectorAll('tr')).map((tr) =>
    Array.from(tr.querySelectorAll('th,td')).map((cell) =>
      (cell.textContent || '').replace(/\s+/g, ' ').trim(),
    ),
  );
  return rowsToMarkdownTable(rows);
}

/** Pick the best markdown table from whatever the clipboard offered. */
export function clipboardToTable(text: string, html: string): string | null {
  return tsvToMarkdownTable(text) ?? htmlTableToMarkdown(html);
}

const CODE_NODE = /(?:^|_)Code(?:$|_)|FencedCode|InlineCode|CodeText|CodeInfo|CodeMark|CodeBlock/;

function nodeIsCodeName(name: string): boolean {
  return CODE_NODE.test(name);
}

/** True when a document position is inside a code block or inline code.
 *  Walks ancestor nodes (not just the innermost node) so nested language
 *  parser nodes inside fenced code are still detected. */
function posInCode(state: EditorState, pos: number, side: -1 | 1): boolean {
  const node: ReturnType<typeof syntaxTree> extends { resolveInner: (...a: any[]) => infer N } ? N | null : any = syntaxTree(state).resolveInner(pos, side);
  for (let cur: any = node; cur; cur = cur.parent) {
    if (!nodeIsCodeName(cur.type.name)) continue;
    const name = cur.type.name;
    // A collapsed cursor at the outer boundary of inline/code-mark nodes is
    // outside the code content (e.g. after closing backtick in `foo`|bar).
    if (name === 'InlineCode' || name === 'CodeMark') {
      if (side === -1 && pos === cur.to) continue;
      if (side === 1 && pos === cur.from) continue;
    }
    return true;
  }
  // Empty-line positions inside fenced code can resolve to the block node.
  const line = state.doc.lineAt(pos);
  if (line.from === line.to) {
    const tree = syntaxTree(state);
    let found = false;
    tree.iterate({
      from: line.from,
      to: line.to,
      enter(n) {
        if (nodeIsCodeName(n.type.name)) found = true;
      },
    });
    if (!found) {
      for (let cur: any = tree.resolveInner(line.from, 1); cur; cur = cur.parent) {
        if (nodeIsCodeName(cur.type.name)) { found = true; break; }
      }
    }
    if (found) return true;
  }
  return false;
}

/** True when the selection touches code (fenced block or inline code).
 *  Used to suppress smart-paste transforms that would corrupt literal code. */
export function isInCodeContext(state: EditorState, from: number, to: number): boolean {
  if (posInCode(state, from, -1)) return true;
  if (posInCode(state, from, 1)) return true;
  if (to !== from) {
    if (posInCode(state, to, -1)) return true;
    if (posInCode(state, to, 1)) return true;
  }
  return false;
}
