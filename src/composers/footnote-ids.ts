/**
 * @file
 *
 * Renaming footnote ids at the offsets Obsidian's own parser reports, rather than wherever a `[^id]` pattern
 * matches. A `[^1]` inside a code span, a code block, math or a comment is text, not a footnote, so a regex over
 * the content rewrote it too.
 */

import type {
  App,
  CachedMetadata
} from 'obsidian';

import { parseMetadata } from '@mnaoumov/obsidian-lib/metadata-cache';

/**
 * The `[^` that opens a footnote label, before its id.
 */
const LABEL_PREFIX_LENGTH = '[^'.length;

/**
 * The `[^` and `]` around a footnote id in its label.
 */
const LABEL_DELIMITERS_LENGTH = '[^]'.length;

/**
 * Parameters for {@link renameFootnoteIds}.
 */
export interface RenameFootnoteIdsParams {
  /**
   * The Obsidian app instance, whose metadata parser finds the footnotes.
   */
  readonly app: App;

  /**
   * The markdown whose footnote ids are renamed.
   */
  readonly content: string;

  /**
   * The new id for each id to rename. An id that is not a key keeps its name.
   */
  readonly renameMap: ReadonlyMap<string, string>;
}

interface FootnoteIdEdit {
  readonly newId: string;
  readonly offset: number;
  readonly oldId: string;
}

/**
 * Collects the ids of every footnote reference and definition in a parsed note.
 *
 * @param cache - The note's cached metadata, or `null` when it has none.
 * @returns The footnote ids.
 */
export function getFootnoteIds(cache: CachedMetadata | null): Set<string> {
  return new Set([...(cache?.footnoteRefs ?? []), ...(cache?.footnotes ?? [])].map((footnote) => footnote.id));
}

/**
 * Renames the footnote ids of a markdown text, touching only the references and definitions Obsidian parses as
 * footnotes.
 *
 * @param params - The parameters.
 * @returns The content with its footnote ids renamed.
 */
export async function renameFootnoteIds(params: RenameFootnoteIdsParams): Promise<string> {
  const { app, content, renameMap } = params;
  if (renameMap.size === 0) {
    return content;
  }

  const cache = await parseMetadata(app, content);
  const edits: FootnoteIdEdit[] = [];
  for (const footnote of [...(cache.footnoteRefs ?? []), ...(cache.footnotes ?? [])]) {
    const newId = renameMap.get(footnote.id);
    if (newId === undefined) {
      continue;
    }
    const offset = footnote.position.start.offset;
    // Both a reference and a definition start with their label, `[^id]`; anything else is left as it is.
    if (content.slice(offset, offset + footnote.id.length + LABEL_DELIMITERS_LENGTH) !== `[^${footnote.id}]`) {
      continue;
    }
    edits.push({ newId, offset, oldId: footnote.id });
  }

  edits.sort((a, b) => b.offset - a.offset);
  let result = content;
  for (const edit of edits) {
    const idStart = edit.offset + LABEL_PREFIX_LENGTH;
    result = result.slice(0, idStart) + edit.newId + result.slice(idStart + edit.oldId.length);
  }
  return result;
}
