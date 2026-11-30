import {
  describe,
  expect,
  it
} from 'vitest';

import {
  buildBlockMetadataCodeBlock,
  getOpeningHeading,
  hasHeading,
  isRightUnderHeading,
  placeBlockMetadata
} from './block-metadata.ts';

const CODE_BLOCK = '```advanced-metadata-cache\nstatus: done\n```';

describe('buildBlockMetadataCodeBlock', () => {
  it('should write the properties as YAML in an advanced-metadata-cache fence', () => {
    expect(buildBlockMetadataCodeBlock({ related: '[[Other]]', status: 'done' })).toBe(
      '```advanced-metadata-cache\nrelated: "[[Other]]"\nstatus: done\n```'
    );
  });

  it('should lengthen the fence past a backtick run inside a value', () => {
    expect(buildBlockMetadataCodeBlock({ code: 'a ```` b' })).toBe('`````advanced-metadata-cache\ncode: a ```` b\n`````');
  });
});

describe('getOpeningHeading', () => {
  it('should read the level and text of the heading the content opens with', () => {
    expect(getOpeningHeading('\n\n## Section A ##\ntext')).toEqual({ level: 2, text: 'Section A' });
  });

  it('should return null when the content opens with text', () => {
    expect(getOpeningHeading('text\n# A')).toBeNull();
  });

  it('should return null for blank content', () => {
    expect(getOpeningHeading('\n')).toBeNull();
  });
});

describe('hasHeading', () => {
  it('should find a heading of the same level and text', () => {
    expect(hasHeading('text\n## A\nmore', { level: 2, text: 'A' })).toBe(true);
  });

  it('should not match a heading of another level', () => {
    expect(hasHeading('# A', { level: 2, text: 'A' })).toBe(false);
  });

  it('should not match a heading of another text', () => {
    expect(hasHeading('## B\ntext', { level: 2, text: 'A' })).toBe(false);
  });
});

describe('isRightUnderHeading', () => {
  it('should be true when only blank lines follow a heading', () => {
    expect(isRightUnderHeading('intro\n## Section\n\n')).toBe(true);
  });

  it('should be true for a heading on the first line', () => {
    expect(isRightUnderHeading('# Title\n')).toBe(true);
  });

  it('should be false when text follows the heading', () => {
    expect(isRightUnderHeading('## Section\ntext\n')).toBe(false);
  });

  it('should be false for nothing before the insert point', () => {
    expect(isRightUnderHeading('')).toBe(false);
  });

  it('should be false for a frontmatter delimiter', () => {
    expect(isRightUnderHeading('---\na: 1\n---\n')).toBe(false);
  });

  it('should be false for a hashtag', () => {
    expect(isRightUnderHeading('#tag\n')).toBe(false);
  });
});

describe('placeBlockMetadata', () => {
  it('should put the block right under the heading the content opens with', () => {
    expect(placeBlockMetadata({ body: '\n## A\ntext', canPlaceAboveContent: true, codeBlock: CODE_BLOCK })).toBe(
      `\n## A\n${CODE_BLOCK}\ntext`
    );
  });

  it('should put the block above content that lands right under a heading', () => {
    expect(placeBlockMetadata({ body: 'text', canPlaceAboveContent: true, codeBlock: CODE_BLOCK })).toBe(`${CODE_BLOCK}\ntext`);
  });

  it('should return null when no heading can own the block', () => {
    expect(placeBlockMetadata({ body: 'text', canPlaceAboveContent: false, codeBlock: CODE_BLOCK })).toBeNull();
  });

  it('should return null for blank content with no heading above it', () => {
    expect(placeBlockMetadata({ body: '\n\n', canPlaceAboveContent: false, codeBlock: CODE_BLOCK })).toBeNull();
  });
});
