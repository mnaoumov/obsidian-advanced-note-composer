import {
  describe,
  expect,
  it
} from 'vitest';

import {
  BlockMetadataConversionKind,
  convertOpeningBlockMetadataToFrontmatter
} from './block-metadata-to-frontmatter.ts';

const BLOCK = '```advanced-metadata-cache\nstatus: done\nrelated: "[[Other]]"\n```';

describe('convertOpeningBlockMetadataToFrontmatter', () => {
  it('should move the block right under the opening heading into the frontmatter', () => {
    expect(convertOpeningBlockMetadataToFrontmatter(`# A\n${BLOCK}\n\nText`)).toEqual({
      content: '---\nstatus: done\nrelated: "[[Other]]"\n---\n# A\n\nText',
      kind: BlockMetadataConversionKind.Converted
    });
  });

  it('should look past blank lines between the heading and the block, and keep the heading\'s spacing', () => {
    expect(convertOpeningBlockMetadataToFrontmatter(`\n## A\n\n${BLOCK}\n\nText`)).toEqual({
      content: '---\nstatus: done\nrelated: "[[Other]]"\n---\n\n## A\n\nText',
      kind: BlockMetadataConversionKind.Converted
    });
  });

  it('should move the block the content opens with when there is no heading line', () => {
    expect(convertOpeningBlockMetadataToFrontmatter(`${BLOCK}\n\nText`)).toEqual({
      content: '---\nstatus: done\nrelated: "[[Other]]"\n---\nText',
      kind: BlockMetadataConversionKind.Converted
    });
  });

  it('should drop the blank lines a block leaves at the end of content that held nothing else', () => {
    expect(convertOpeningBlockMetadataToFrontmatter('```advanced-metadata-cache\nstatus: done\n```\n\n')).toEqual({
      content: '---\nstatus: done\n---\n',
      kind: BlockMetadataConversionKind.Converted
    });
  });

  it('should leave a block under a sub-heading alone', () => {
    const content = `# A\n\nText\n\n## B\n${BLOCK}`;
    expect(convertOpeningBlockMetadataToFrontmatter(content)).toEqual({ kind: BlockMetadataConversionKind.None });
  });

  it('should only move the opening block, not the ones after it', () => {
    const subBlock = '```advanced-metadata-cache\nstatus: draft\n```';
    expect(convertOpeningBlockMetadataToFrontmatter(`# A\n${BLOCK}\n## B\n${subBlock}`)).toEqual({
      content: `---\nstatus: done\nrelated: "[[Other]]"\n---\n# A\n## B\n${subBlock}`,
      kind: BlockMetadataConversionKind.Converted
    });
  });

  it('should leave a block after a paragraph alone', () => {
    expect(convertOpeningBlockMetadataToFrontmatter(`Text\n${BLOCK}`)).toEqual({ kind: BlockMetadataConversionKind.None });
  });

  it('should leave a code block of another language alone', () => {
    expect(convertOpeningBlockMetadataToFrontmatter('# A\n```yaml\nstatus: done\n```')).toEqual({ kind: BlockMetadataConversionKind.None });
  });

  it('should answer none for blank content and for a heading with nothing under it', () => {
    expect(convertOpeningBlockMetadataToFrontmatter('\n\n')).toEqual({ kind: BlockMetadataConversionKind.None });
    expect(convertOpeningBlockMetadataToFrontmatter('# A\n')).toEqual({ kind: BlockMetadataConversionKind.None });
  });

  it('should leave a block that is never closed alone', () => {
    expect(convertOpeningBlockMetadataToFrontmatter('# A\n```advanced-metadata-cache\nstatus: done\n')).toEqual({
      kind: BlockMetadataConversionKind.None
    });
  });

  it('should close a fence only with the same character and at least the same length', () => {
    const content = '# A\n~~~~advanced-metadata-cache\nnote: |\n  ```\n  ~~~\nstatus: done\n~~~~\nText';
    expect(convertOpeningBlockMetadataToFrontmatter(content)).toEqual({
      content: '---\nnote: |\n  ```\n  ~~~\nstatus: done\n---\n# A\nText',
      kind: BlockMetadataConversionKind.Converted
    });
  });

  it('should report a block whose YAML does not parse', () => {
    expect(convertOpeningBlockMetadataToFrontmatter('# A\n```advanced-metadata-cache\nstatus: [done\n```')).toEqual({
      kind: BlockMetadataConversionKind.Invalid
    });
  });

  it('should report a block that holds a list or a scalar rather than properties', () => {
    expect(convertOpeningBlockMetadataToFrontmatter('# A\n```advanced-metadata-cache\n- a\n- b\n```')).toEqual({
      kind: BlockMetadataConversionKind.Invalid
    });
    expect(convertOpeningBlockMetadataToFrontmatter('# A\n```advanced-metadata-cache\njust text\n```')).toEqual({
      kind: BlockMetadataConversionKind.Invalid
    });
  });

  it('should drop an empty block and write no frontmatter for it', () => {
    expect(convertOpeningBlockMetadataToFrontmatter('# A\n```advanced-metadata-cache\n```\nText')).toEqual({
      content: '# A\nText',
      kind: BlockMetadataConversionKind.Converted
    });
  });

  it('should merge into the frontmatter the content carries, the block winning on a shared key', () => {
    const content = `---\nstatus: open\nsource: note\n---\n# A\n${BLOCK}`;
    expect(convertOpeningBlockMetadataToFrontmatter(content)).toEqual({
      content: '---\nstatus: done\nsource: note\nrelated: "[[Other]]"\n---\n# A',
      kind: BlockMetadataConversionKind.Converted
    });
  });
});
