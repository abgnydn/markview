// SPDX-License-Identifier: Apache-2.0

/**
 * Selection format bubble — a small floating toolbar that appears above a
 * non-empty selection in the editor (bold / italic / strike / highlight /
 * code / link). mousedown is prevented so clicking it doesn't drop the
 * selection before the format applies.
 */

import type { EditorView} from '@codemirror/view';
import { ViewPlugin, type ViewUpdate } from '@codemirror/view';

interface BubbleButton { label: string; kind: string; title: string; cls?: string; }

const BUTTONS: BubbleButton[] = [
  { label: 'B', kind: 'bold', title: 'Bold (⌘B)', cls: 'is-bold' },
  { label: 'I', kind: 'italic', title: 'Italic (⌘I)', cls: 'is-italic' },
  { label: 'S', kind: 'strikethrough', title: 'Strikethrough (⌘⇧X)', cls: 'is-strike' },
  { label: 'H', kind: 'highlight', title: 'Highlight (⌘⇧H)' },
  { label: '</>', kind: 'code', title: 'Code (⌘E)' },
  { label: '🔗', kind: 'link', title: 'Link (⌘K)' },
];

export function createFormatBubble(apply: (view: EditorView, kind: string) => void) {
  return ViewPlugin.fromClass(
    class {
      dom: HTMLDivElement;
      constructor(readonly view: EditorView) {
        this.dom = document.createElement('div');
        this.dom.className = 'cm-format-bubble';
        for (const b of BUTTONS) {
          const el = document.createElement('button');
          el.type = 'button';
          el.className = `cm-format-bubble-btn${b.cls ? ' ' + b.cls : ''}`;
          el.textContent = b.label;
          el.title = b.title;
          el.addEventListener('mousedown', (e) => {
            e.preventDefault(); // keep the selection alive
            apply(view, b.kind);
            this.measure();
          });
          this.dom.appendChild(el);
        }
        view.dom.appendChild(this.dom);
        this.measure();
      }

      update(u: ViewUpdate) {
        if (u.selectionSet || u.geometryChanged || u.docChanged || u.focusChanged) this.measure();
      }

      /**
       * Layout reads (coordsAtPos, getBoundingClientRect) throw inside
       * CodeMirror's update cycle ("Reading the editor layout isn't allowed
       * during an update"), and update() runs there. requestMeasure defers
       * the read to a safe point and coalesces repeated requests, so rapid
       * selection changes cost one measurement.
       */
      measure() {
        this.view.requestMeasure({
          read: (view) => {
            const sel = view.state.selection.main;
            if (sel.empty || !view.hasFocus) return null;
            const from = view.coordsAtPos(sel.from);
            const to = view.coordsAtPos(sel.to);
            if (!from || !to) return null;
            return { from, to, box: view.dom.getBoundingClientRect() };
          },
          write: (m) => {
            if (!m) {
              this.dom.style.display = 'none';
              return;
            }
            this.dom.style.display = 'flex';
            this.dom.style.left = `${(m.from.left + m.to.right) / 2 - m.box.left}px`;
            this.dom.style.top = `${Math.min(m.from.top, m.to.top) - m.box.top}px`;
          },
        });
      }

      destroy() {
        this.dom.remove();
      }
    },
  );
}
