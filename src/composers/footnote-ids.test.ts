import type {
  App,
  CachedMetadata,
  FootnoteCache,
  FootnoteRefCache
} from 'obsidian';

import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import {
  describe,
  expect,
  it,
  vi
} from 'vitest';

import {
  getFootnoteIds,
  renameFootnoteIds
} from './footnote-ids.ts';

function at(id: string, start: number, end: number): FootnoteCache & FootnoteRefCache {
  return { id, position: { end: { col: end, line: 0, offset: end }, start: { col: start, line: 0, offset: start } } };
}

function createApp(cache: CachedMetadata | undefined): App {
  return castTo<App>({ metadataCache: { computeMetadataAsync: vi.fn().mockResolvedValue(cache) } });
}

describe('getFootnoteIds', () => {
  it('should collect the ids of references and definitions', () => {
    expect(getFootnoteIds({ footnoteRefs: [at('a', 0, 4)], footnotes: [at('b', 5, 9)] })).toEqual(new Set(['a', 'b']));
  });

  it('should answer no ids for a note without metadata', () => {
    expect(getFootnoteIds(null)).toEqual(new Set());
  });
});

describe('renameFootnoteIds', () => {
  it('should rename references and definitions and leave the code span alone', async () => {
    const content = 'x[^1] `[^1]`\n\n[^1]: def';
    const app = createApp({ footnoteRefs: [at('1', 1, 5)], footnotes: [at('1', 14, 23)] });

    expect(await renameFootnoteIds({ app, content, renameMap: new Map([['1', '1-1']]) })).toBe('x[^1-1] `[^1]`\n\n[^1-1]: def');
  });

  it('should leave ids missing from the map as they are', async () => {
    const content = 'x[^a] y[^b]';
    const app = createApp({ footnoteRefs: [at('a', 1, 5), at('b', 7, 11)] });

    expect(await renameFootnoteIds({ app, content, renameMap: new Map([['b', 'c']]) })).toBe('x[^a] y[^c]');
  });

  it('should skip a footnote whose offset does not hold its label', async () => {
    const content = 'x[^a]';
    const app = createApp({ footnoteRefs: [at('a', 0, 4)] });

    expect(await renameFootnoteIds({ app, content, renameMap: new Map([['a', 'b']]) })).toBe('x[^a]');
  });

  it('should leave content with no footnotes untouched', async () => {
    const app = createApp(undefined);

    expect(await renameFootnoteIds({ app, content: '`[^a]`', renameMap: new Map([['a', 'b']]) })).toBe('`[^a]`');
  });

  it('should not parse when nothing is renamed', async () => {
    const app = createApp(undefined);

    expect(await renameFootnoteIds({ app, content: 'x[^a]', renameMap: new Map() })).toBe('x[^a]');
    expect(app.metadataCache.computeMetadataAsync).not.toHaveBeenCalled();
  });
});
