// SPDX-License-Identifier: Apache-2.0

/**
 * Local-first embeddings layer for markview.
 *
 * Uses transformers.js with `all-MiniLM-L6-v2` (Xenova mirror, ONNX
 * quantized) — ~23 MB on first download, cached forever in the browser.
 * 384-dim vectors. WebGPU when available, WASM fallback. ~3-10 ms per
 * paragraph on M-series Mac.
 *
 * The model is loaded LAZILY — the first call after opt-in awaits the
 * download. Subsequent calls reuse the in-memory pipeline.
 *
 * Network boundary: the pull only happens after explicit user opt-in (see
 * ai-consent.ts). Opening a workspace, saving, or searching literally stays
 * fully offline until the user asks to enable local AI.
 *
 * Per-paragraph vectors live in `db.embeddings`. Search at query time
 * cosines against in-memory float32 arrays — no FAISS, no HNSW, just
 * O(N·384) dot products. Fine up to ~50K paragraphs per workspace
 * (~20 ms search). When that gets slow, swap in HNSW.
 */

import { db, type DBEmbedding } from '@/lib/storage/db';
import { parseFrontmatter } from '@/lib/markdown/frontmatter';
import { isEmbeddingsOptedIn } from '@/lib/ai-consent';

// MODEL_ID lives in embeddings-worker.ts, which owns the pipeline.
const DIM = 384;

const warmStatusCallbacks: Set<(s: ModelStatus) => void> = new Set();

export interface ModelStatus {
  state: 'idle' | 'loading' | 'ready' | 'failed';
  progress?: number;
  error?: string;
}

let currentStatus: ModelStatus = { state: 'idle' };

export function onModelStatus(cb: (s: ModelStatus) => void): () => void {
  warmStatusCallbacks.add(cb);
  cb(currentStatus);
  return () => warmStatusCallbacks.delete(cb);
}

function setStatus(s: ModelStatus) {
  currentStatus = s;
  warmStatusCallbacks.forEach((cb) => cb(s));
}

// ── Inference worker ─────────────────────────────────────────────────
//
// The model runs in embeddings-worker.ts, NOT here. On the main thread it
// blocked rendering hard: measured on an M2 Max, embedding a
// 120-paragraph file froze the UI for ~1.5s while an atmosphere was
// animating. Chunking, storage, and similarity math stay on this side —
// only `pipe(texts)` crosses the boundary.

let worker: Worker | null = null;
let nextRequestId = 1;
const pending = new Map<number, { resolve: (v: Float32Array) => void; reject: (e: Error) => void }>();

function getWorker(): Worker {
  if (worker) return worker;
  setStatus({ state: 'loading', progress: 0 });
  worker = new Worker(new URL('./embeddings-worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (
    e: MessageEvent<{ type?: 'status'; progress?: number; id?: number; ok?: boolean; data?: Float32Array; error?: string }>,
  ) => {
    const msg = e.data;
    if (msg.type === 'status') {
      setStatus({ state: 'loading', progress: msg.progress });
      return;
    }
    if (typeof msg.id !== 'number') return;
    const entry = pending.get(msg.id);
    if (!entry) return;
    pending.delete(msg.id);
    if (msg.ok && msg.data) {
      setStatus({ state: 'ready' });
      entry.resolve(msg.data);
    } else {
      setStatus({ state: 'failed', error: msg.error });
      entry.reject(new Error(msg.error ?? 'embedding failed'));
    }
  };
  worker.onerror = (err) => {
    const error = new Error(`embedding worker crashed: ${err.message}`);
    setStatus({ state: 'failed', error: error.message });
    for (const [, entry] of pending) entry.reject(error);
    pending.clear();
    worker?.terminate();
    worker = null;
  };
  return worker;
}

/** Run the model over `texts`, returning the raw concatenated vectors. */
function embedTexts(texts: string[]): Promise<Float32Array> {
  if (!isEmbeddingsOptedIn()) {
    return Promise.reject(new Error('Local AI is not enabled. Opt in before downloading the embedding model.'));
  }
  const w = getWorker();
  const id = nextRequestId++;
  return new Promise<Float32Array>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    w.postMessage({ id, texts });
  });
}

/**
 * Split markdown content into paragraph-sized chunks for embedding.
 * Strips frontmatter; treats blank-line-separated blocks as paragraphs;
 * collapses code fences and very-short blocks; caps each chunk at ~600
 * characters so a single embedding represents a coherent unit of thought.
 */
export function chunkContent(rawContent: string): Array<{ index: number; text: string; preview: string }> {
  const { content } = parseFrontmatter(rawContent);
  // Drop fenced code blocks — they don't embed semantically well.
  const noCode = content.replace(/```[\s\S]*?```/g, '');
  const paragraphs = noCode
    .split(/\n{2,}/)
    .map((p) => p.replace(/^#+\s*/, '').trim())
    .filter((p) => p.length >= 24); // skip empty + ultra-short
  return paragraphs.map((text, index) => {
    const truncated = text.length > 600 ? text.slice(0, 600) : text;
    const preview = text.length > 140 ? text.slice(0, 140) + '…' : text;
    return { index, text: truncated, preview };
  });
}

/** Embed and persist every paragraph in a file. */
export async function embedFile(fileId: string, workspaceId: string, content: string): Promise<number> {
  const chunks = chunkContent(content);
  if (chunks.length === 0) {
    await db.embeddings.where('fileId').equals(fileId).delete();
    return 0;
  }
  // Never start a background model download from a save without consent.
  if (!isEmbeddingsOptedIn()) return 0;
  // Embed in small batches. Passing every paragraph at once builds one tensor
  // of (N · seqLen · dim); on a large file that overflowed int32 inside ONNX
  // Runtime ("Integer overflow" → an uncaught rejection). Batching keeps each
  // input tensor small and bounds memory.
  const BATCH = 16;
  const vectors: Float32Array[] = [];
  try {
    for (let start = 0; start < chunks.length; start += BATCH) {
      const batch = chunks.slice(start, start + BATCH).map((c) => c.text);
      const data = await embedTexts(batch);
      for (let i = 0; i < batch.length; i++) {
        vectors.push(data.slice(i * DIM, (i + 1) * DIM));
      }
    }
  } catch (err) {
    console.warn('[embeddings] embedFile failed — leaving prior vectors intact', err);
    return 0;
  }
  // Replace all rows for this file in one transaction.
  await db.transaction('rw', db.embeddings, async () => {
    await db.embeddings.where('fileId').equals(fileId).delete();
    const rows: DBEmbedding[] = chunks.map((c, i) => ({
      id: `${fileId}:${c.index}`,
      fileId,
      workspaceId,
      paragraphIndex: c.index,
      preview: c.preview,
      vector: vectors[i].buffer.slice(vectors[i].byteOffset, vectors[i].byteOffset + vectors[i].byteLength) as ArrayBuffer,
    }));
    await db.embeddings.bulkPut(rows);
  });
  return chunks.length;
}

/** Embed a single query string (for search) — returns the unit vector.
 *  Caps the query length so an oversized input can't overflow the model. */
export async function embedQuery(query: string): Promise<Float32Array> {
  const text = query.length > 600 ? query.slice(0, 600) : query;
  const data = await embedTexts([text]);
  return new Float32Array(data.slice(0, DIM));
}

export interface SimilarityHit {
  fileId: string;
  workspaceId: string;
  paragraphIndex: number;
  preview: string;
  score: number;        // cosine, [-1, 1] — but with normalized vectors, [0, 1] in practice
}

/**
 * Cosine-similarity search over every embedded paragraph in the given
 * workspace. Returns the top-K most similar paragraphs, sorted desc.
 * If `excludeFileId` is set, skip results from that file (used when
 * suggesting related notes to the file you're currently reading).
 */
export async function searchEmbeddings(
  workspaceId: string,
  queryVec: Float32Array,
  options: { topK?: number; excludeFileId?: string } = {},
): Promise<SimilarityHit[]> {
  const { topK = 10, excludeFileId } = options;
  const rows = await db.embeddings.where('workspaceId').equals(workspaceId).toArray();
  const hits: SimilarityHit[] = [];
  for (const r of rows) {
    if (excludeFileId && r.fileId === excludeFileId) continue;
    const v = new Float32Array(r.vector);
    let dot = 0;
    for (let i = 0; i < DIM; i++) dot += queryVec[i] * v[i];
    hits.push({
      fileId: r.fileId,
      workspaceId: r.workspaceId,
      paragraphIndex: r.paragraphIndex,
      preview: r.preview,
      score: dot,
    });
  }
  hits.sort((a, b) => b.score - a.score);
  // Dedupe — multiple paragraphs from the same file can dominate the topK.
  // Keep the highest-scoring paragraph per file.
  const seen = new Set<string>();
  const deduped: SimilarityHit[] = [];
  for (const h of hits) {
    if (seen.has(h.fileId)) continue;
    seen.add(h.fileId);
    deduped.push(h);
    if (deduped.length >= topK) break;
  }
  return deduped;
}

/** Find related notes to a given paragraph (used by the right-rail panel). */
export async function relatedToParagraph(
  workspaceId: string,
  fileId: string,
  paragraphText: string,
  topK = 5,
): Promise<SimilarityHit[]> {
  if (!paragraphText.trim()) return [];
  const queryVec = await embedQuery(paragraphText);
  return searchEmbeddings(workspaceId, queryVec, { topK, excludeFileId: fileId });
}



/**
 * Background-embed every file in the workspace that doesn't yet have
 * embeddings. Throttled — embeds one file per tick of the event loop so
 * the UI stays responsive. Returns when done.
 */
export async function backfillWorkspace(workspaceId: string): Promise<{ embedded: number; skipped: number }> {
  // Background backfill must stay offline until the user opts into AI.
  if (!isEmbeddingsOptedIn()) return { embedded: 0, skipped: 0 };
  const files = await db.files.where('workspaceId').equals(workspaceId).toArray();
  let embedded = 0;
  let skipped = 0;
  for (const f of files) {
    const existing = await db.embeddings.where('fileId').equals(f.id).count();
    if (existing > 0) { skipped++; continue; }
    await embedFile(f.id, workspaceId, f.content);
    embedded++;
    await new Promise((r) => setTimeout(r, 0));
  }
  return { embedded, skipped };
}
