// SPDX-License-Identifier: Apache-2.0

/**
 * Consent gates for optional on-device models.
 *
 * Cloudflare Pages cannot bundle the model weights, so the first use of an
 * AI feature downloads them from huggingface.co. That download must only
 * happen after an explicit user opt-in — opening a workspace, saving a file
 * or switching views must never reach the network on its own.
 *
 * Generative chat already stores its own opt-in in generation.ts; opting in
 * there covers the embedding model it needs for retrieval too.
 */

export const EMBEDDINGS_OPT_IN_KEY = 'markview-embeddings-opt-in';
export const GENERATIVE_OPT_IN_KEY = 'markview-generative-opt-in';
export const EMBEDDINGS_OPT_IN_EVENT = 'markview:embeddings-opt-in';

function readFlag(key: string): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(key) === 'true';
  } catch {
    return false;
  }
}

/** True only after the user explicitly opted into downloading AI models. */
export function isEmbeddingsOptedIn(): boolean {
  return readFlag(EMBEDDINGS_OPT_IN_KEY) || readFlag(GENERATIVE_OPT_IN_KEY);
}

/** Record the embedding-model opt-in and wake any lazy backfill listeners. */
export function setEmbeddingsOptedIn(value: boolean): void {
  try {
    if (value) localStorage.setItem(EMBEDDINGS_OPT_IN_KEY, 'true');
    else localStorage.removeItem(EMBEDDINGS_OPT_IN_KEY);
  } catch {
    /* storage unavailable — treat as not opted in, never download */
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<boolean>(EMBEDDINGS_OPT_IN_EVENT, { detail: value }));
  }
}
