// @vitest-environment jsdom
// SPDX-License-Identifier: Apache-2.0

import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useViewerState } from '@/hooks/use-viewer-state';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type ViewerState = ReturnType<typeof useViewerState>;

function Harness({
  contentKey,
  bind,
}: {
  contentKey?: string | null;
  bind: (s: ViewerState) => void;
}) {
  const state = useViewerState(contentKey);
  bind(state);
  return null;
}

/** Mimics MarkdownRenderer: reports HTML from a CHILD component's effect,
 *  which React runs before the parent's hook effects in the same commit. */
function Reporter({ html, report }: { html: string; report: (h: string) => void }) {
  useEffect(() => {
    report(html);
  }, [html, report]);
  return null;
}

function ReportingHarness({
  contentKey,
  html,
  bind,
}: {
  contentKey?: string | null;
  html: string;
  bind: (s: ViewerState) => void;
}) {
  const state = useViewerState(contentKey);
  bind(state);
  return <Reporter html={html} report={state.handleHtmlRendered} />;
}

describe('useViewerState renderedHtml clearing', () => {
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

  it('clears renderedHtml when the guest collab file key changes', async () => {
    let state: ViewerState | null = null;
    const bind = (s: ViewerState) => { state = s; };

    await act(async () => { root.render(<Harness contentKey="f1" bind={bind} />); });
    await act(async () => { state!.handleHtmlRendered('<p>first file</p>'); });
    expect(state!.renderedHtml).toBe('<p>first file</p>');

    // Guest switches shared file: the local activeFileId is unchanged, but
    // the collab contentKey changes → the stale deck must be cleared.
    await act(async () => { root.render(<Harness contentKey="f2" bind={bind} />); });
    expect(state!.renderedHtml).toBe('');

    // A same-key re-render keeps the fresh HTML.
    await act(async () => { state!.handleHtmlRendered('<p>second file</p>'); });
    await act(async () => { root.render(<Harness contentKey="f2" bind={bind} />); });
    expect(state!.renderedHtml).toBe('<p>second file</p>');
  });

  it('keeps fresh HTML reported from a child effect on a cached file switch', async () => {
    let state: ViewerState | null = null;
    const bind = (s: ViewerState) => { state = s; };

    await act(async () => { root.render(<ReportingHarness contentKey="f1" html="<p>first</p>" bind={bind} />); });
    expect(state!.renderedHtml).toBe('<p>first</p>');

    // Switching to another cached file: the child reports "<p>second</p>" in
    // its effect before the hook's clear effect runs — the fresh HTML must
    // survive (it used to be wiped to '', blocking presentation mode).
    await act(async () => { root.render(<ReportingHarness contentKey="f2" html="<p>second</p>" bind={bind} />); });
    expect(state!.renderedHtml).toBe('<p>second</p>');

    // An async render hasn't reported yet on the key change → stale deck is
    // cleared, then fills in when the report lands.
    await act(async () => { root.render(<ReportingHarness contentKey="f3" html="<p>second</p>" bind={bind} />); });
    expect(state!.renderedHtml).toBe('');
    await act(async () => { state!.handleHtmlRendered('<p>third</p>'); });
    expect(state!.renderedHtml).toBe('<p>third</p>');
  });

  it('falls back to the local active file when no contentKey is passed', async () => {
    let state: ViewerState | null = null;
    const bind = (s: ViewerState) => { state = s; };
    await act(async () => { root.render(<Harness bind={bind} />); });
    await act(async () => { state!.handleHtmlRendered('<p>host file</p>'); });
    expect(state!.renderedHtml).toBe('<p>host file</p>');
  });
});
