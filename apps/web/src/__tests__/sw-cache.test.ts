// @vitest-environment node
// SPDX-License-Identifier: Apache-2.0

/**
 * Service-worker cache policy tests.
 *
 * public/sw.js is a classic worker script (not a module), so it is evaluated
 * in a vm sandbox with fake caches / fetch / self. These cases pin the rule
 * that keeps a mid-rollout Cloudflare Pages deployment from poisoning the
 * cache: a 200 text/html SPA fallback served for a hashed chunk must never be
 * stored under the immutable /assets/* URL, because the SW would then keep
 * serving that HTML as a module script forever.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const SW_SOURCE = readFileSync(
  fileURLToPath(new URL('../../public/sw.js', import.meta.url)),
  'utf8',
);
const ORIGIN = 'https://markview.ai';

interface FakeResponse {
  ok: boolean;
  status: number;
  body: string;
  headers: { get(name: string): string | null };
  clone(): FakeResponse;
}

function makeResponse(body: string, contentType: string, status = 200): FakeResponse {
  const headers = new Map<string, string>([
    ['content-type', contentType],
    ['content-length', String(body.length)],
  ]);
  return {
    ok: status >= 200 && status < 300,
    status,
    body,
    headers: { get: (name) => headers.get(name.toLowerCase()) ?? null },
    clone: () => makeResponse(body, contentType, status),
  };
}

interface FetchEventInit {
  url: string;
  method?: string;
  mode?: 'navigate' | 'cors' | 'no-cors';
}

function keyOf(request: unknown): string {
  if (typeof request === 'string') return new URL(request, ORIGIN).href;
  return String((request as { url?: string }).url ?? request);
}

function createHarness(
  responder: (url: string) => FakeResponse,
  options: { initialCaches?: string[] } = {},
) {
  const stores = new Map<string, Map<string, FakeResponse>>();
  for (const name of options.initialCaches ?? []) stores.set(name, new Map());
  const storeFor = (name: string) => {
    let store = stores.get(name);
    if (!store) {
      store = new Map();
      stores.set(name, store);
    }
    return store;
  };

  const cacheFor = (name: string) => ({
    put: vi.fn(async (req: unknown, res: FakeResponse) => {
      storeFor(name).set(keyOf(req), res);
    }),
    add: vi.fn(async () => undefined),
    match: vi.fn(async (req: unknown) => storeFor(name).get(keyOf(req))),
  });

  const caches = {
    open: vi.fn(async (name: string) => cacheFor(name)),
    match: vi.fn(async (req: unknown) => {
      for (const store of stores.values()) {
        const hit = store.get(keyOf(req));
        if (hit) return hit;
      }
      return undefined;
    }),
    keys: vi.fn(async () => [...stores.keys()]),
    delete: vi.fn(async (name: string) => stores.delete(name)),
  };

  const fetched: string[] = [];
  const fetchMock = vi.fn(async (input: unknown) => {
    const url = keyOf(input);
    fetched.push(url);
    return responder(url);
  });

  const listeners = new Map<string, (event: Record<string, unknown>) => void>();
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, fn: (event: Record<string, unknown>) => void) => {
      listeners.set(type, fn);
    },
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn(() => undefined) },
  };

  vm.runInContext(SW_SOURCE, vm.createContext({ self, caches, fetch: fetchMock, console, URL }));

  const flush = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  };

  const runLifecycle = async (type: 'install' | 'activate') => {
    const waits: Promise<unknown>[] = [];
    listeners.get(type)?.({ waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.allSettled(waits);
    await flush();
  };

  const openedName = () => caches.open.mock.calls.at(-1)?.[0] as string | undefined;
  const cached = (url: string): FakeResponse | undefined => {
    for (const store of stores.values()) {
      const hit = store.get(url);
      if (hit) return hit;
    }
    return undefined;
  };

  return {
    stores,
    fetched,
    caches,
    fetchMock,
    cached,
    install: () => runLifecycle('install'),
    activate: () => runLifecycle('activate'),
    seed: (url: string, res: FakeResponse) => {
      storeFor(openedName() ?? 'markview-v7').set(url, res);
    },
    async fetchEvent({ url, method = 'GET', mode = 'cors' }: FetchEventInit) {
      const fullUrl = url.startsWith('http') ? url : ORIGIN + url;
      const request = { url: fullUrl, method, mode };
      const responses: Array<Promise<FakeResponse | undefined>> = [];
      const waits: Promise<unknown>[] = [];
      listeners.get('fetch')?.({
        request,
        respondWith: (p: Promise<FakeResponse | undefined>) => responses.push(p),
        waitUntil: (p: Promise<unknown>) => waits.push(p),
      });
      await Promise.allSettled(waits);
      const settled = responses.length > 0 ? await Promise.allSettled(responses) : [];
      await flush();
      const first = settled[0];
      return first && first.status === 'fulfilled' ? first.value : undefined;
    },
  };
}

describe('service worker cache policy', () => {
  it('never caches the SPA fallback HTML served for a hashed chunk', async () => {
    const h = createHarness(() => makeResponse('<!doctype html><html></html>', 'text/html; charset=utf-8'));
    await h.install();

    const chunk = `${ORIGIN}/assets/viewer-page-DnCbWOr-.js`;
    const res = await h.fetchEvent({ url: chunk, mode: 'cors' });

    expect(res?.body).toContain('<!doctype html>');
    expect(h.fetched).toContain(chunk);
    expect(h.cached(chunk)).toBeUndefined();
  });

  it('caches a hashed chunk served as JavaScript', async () => {
    const h = createHarness(() => makeResponse('export const ok = 1;', 'application/javascript'));
    await h.install();

    const chunk = `${ORIGIN}/assets/viewer-page-abc12345.js`;
    const res = await h.fetchEvent({ url: chunk, mode: 'cors' });

    expect(res?.body).toBe('export const ok = 1;');
    expect(h.cached(chunk)?.body).toBe('export const ok = 1;');
  });

  it('keeps serving a cached hashed chunk without refetching it', async () => {
    const h = createHarness(() => makeResponse('fresh', 'application/javascript'));
    await h.install();

    const chunk = `${ORIGIN}/assets/thing-abc12345.js`;
    h.seed(chunk, makeResponse('cached', 'application/javascript'));

    const res = await h.fetchEvent({ url: chunk, mode: 'cors' });

    expect(res?.body).toBe('cached');
    expect(h.fetched).not.toContain(chunk);
  });

  it('does not cache HTML fallbacks under stable non-asset URLs either', async () => {
    const h = createHarness(() => makeResponse('<!doctype html><html></html>', 'text/html; charset=utf-8'));
    await h.install();

    const painting = `${ORIGIN}/atmospheres/fuji-hokusai.webp`;
    await h.fetchEvent({ url: painting, mode: 'no-cors' });

    expect(h.cached(painting)).toBeUndefined();
  });

  it('bumps the cache name and evicts the previous cache on activate', async () => {
    const h = createHarness(() => makeResponse('ok', 'application/javascript'), {
      initialCaches: ['markview-v6'],
    });
    await h.install();
    await h.activate();

    expect(h.caches.open).toHaveBeenCalledWith('markview-v7');
    expect(h.caches.delete).toHaveBeenCalledWith('markview-v6');
    await expect(h.caches.keys()).resolves.not.toContain('markview-v6');
  });
});
