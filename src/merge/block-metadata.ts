/**
 * @file
 *
 * Turns a merged note's properties into an `Advanced Metadata Cache` block metadata code block (discussion #318).
 *
 * A block metadata code block describes the nearest block above it, and placed right under a heading it describes
 * that heading and its section. So the block is only ever written where a heading can own it: right under the
 * heading the merged content opens with, or, when the content lands right under a heading of the destination,
 * above the content. Where neither holds nothing could own the block, and the caller keeps the ordinary
 * frontmatter merge instead of inventing a heading.
 */

import { stringifyYaml } from 'obsidian';

import type { Frontmatter } from '../composers/frontmatter-merge.ts';

import { BLOCK_METADATA_CODE_BLOCK_LANGUAGE } from '../integrations/advanced-metadata-cache.ts';

const ATX_HEADING_LINE_REG_EXP = /^ {0,3}#{1,6}(?:[ \t]|$)/;
const BACKTICK_RUN_REG_EXP = /`+/g;
const CLOSING_HASHES_REG_EXP = /[ \t]+#+$/;
const LEADING_HASHES_REG_EXP = /^#+/;
const MIN_FENCE_LENGTH = 3;

/**
 * A heading line, as {@link getOpeningHeading} reads it.
 */
export interface OpeningHeading {
  readonly level: number;
  readonly text: string;
}

/**
 * Parameters for {@link placeBlockMetadata}.
 */
export interface PlaceBlockMetadataParams {
  /**
   * The merged content, without its frontmatter.
   */
  readonly body: string;

  /**
   * Whether the content lands right under a heading of the destination, so a block written above it describes
   * that heading.
   */
  readonly canPlaceAboveContent: boolean;

  /**
   * The block metadata code block, from {@link buildBlockMetadataCodeBlock}.
   */
  readonly codeBlock: string;
}

/**
 * Builds the block metadata code block holding the properties, written as YAML the way frontmatter is, so a quoted
 * `[[link]]` value stays a link.
 *
 * The fence is one backtick longer than the longest backtick run in the YAML, so a value holding backticks cannot
 * close it early.
 *
 * @param properties - The properties.
 * @returns The code block, without a trailing line break.
 */
export function buildBlockMetadataCodeBlock(properties: Frontmatter): string {
  const yaml = stringifyYaml(properties).trimEnd();
  const longestBacktickRun = Math.max(0, ...[...yaml.matchAll(BACKTICK_RUN_REG_EXP)].map((match) => match[0].length));
  const fence = '`'.repeat(Math.max(MIN_FENCE_LENGTH, longestBacktickRun + 1));
  return `${fence}${BLOCK_METADATA_CODE_BLOCK_LANGUAGE}\n${yaml}\n${fence}`;
}

/**
 * Reads the heading the content opens with: its first non-blank line, when that is an ATX heading.
 *
 * @param body - The content, without its frontmatter.
 * @returns The heading, or `null` when the content does not open with one.
 */
export function getOpeningHeading(body: string): null | OpeningHeading {
  const firstLine = body.split('\n').find((line) => line.trim() !== '');
  if (firstLine === undefined || !ATX_HEADING_LINE_REG_EXP.test(firstLine)) {
    return null;
  }

  const trimmedLine = firstLine.trim();
  const afterHashes = trimmedLine.replace(LEADING_HASHES_REG_EXP, '');
  return {
    level: trimmedLine.length - afterHashes.length,
    text: afterHashes.replace(CLOSING_HASHES_REG_EXP, '').trim()
  };
}

/**
 * Whether the text holds a heading line of this level and text. A line inside a code block counts too, which
 * errs on the side of the caller's fallback.
 *
 * @param content - The text.
 * @param heading - The heading.
 * @returns Whether the text holds the heading.
 */
export function hasHeading(content: string, heading: OpeningHeading): boolean {
  return content.split('\n').some((line) => {
    const lineHeading = getOpeningHeading(line);
    return lineHeading?.level === heading.level && lineHeading.text === heading.text;
  });
}

/**
 * Whether content inserted right after this text lands right under a heading: only blank lines lie between the
 * heading line and the end of the text.
 *
 * @param precedingText - The destination's text before the insert point.
 * @returns Whether the insert point is right under a heading.
 */
export function isRightUnderHeading(precedingText: string): boolean {
  const trimmedText = precedingText.trimEnd();
  const lastLine = trimmedText.slice(trimmedText.lastIndexOf('\n') + 1);
  return ATX_HEADING_LINE_REG_EXP.test(lastLine);
}

/**
 * Puts the block metadata code block where a heading owns it.
 *
 * @param params - The parameters.
 * @returns The content with the block in place, or `null` when no heading could own it.
 */
export function placeBlockMetadata(params: PlaceBlockMetadataParams): null | string {
  const { body, canPlaceAboveContent, codeBlock } = params;
  const lines = body.split('\n');
  const firstLineIndex = lines.findIndex((line) => line.trim() !== '');
  // `-1` when every line is blank, and `lines[-1]` is then `undefined`.
  const firstLine = lines[firstLineIndex];
  if (firstLine !== undefined && ATX_HEADING_LINE_REG_EXP.test(firstLine)) {
    lines.splice(firstLineIndex + 1, 0, codeBlock);
    return lines.join('\n');
  }

  return canPlaceAboveContent ? `${codeBlock}\n${body}` : null;
}
