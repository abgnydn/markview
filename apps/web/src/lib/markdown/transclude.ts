// SPDX-License-Identifier: Apache-2.0

/**
 * Transclusion — `![[note]]` embeds another note's content inline, and
 * `![[note#Heading]]` embeds just that section. (`[[note]]` without the `!`
 * stays a regular wikilink.) Expansion is recursive with a depth + cycle
 * guard so a note embedding itself can't loop forever.
 *
 * The actual note lookup is injected as a resolver so this stays pure and
 * testable; the viewer wires it to the workspace's IndexedDB files.
 */

import { taskToggleOffsets, type TaskOrigin } from './tasks';

export type TranscludeResolver = (name: string, heading?: string) => Promise<string | null>;

/** Full source of a note matched by a transclusion, including its file id. */
export interface TransclusionSource {
  fileId: string;
  content: string;
}

/** Resolve `![[name]]` to the target's full source; the expander handles #heading. */
export type TransclusionSourceResolver = (name: string) => Promise<TransclusionSource | null>;

export interface TrackedExpansion {
  markdown: string;
  /** One entry per rendered task checkbox, in document order. */
  taskOrigins: (TaskOrigin | null)[];
}

const MAX_DEPTH = 4;

interface SectionRange {
  text: string;
  /** Offset in `md` corresponding to `text[0]`. */
  start: number;
}

/**
 * Locate the section under `heading` (inclusive of the heading line) up to
 * the next same-or-higher-level heading, preserving its offset in `md`.
 */
function extractSectionRange(md: string, heading: string): SectionRange | null {
  const norm = (s: string) => s.replace(/[#*_`~]/g, '').trim().toLowerCase();
  const target = norm(heading);
  const lines = md.split('\n');
  let start = -1;
  let level = 0;
  for (let i = 0; i < lines.length; i++) {
    const h = lines[i].match(/^(#{1,6})\s+(.*)$/);
    if (h && norm(h[2]) === target) { start = i; level = h[1].length; break; }
  }
  if (start === -1) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const h = lines[i].match(/^(#{1,6})\s+/);
    if (h && h[1].length <= level) { end = i; break; }
  }
  const lineStarts: number[] = [];
  let offset = 0;
  for (let i = 0; i < lines.length; i++) {
    lineStarts.push(offset);
    offset += lines[i].length + 1;
  }
  const rawStart = lineStarts[start];
  const rawEnd = end < lines.length ? lineStarts[end] - 1 : md.length;
  const raw = md.slice(rawStart, rawEnd);
  const lead = raw.length - raw.trimStart().length;
  return { text: raw.trim(), start: rawStart + lead };
}

/**
 * Return the markdown of the section under `heading` (inclusive of the
 * heading line) up to the next same-or-higher-level heading. Empty string
 * if the heading isn't found.
 */
export function extractSection(md: string, heading: string): string {
  return extractSectionRange(md, heading)?.text ?? '';
}

/** True if the content contains at least one `![[...]]` transclusion. */
export function hasTransclusion(content: string): boolean {
  return /!\[\[[^\]]+\]\]/.test(content);
}

/** Expand every `![[note]]` / `![[note#heading]]` in `content`. */
export async function expandTransclusions(
  content: string,
  resolve: TranscludeResolver,
  depth = 0,
  seen: Set<string> = new Set(),
): Promise<string> {
  if (depth > MAX_DEPTH) return content;
  const re = /!\[\[\s*([^\]#|]+?)\s*(?:#\s*([^\]|]+?)\s*)?\]\]/g;
  let out = '';
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content)) !== null) {
    out += content.slice(last, m.index);
    const name = m[1].trim();
    const heading = m[2]?.trim();
    const key = `${name.toLowerCase()}#${(heading ?? '').toLowerCase()}`;
    if (seen.has(key)) {
      out += `*(circular embed: ${name})*`;
    } else {
      const raw = await resolve(name, heading);
      if (raw == null) {
        out += `> [!WARNING]\n> Embedded note not found: ${name}`;
      } else {
        const next = new Set(seen);
        next.add(key);
        out += await expandTransclusions(raw, resolve, depth + 1, next);
      }
    }
    last = m.index + m[0].length;
  }
  out += content.slice(last);
  return out;
}

interface MappedPiece {
  text: string;
  origin: { sourceId: string | null; startOffset: number } | null;
}

async function expandTrackedPieces(
  content: string,
  sourceId: string | null,
  baseOffset: number,
  resolve: TransclusionSourceResolver,
  depth: number,
  seen: Set<string>,
): Promise<MappedPiece[]> {
  if (depth > MAX_DEPTH) {
    return [{ text: content, origin: { sourceId, startOffset: baseOffset } }];
  }
  const re = /!\[\[\s*([^\]#|]+?)\s*(?:#\s*([^\]|]+?)\s*)?\]\]/g;
  const pieces: MappedPiece[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content)) !== null) {
    if (m.index > last) {
      pieces.push({
        text: content.slice(last, m.index),
        origin: { sourceId, startOffset: baseOffset + last },
      });
    }
    const name = m[1].trim();
    const heading = m[2]?.trim();
    const key = `${name.toLowerCase()}#${(heading ?? '').toLowerCase()}`;
    if (seen.has(key)) {
      pieces.push({ text: `*(circular embed: ${name})*`, origin: null });
    } else {
      const resolved = await resolve(name);
      if (resolved == null) {
        pieces.push({
          text: `> [!WARNING]\n> Embedded note not found: ${name}`,
          origin: null,
        });
      } else {
        const range = heading ? extractSectionRange(resolved.content, heading) : null;
        const childText = heading ? (range?.text ?? '') : resolved.content;
        const childBase = heading ? (range?.start ?? 0) : 0;
        const next = new Set(seen);
        next.add(key);
        const childPieces = await expandTrackedPieces(
          childText,
          resolved.fileId,
          childBase,
          resolve,
          depth + 1,
          next,
        );
        pieces.push(...childPieces);
      }
    }
    last = m.index + m[0].length;
  }
  if (last < content.length) {
    pieces.push({
      text: content.slice(last),
      origin: { sourceId, startOffset: baseOffset + last },
    });
  }
  return pieces;
}

/**
 * Expand transclusions while recording the true source file + offset of
 * every task checkbox in the rendered document order. Checkbox toggles use
 * these origins instead of applying the rendered index to the active file
 * (which would corrupt an unrelated task when an embedded note contains
 * tasks). `rootOffset` lets the root task offsets point into the full
 * source when the renderer receives frontmatter-stripped content.
 */
export async function expandTransclusionsTracked(
  content: string,
  resolve: TransclusionSourceResolver,
  options: { rootOffset?: number } = {},
): Promise<TrackedExpansion> {
  const pieces = await expandTrackedPieces(
    content,
    null,
    options.rootOffset ?? 0,
    resolve,
    0,
    new Set(),
  );
  let markdown = '';
  const chunks: {
    start: number;
    end: number;
    origin: { sourceId: string | null; startOffset: number } | null;
  }[] = [];
  for (const piece of pieces) {
    if (!piece.text) continue;
    const start = markdown.length;
    markdown += piece.text;
    chunks.push({ start, end: markdown.length, origin: piece.origin });
  }
  const taskOrigins: (TaskOrigin | null)[] = [];
  let chunkIndex = 0;
  for (const offset of taskToggleOffsets(markdown)) {
    while (chunkIndex < chunks.length && chunks[chunkIndex].end <= offset) chunkIndex++;
    const chunk = chunks[chunkIndex];
    if (!chunk || offset < chunk.start || !chunk.origin) {
      taskOrigins.push(null);
      continue;
    }
    taskOrigins.push({
      sourceId: chunk.origin.sourceId,
      offset: chunk.origin.startOffset + (offset - chunk.start),
    });
  }
  return { markdown, taskOrigins };
}

/** Minimal file shape needed to match a `![[name]]` transclusion target. */
export interface TransclusionFile {
  id: string;
  filename: string;
  displayName: string;
}

/**
 * Find the file a `![[name]]` / `![[name.md]]` transclusion refers to
 * (display name, filename, or filename + `.md`, case-insensitive).
 */
export function findTransclusionTarget<T extends TransclusionFile>(
  files: readonly T[],
  name: string,
): T | undefined {
  const lc = name.toLowerCase();
  return files.find((f) =>
    (f.displayName || '').toLowerCase() === lc ||
    f.filename.toLowerCase() === lc ||
    f.filename.toLowerCase() === `${lc}.md`,
  );
}

/**
 * Resolve a transclusion from an in-memory file list + content reader.
 * Used for collab guests, whose shared files live in the Y.Doc (Y.Texts)
 * rather than the visitor's local IndexedDB workspace.
 */
export function resolveTransclusionFromFiles(
  files: readonly TransclusionFile[],
  readContent: (fileId: string) => string | null | undefined,
  name: string,
  heading?: string,
): string | null {
  const match = findTransclusionTarget(files, name);
  if (!match) return null;
  const content = readContent(match.id) ?? '';
  return heading ? extractSection(content, heading) : content;
}
