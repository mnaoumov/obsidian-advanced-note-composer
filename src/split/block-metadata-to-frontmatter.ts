/**
 * @file
 *
 * Turns the `Advanced Metadata Cache` block metadata of an extracted heading into the new note's properties
 * (discussion #319), the reverse of discussion #318.
 *
 * A block metadata code block describes the nearest block above it, so the one placed right under a heading
 * describes that heading and its section. When that heading becomes a note of its own, the note IS what the
 * block described, so its properties belong in the note's frontmatter. Only that one block moves: a block under
 * a sub-heading or after a paragraph still describes something that stays a block of the new note.
 */

import { ensureNonNullable } from '@mnaoumov/typescript-lib/type-guards';
import {
  parseYaml,
  stringifyYaml
} from 'obsidian';

import type { Frontmatter } from '../composers/frontmatter-merge.ts';

import {
  extractFrontmatter,
  mergeRecursively
} from '../composers/frontmatter-merge.ts';
import { getOpeningHeading } from '../merge/block-metadata.ts';

const BLOCK_METADATA_FENCE_OPEN_REG_EXP = /^ {0,3}(?<Fence>`{3,}|~{3,})[ \t]*advanced-metadata-cache[ \t]*$/;
const FENCE_CLOSE_REG_EXP = /^ {0,3}(?<Fence>`{3,}|~{3,})[ \t]*$/;

/**
 * What {@link convertOpeningBlockMetadataToFrontmatter} did.
 */
export enum BlockMetadataConversionKind {
  /**
   * The block was moved into the frontmatter.
   */
  Converted = 'Converted',

  /**
   * The block is there, but its YAML does not parse into a map of properties, so it was left as it is.
   */
  Invalid = 'Invalid',

  /**
   * No block metadata sits where it would describe the whole content.
   */
  None = 'None'
}

/**
 * The result of {@link convertOpeningBlockMetadataToFrontmatter}.
 */
export type BlockMetadataConversionResult = BlockMetadataConversionConverted | BlockMetadataConversionNotConverted;

interface BlockMetadataConversionConverted {
  /**
   * The content with the block gone and its properties in the frontmatter.
   */
  readonly content: string;
  readonly kind: BlockMetadataConversionKind.Converted;
}

interface BlockMetadataConversionNotConverted {
  readonly kind: BlockMetadataConversionKind.Invalid | BlockMetadataConversionKind.None;
}

interface FoundBlock {
  readonly endLineIndex: number;
  readonly startLineIndex: number;
  readonly yaml: string;
}

/**
 * Moves the block metadata that describes the whole content into its frontmatter.
 *
 * That block is the `advanced-metadata-cache` code block right under the heading the content opens with (only
 * blank lines between), or, when the content does not open with a heading, the one it opens with: the content
 * of a heading extracted without its heading line starts with that heading's block. The block's properties win
 * over the same keys of a frontmatter the content already carries, since they describe this content while that
 * frontmatter was copied from the note it came from.
 *
 * @param content - The content, frontmatter included.
 * @returns What was done, and the new content when the block was converted.
 */
export function convertOpeningBlockMetadataToFrontmatter(content: string): BlockMetadataConversionResult {
  const { content: body, frontmatter } = extractFrontmatter(content);
  const lines = body.split('\n');
  const block = findOpeningBlock(lines);
  if (!block) {
    return { kind: BlockMetadataConversionKind.None };
  }

  const properties = parseProperties(block.yaml);
  if (!properties) {
    return { kind: BlockMetadataConversionKind.Invalid };
  }

  lines.splice(block.startLineIndex, block.endLineIndex - block.startLineIndex + 1);
  // The block's own line is gone, so a blank line it leaves between two other blank lines (or at the top) goes
  // too, and the heading keeps exactly the spacing it had above the block.
  const index = block.startLineIndex;
  if (index === 0 || lines[index - 1]?.trim() === '') {
    const nextNonBlankLineIndex = findNonBlankLineIndex(lines, index);
    lines.splice(index, (nextNonBlankLineIndex === -1 ? lines.length : nextNonBlankLineIndex) - index);
  }

  const mergedFrontmatter = mergeRecursively({ newObject: properties, oldObject: { ...frontmatter } });
  const newBody = lines.join('\n');
  return {
    content: Object.keys(mergedFrontmatter).length === 0 ? newBody : `---\n${stringifyYaml(mergedFrontmatter)}---\n${newBody}`,
    kind: BlockMetadataConversionKind.Converted
  };
}

function findClosingFenceLineIndex(lines: readonly string[], openFence: string, startLineIndex: number): number {
  const offset = lines.slice(startLineIndex + 1).findIndex((line) => {
    const closeFence = FENCE_CLOSE_REG_EXP.exec(line)?.groups?.['Fence'];
    return closeFence?.startsWith(openFence.charAt(0)) === true && closeFence.length >= openFence.length;
  });
  return offset === -1 ? -1 : startLineIndex + 1 + offset;
}

function findNonBlankLineIndex(lines: readonly string[], startIndex: number): number {
  for (let index = startIndex; index < lines.length; index++) {
    if (lines[index]?.trim() !== '') {
      return index;
    }
  }
  return -1;
}

function findOpeningBlock(lines: readonly string[]): FoundBlock | null {
  const firstLineIndex = findNonBlankLineIndex(lines, 0);
  if (firstLineIndex === -1) {
    return null;
  }

  const startLineIndex = getOpeningHeading(ensureNonNullable(lines[firstLineIndex])) === null
    ? firstLineIndex
    : findNonBlankLineIndex(lines, firstLineIndex + 1);
  const openFence = BLOCK_METADATA_FENCE_OPEN_REG_EXP.exec(lines[startLineIndex] ?? '')?.groups?.['Fence'];
  if (openFence === undefined) {
    return null;
  }

  const endLineIndex = findClosingFenceLineIndex(lines, openFence, startLineIndex);
  if (endLineIndex === -1) {
    return null;
  }

  return {
    endLineIndex,
    startLineIndex,
    yaml: lines.slice(startLineIndex + 1, endLineIndex).join('\n')
  };
}

function parseProperties(yaml: string): Frontmatter | null {
  let parsed: unknown;
  try {
    parsed = parseYaml(yaml);
  } catch {
    return null;
  }

  // An empty block holds no properties, which is a valid answer rather than a broken one.
  if (parsed === null || parsed === undefined) {
    return {};
  }

  if (typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }

  return parsed as Frontmatter;
}
