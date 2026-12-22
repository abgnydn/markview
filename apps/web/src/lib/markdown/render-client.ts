// SPDX-License-Identifier: Apache-2.0

/**
 * Off-main-thread markdown rendering (see render-worker.ts).
 *
 * One shared worker serves every renderer on the page (the reader, the
 * editor preview, split view…), so requests are grouped into LANES: a new
 * render in a lane supersedes that lane's queued render but never cancels
 * another lane's work. Within a lane only the latest request is kept, so
 * continuous typing in the preview can't queue minutes of stale parses.
 *
 * The worker is a pure accelerator: when it is unavailable (jsdom tests,
 * a crashed worker) the request resolves through the main-thread pipeline
 * instead, so callers never need a fallback of their own.
 */

import { renderMarkdown } from '@markview/core';

type Waiter = {
  resolve: (html: string | null) => void;
  reject: (error: Error) => void;
};

interface LaneState {
  inFlight: { id: number; waiters: Waiter[] } | null;
  queued: { content: string; options: RenderOptions; waiters: Waiter[] } | null;
}

/** Options forwarded to the worker for one render. */
export interface RenderOptions {
  /** Highlight code fences for this theme. Omit to return plain code. */
  theme?: 'dark' | 'light';
  /** Fence languages handled by main-thread plugins (left raw). */
  pluginLangs?: string[];
}

const RENDER_OPTIONS = { codeBlockToolbar: false, katex: true, alerts: true } as const;

let worker: Worker | null = null;
let workerBroken = false;
let nextId = 1;
const lanes = new Map<object, LaneState>();

function getLane(lane: object): LaneState {
  let state = lanes.get(lane);
  if (!state) {
    state = { inFlight: null, queued: null };
    lanes.set(lane, state);
  }
  return state;
}

function startQueued(state: LaneState): void {
  if (!state.queued || state.inFlight) return;
  const w = getWorker();
  const { content, options, waiters } = state.queued;
  state.queued = null;
  if (!w) {
    // No worker support (or it crashed): do the work here rather than drop
    // the render. No highlighting on this path (Shiki lives in the worker).
    renderMarkdown(content, RENDER_OPTIONS).then(
      (html) => waiters.forEach((x) => x.resolve(html)),
      (err) => waiters.forEach((x) => x.reject(err instanceof Error ? err : new Error(String(err)))),
    );
    return;
  }
  const id = nextId++;
  state.inFlight = { id, waiters };
  w.postMessage({ id, content, theme: options.theme, pluginLangs: options.pluginLangs });
}

function getWorker(): Worker | null {
  if (workerBroken) return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL('./render-worker.ts', import.meta.url), { type: 'module' });
  } catch {
    workerBroken = true;
    return null;
  }
  worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; html?: string; error?: string }>) => {
    const msg = e.data;
    for (const state of lanes.values()) {
      if (state.inFlight?.id !== msg.id) continue;
      const { waiters } = state.inFlight;
      state.inFlight = null;
      for (const w of waiters) {
        if (msg.ok) w.resolve(msg.html ?? '');
        else w.reject(new Error(msg.error ?? 'markdown render failed'));
      }
      startQueued(state);
      return;
    }
  };
  worker.onerror = (err) => {
    workerBroken = true;
    worker?.terminate();
    worker = null;
    const error = new Error(`markdown worker crashed: ${err.message}`);
    for (const state of lanes.values()) {
      state.inFlight?.waiters.forEach((w) => w.reject(error));
      state.queued?.waiters.forEach((w) => w.reject(error));
      state.inFlight = null;
      state.queued = null;
    }
  };
  return worker;
}

/**
 * Render `content` in the worker. Resolves `null` when a newer request in
 * the same lane made this one obsolete (the caller should just drop it).
 */
export function renderMarkdownOffThread(
  lane: object,
  content: string,
  options: RenderOptions = {},
): Promise<string | null> {
  const state = getLane(lane);
  return new Promise((resolve, reject) => {
    const waiter: Waiter = { resolve, reject };
    if (state.inFlight) {
      // Latest wins: whatever was waiting behind the in-flight render is
      // stale now.
      state.queued?.waiters.forEach((w) => w.resolve(null));
      state.queued = { content, options, waiters: [waiter] };
      return;
    }
    state.queued = { content, options, waiters: [waiter] };
    startQueued(state);
  });
}

/** Create the worker during idle time so the first note doesn't pay for it. */
export function warmRenderWorker(): void {
  getWorker();
}
