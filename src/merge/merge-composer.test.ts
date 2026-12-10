import type { GetAvailablePathForAttachmentsExtendedFunctionParams } from '@mnaoumov/obsidian-lib/attachment-path';
import type { ConsoleDebugComponent } from '@mnaoumov/obsidian-lib/components/console-debug-component';
import type {
  PluginNoticeComponent,
  PluginNoticeComponentShowNoticeAfterDelayParams
} from '@mnaoumov/obsidian-lib/components/plugin-notice-component';
import type { GenericObject } from '@mnaoumov/typescript-lib/type-guards';
import type {
  App as AppOriginal,
  Plugin,
  TFile,
  WorkspaceLeaf
} from 'obsidian';

import { getPath } from '@mnaoumov/obsidian-lib/file-system';
import { getFrontmatterSafe } from '@mnaoumov/obsidian-lib/metadata-cache';
import { publishPluginApi } from '@mnaoumov/obsidian-lib/plugin/plugin-api';
import { ResourceLockComponent } from '@mnaoumov/obsidian-lib/resource-lock';
import { VaultTransaction } from '@mnaoumov/obsidian-lib/vault-transaction';
import { invokeAsyncSafely } from '@mnaoumov/typescript-lib/async';
import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import { ensureNonNullable } from '@mnaoumov/typescript-lib/type-guards';
import { strictProxy } from '@mnaoumov/typescript-test-toolkit/strict-proxy';
import { Component } from 'obsidian';
import { App } from 'obsidian-test-mocks/obsidian';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import type { ExtractFrontmatterResult } from '../composers/frontmatter-merge.ts';
import type { PluginSettingsComponent } from '../settings/plugin-settings-component.ts';
import type { PluginSettings } from '../settings/plugin-settings.ts';

import { extractFrontmatter } from '../composers/frontmatter-merge.ts';
import {
  publishCustomAttachmentLocationStub,
  revokeCustomAttachmentLocationStubs
} from '../integrations/custom-attachment-location-stub.ts';
import { FrontmatterMergeStrategy } from '../settings/plugin-settings.ts';
import { MergeComposer } from './merge-composer.ts';

interface AbortableComposer {
  readonly abortController: AbortController;
}

// Return-value stubs for the two metadata reads test-mocks does not fully model: the backlink index
// (getBacklinksForFileSafe) and frontmatter extraction (getFrontmatterSafe). getCacheSafe runs for
// REAL against test-mocks' synchronous indexer, so editReferences sees the target's links; the vault, lock,
// transaction, and link rewriting are all real too.
vi.mock('@mnaoumov/obsidian-lib/metadata-cache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@mnaoumov/obsidian-lib/metadata-cache')>()),
  getBacklinksForFileSafe: vi.fn().mockResolvedValue(new Map()),
  getFrontmatterSafe: vi.fn().mockResolvedValue({})
}));

// UI-rendering helpers used only by the composer's notices — stub their return so link rendering does not
// reach into unmocked App internals (embedRegistry). Not the behavior under test.
vi.mock('@mnaoumov/typescript-lib/html-element', () => ({
  createFragmentAsync: vi.fn().mockImplementation((callback: (f: DocumentFragment) => Promise<void>) => {
    const fragment = createFragment();
    return callback(fragment).then(() => fragment);
  })
}));

vi.mock('@mnaoumov/obsidian-lib/markdown', () => ({
  renderInternalLink: vi.fn().mockResolvedValue(createSpan())
}));

let app: AppOriginal;
const permanentLinksProviders: Component[] = [];

afterEach(() => {
  for (const provider of permanentLinksProviders.splice(0)) {
    provider.unload();
  }
});

function publishPermanentLinks(moveKeys: (fromFile: TFile, toFile: TFile) => Promise<void>, apiVersion = '1.1.0'): void {
  const component = new Component();
  component.load();
  permanentLinksProviders.push(component);
  publishPluginApi({
    api: { moveKeys },
    apiVersion,
    component,
    plugin: strictProxy<Plugin>({ manifest: { author: 'test', description: 'test', id: 'permanent-links', minAppVersion: '1.0.0', name: 'Permanent Links', version: '1.1.0' } })
  });
}

afterEach(() => {
  revokeCustomAttachmentLocationStubs();
});
let resourceLockComponent: ResourceLockComponent;

beforeEach(() => {
  app = App.createConfigured__({
    files: {
      'source.md': 'source body',
      'target.md': 'target body'
    }
  }).asOriginalType__();
  resourceLockComponent = new ResourceLockComponent(app, 'test-plugin');
  resourceLockComponent.load();
});

afterEach(() => {
  resourceLockComponent.unload();
  vi.restoreAllMocks();
});

function createComposer(settingsOverrides?: Partial<PluginSettings>, isNewTargetFile = false, shouldMergeAtSourceLink = false): MergeComposer {
  return new MergeComposer({
    app,
    consoleDebugComponent: strictProxy<ConsoleDebugComponent>({ consoleDebug: vi.fn() }),
    isNewTargetFile,
    pluginNoticeComponent: createPluginNoticeComponentStub(),
    pluginSettingsComponent: createPluginSettingsComponentStub(settingsOverrides),
    resourceLockComponent,
    shouldMergeAtSourceLink,
    sourceFile: getSourceFile(),
    targetFile: getTargetFile()
  });
}

function createPluginNoticeComponentStub(): PluginNoticeComponent {
  return strictProxy<PluginNoticeComponent>({
    showNotice: vi.fn(),
    showNoticeAfterDelay: vi.fn().mockImplementation((params: PluginNoticeComponentShowNoticeAfterDelayParams) => {
      // Invoke the lazy content builder so the progress-notice content is exercised (it would only run
      // in the real component after the delay elapses); fire-and-forget — its result is not under test.
      invokeAsyncSafely(async () => {
        await castTo<() => Promise<unknown>>(params.content)();
      });
      return { setContent: vi.fn(), [Symbol.dispose]: vi.fn() };
    })
  });
}

function createPluginSettingsComponentStub(overrides?: Partial<PluginSettings>): PluginSettingsComponent {
  return strictProxy<PluginSettingsComponent>({
    settings: strictProxy<PluginSettings>({
      attachmentExtensions: ['.excalidraw.md'],
      defaultFrontmatterMergeStrategy: FrontmatterMergeStrategy.MergeAndPreferNewValues,
      isPathIgnored: () => false,
      mergeTemplate: '{{content}}',
      reorderedFolderNameTemplate: '{{index}}. {{safeFolderName}}',
      shouldAddMergedNoteNameToAliases: false,
      shouldBlockVaultDuringOperations: false,
      shouldFixFootnotesByDefault: false,
      shouldMergeHeadingsByDefault: false,
      shouldMoveAttachmentsWhenMergingFile: false,
      shouldOpenNoteAfterMerge: false,
      shouldRunTemplaterOnDestinationFile: false,
      shouldShowOperationNotices: true,
      shouldUseSourceTitleWhenTargetHasNoTitle: false,
      ...overrides
    })
  });
}

function getSourceFile(): TFile {
  return ensureNonNullable(app.vault.getFileByPath('source.md'));
}

function getTargetFile(): TFile {
  return ensureNonNullable(app.vault.getFileByPath('target.md'));
}

describe('MergeComposer', () => {
  // Discussion #310: the way back from an extract is a merge into the place the extract's residual link holds.
  describe('merge at the link to the source', () => {
    it('should put the source in place of its sole link, dropping the template\'s padding line breaks', async () => {
      await app.vault.modify(getTargetFile(), 'before\n[[source]]\nafter');

      await createComposer({ mergeTemplate: '\n\n{{content}}\n\n' }, false, true).mergeFile();

      expect(extractFrontmatter(await app.vault.adapter.read('target.md')).content).toBe('before\nsource body\nafter');
      expect(await app.vault.adapter.exists('source.md')).toBe(false);
    });

    it('should write the heading the link sits under once when the source opens with it and headings merge', async () => {
      await app.vault.modify(getSourceFile(), '## Example\n\nsource body');
      await app.vault.modify(getTargetFile(), 'before\n\n## Example\n\n[[source]]\nafter');

      await createComposer({ shouldMergeHeadingsByDefault: true }, false, true).mergeFile();

      expect(extractFrontmatter(await app.vault.adapter.read('target.md')).content).toBe('before\n\n## Example\n\nsource body\nafter');
    });

    it('should keep both headings when headings do not merge', async () => {
      await app.vault.modify(getSourceFile(), '## Example\n\nsource body');
      await app.vault.modify(getTargetFile(), '## Example\n\n[[source]]');

      await createComposer(undefined, false, true).mergeFile();

      expect(extractFrontmatter(await app.vault.adapter.read('target.md')).content).toBe('## Example\n\n## Example\n\nsource body');
    });

    it('should replace an embed the same way', async () => {
      await app.vault.modify(getTargetFile(), 'before\n![[source]]\nafter');

      await createComposer(undefined, false, true).mergeFile();

      expect(extractFrontmatter(await app.vault.adapter.read('target.md')).content).toBe('before\nsource body\nafter');
    });

    it('should append as usual when the target links to the source twice', async () => {
      app.vault.setConfig('newLinkFormat', 'absolute');
      app.vault.setConfig('useMarkdownLinks', false);
      await app.vault.modify(getTargetFile(), '[[source]]\n[[source]]');

      await createComposer(undefined, false, true).mergeFile();

      const content = await app.vault.adapter.read('target.md');
      expect(content.endsWith('source body')).toBe(true);
    });

    it('should leave the link alone when merging at the link is off', async () => {
      app.vault.setConfig('newLinkFormat', 'absolute');
      app.vault.setConfig('useMarkdownLinks', false);
      await app.vault.modify(getTargetFile(), 'before\n[[source]]\nafter');

      await createComposer(undefined, false, false).mergeFile();

      const content = await app.vault.adapter.read('target.md');
      expect(extractFrontmatter(content).content.startsWith('before\n')).toBe(true);
      expect(content.endsWith('source body')).toBe(true);
    });
  });

  // Discussion #318: the merged note's properties describe the section it becomes, so they can go into a block
  // metadata code block under its heading instead of into the destination's frontmatter.
  describe('convert source properties to block metadata', () => {
    const SOURCE_PROPERTIES = '---\nrelated: "[[Other]]"\nstatus: done\n---\n';
    const CODE_BLOCK = '```advanced-metadata-cache\nrelated: "[[Other]]"\nstatus: done\n```';

    let showNotice: ReturnType<typeof vi.fn<PluginNoticeComponent['showNotice']>>;

    function createConvertingComposer(settingsOverrides?: Partial<PluginSettings>, shouldMergeAtSourceLink = true): MergeComposer {
      showNotice = vi.fn<PluginNoticeComponent['showNotice']>();
      return new MergeComposer({
        app,
        consoleDebugComponent: strictProxy<ConsoleDebugComponent>({ consoleDebug: vi.fn() }),
        isNewTargetFile: false,
        pluginNoticeComponent: strictProxy<PluginNoticeComponent>({
          showNotice,
          showNoticeAfterDelay: vi.fn().mockReturnValue({ setContent: vi.fn(), [Symbol.dispose]: vi.fn() })
        }),
        pluginSettingsComponent: createPluginSettingsComponentStub(settingsOverrides),
        resourceLockComponent,
        shouldConvertSourceFrontmatterToBlockMetadata: true,
        shouldMergeAtSourceLink,
        sourceFile: getSourceFile(),
        targetFile: getTargetFile()
      });
    }

    function isFallbackNoticeShown(): boolean {
      return showNotice.mock.calls.some(([message]) => typeof message === 'string' && message.startsWith('Merged the properties of source into the destination\'s properties'));
    }

    async function readTargetBody(): Promise<string> {
      const target = await readTarget();
      return target.content;
    }

    async function readTarget(): Promise<ExtractFrontmatterResult> {
      return extractFrontmatter(await app.vault.adapter.read('target.md'));
    }

    beforeEach(() => {
      app.vault.setConfig('newLinkFormat', 'absolute');
      app.vault.setConfig('useMarkdownLinks', false);
    });

    it('should put the block right under the heading the source opens with and keep the target\'s properties', async () => {
      vi.mocked(getFrontmatterSafe).mockResolvedValueOnce({ kept: 1 });
      await app.vault.modify(getSourceFile(), `${SOURCE_PROPERTIES}## Example\n\nsource body`);
      await app.vault.modify(getTargetFile(), '---\nkept: 1\n---\nbefore\n[[source]]\nafter');

      // `Replace with new properties` would empty the target's properties if the strategy ran on the source's.
      await createConvertingComposer({ defaultFrontmatterMergeStrategy: FrontmatterMergeStrategy.ReplaceWithNewFrontmatter }).mergeFile();

      const target = await readTarget();
      expect(target.content).toBe(`before\n## Example\n${CODE_BLOCK}\n\nsource body\nafter`);
      expect(target.frontmatter).toEqual({ kept: 1 });
      expect(isFallbackNoticeShown()).toBe(false);
    });

    it('should put the block above the content when the link sits right under a heading', async () => {
      await app.vault.modify(getSourceFile(), `${SOURCE_PROPERTIES}source body`);
      await app.vault.modify(getTargetFile(), '## Example\n\n[[source]]\nafter');

      await createConvertingComposer().mergeFile();

      expect(await readTargetBody()).toBe(`## Example\n\n${CODE_BLOCK}\nsource body\nafter`);
    });

    it('should put the block above content appended right under the target\'s last heading', async () => {
      await app.vault.modify(getSourceFile(), `${SOURCE_PROPERTIES}source body`);
      await app.vault.modify(getTargetFile(), 'intro\n## Example\n');

      await createConvertingComposer({ mergeTemplate: '\n{{content}}' }, false).mergeFile();

      expect(await readTargetBody()).toBe(`intro\n## Example\n\n${CODE_BLOCK}\nsource body`);
    });

    it('should merge the properties as frontmatter and say so when no heading can own the block', async () => {
      await app.vault.modify(getSourceFile(), `${SOURCE_PROPERTIES}source body`);
      await app.vault.modify(getTargetFile(), 'target body');

      await createConvertingComposer(undefined, false).mergeFile();

      const target = await readTarget();
      expect(target.content).not.toContain('advanced-metadata-cache');
      expect(target.frontmatter).toEqual({ related: '[[Other]]', status: 'done' });
      expect(isFallbackNoticeShown()).toBe(true);
    });

    it('should not put the block above content the template writes text before', async () => {
      await app.vault.modify(getSourceFile(), `${SOURCE_PROPERTIES}source body`);
      await app.vault.modify(getTargetFile(), '## Example\n');

      await createConvertingComposer({ mergeTemplate: 'From source:\n{{content}}' }, false).mergeFile();

      expect(await readTargetBody()).not.toContain('advanced-metadata-cache');
      expect(isFallbackNoticeShown()).toBe(true);
    });

    it('should not put the block above content when the template has no content token', async () => {
      await app.vault.modify(getSourceFile(), `${SOURCE_PROPERTIES}source body`);
      await app.vault.modify(getTargetFile(), '## Example\n');

      await createConvertingComposer({ mergeTemplate: 'nothing' }, false).mergeFile();

      expect(isFallbackNoticeShown()).toBe(true);
    });

    it('should write no block and no notice for a source with no properties', async () => {
      await app.vault.modify(getSourceFile(), 'source body');
      await app.vault.modify(getTargetFile(), '## Example\n\n[[source]]');

      await createConvertingComposer().mergeFile();

      expect(await readTargetBody()).toBe('## Example\n\nsource body');
      expect(isFallbackNoticeShown()).toBe(false);
    });

    it('should put the block under a new section\'s heading in the heading-aware merge', async () => {
      await app.vault.modify(getSourceFile(), `${SOURCE_PROPERTIES}## New\n\nsource body`);
      await app.vault.modify(getTargetFile(), '## Old\n\ntarget body\n');

      await createConvertingComposer({ shouldMergeHeadingsByDefault: true }, false).mergeFile();

      const { content } = await readTarget();
      expect(content).toMatch(/## New\n+```advanced-metadata-cache\n/);
      expect(isFallbackNoticeShown()).toBe(false);
    });

    it('should merge the properties as frontmatter when the heading-aware merge pours the section into the target\'s', async () => {
      await app.vault.modify(getSourceFile(), `${SOURCE_PROPERTIES}## Old\n\nsource body`);
      await app.vault.modify(getTargetFile(), '## Old\n\ntarget body\n');

      await createConvertingComposer({ shouldMergeHeadingsByDefault: true }, false).mergeFile();

      expect(await readTargetBody()).not.toContain('advanced-metadata-cache');
      expect(isFallbackNoticeShown()).toBe(true);
    });

    it('should not put the block above content in the heading-aware merge', async () => {
      await app.vault.modify(getSourceFile(), `${SOURCE_PROPERTIES}source body`);
      await app.vault.modify(getTargetFile(), '## Old\n');

      await createConvertingComposer({ shouldMergeHeadingsByDefault: true }, false).mergeFile();

      expect(isFallbackNoticeShown()).toBe(true);
    });
  });

  describe('merged note name as alias', () => {
    // `Keep original properties` leaves the target's properties untouched, so the alias step is the only writer of
    // `aliases` here.
    const KEEP = FrontmatterMergeStrategy.KeepOriginalFrontmatter;

    function useTargetAliases(aliasLines: string): void {
      resourceLockComponent.unload();
      app = App.createConfigured__({
        files: {
          'source.md': 'source body',
          'target.md': ['---', 'aliases:', aliasLines, '---', 'target body'].join('\n')
        }
      }).asOriginalType__();
      resourceLockComponent = new ResourceLockComponent(app, 'test-plugin');
      resourceLockComponent.load();
    }

    async function readTargetAliases(): Promise<unknown> {
      return extractFrontmatter(await app.vault.adapter.read('target.md')).frontmatter['aliases'];
    }

    it('should add the source name to the target aliases when the setting is on', async () => {
      useTargetAliases('  - existing');

      await createComposer({ defaultFrontmatterMergeStrategy: KEEP, shouldAddMergedNoteNameToAliases: true }).mergeFile();

      expect(await readTargetAliases()).toEqual(['existing', 'source']);
    });

    it('should not add the alias when the setting is off', async () => {
      useTargetAliases('  - existing');

      await createComposer({ defaultFrontmatterMergeStrategy: KEEP }).mergeFile();

      expect(await readTargetAliases()).toEqual(['existing']);
    });

    it('should not duplicate an alias the target already has', async () => {
      useTargetAliases('  - Source');

      await createComposer({ defaultFrontmatterMergeStrategy: KEEP, shouldAddMergedNoteNameToAliases: true }).mergeFile();

      expect(await readTargetAliases()).toEqual(['Source']);
    });
  });

  describe('mergeFile', () => {
    it('should retain incoming properties with Replace and a template without frontmatter', async () => {
      await app.vault.modify(getSourceFile(), '---\nsourceOnly: incoming\n---\nsource body');
      await app.vault.modify(getTargetFile(), '---\ntargetOnly: original\n---\ntarget body');

      await createComposer({ defaultFrontmatterMergeStrategy: FrontmatterMergeStrategy.ReplaceWithNewFrontmatter }).mergeFile();

      const content = await app.vault.adapter.read('target.md');
      expect(extractFrontmatter(content).frontmatter).toEqual({ sourceOnly: 'incoming' });
      expect(content).toContain('source body');
      expect(await app.vault.adapter.exists('source.md')).toBe(false);
    });

    it.each([
      FrontmatterMergeStrategy.KeepOriginalFrontmatter,
      FrontmatterMergeStrategy.MergeAndPreferNewValues,
      FrontmatterMergeStrategy.MergeAndPreferOriginalValues,
      FrontmatterMergeStrategy.PreserveBothOriginalAndNewFrontmatter,
      FrontmatterMergeStrategy.ReplaceWithNewFrontmatter
    ])('should preserve transferred keys and their receipt with frontmatter strategy %s', async (strategy) => {
      await app.vault.modify(getSourceFile(), '---\nkeys: [source-key, source-alias]\nkeys-accepted: [source-key, source-alias]\nsourceOnly: incoming\n---\nsource body');
      await app.vault.modify(getTargetFile(), '---\nkeys: [target-key, target-alias]\nkeys-accepted: [target-key, target-alias]\ntargetOnly: original\n---\ntarget body');
      const expectedKeys = ['target-key', 'target-alias', 'source-key', 'source-alias'];
      publishPermanentLinks(async (fromFile, toFile) => {
        await app.fileManager.processFrontMatter(toFile, (frontmatter: GenericObject) => {
          frontmatter['keys'] = expectedKeys;
          frontmatter['keys-accepted'] = expectedKeys;
        });
        await app.fileManager.processFrontMatter(fromFile, (frontmatter: GenericObject) => {
          delete frontmatter['keys'];
          frontmatter['keys-accepted'] = [];
        });
      });

      await createComposer({ defaultFrontmatterMergeStrategy: strategy }).mergeFile();

      const content = await app.vault.adapter.read('target.md');
      const { frontmatter } = extractFrontmatter(content);
      expect(frontmatter['keys']).toEqual(expectedKeys);
      expect(frontmatter['keys-accepted']).toEqual(expectedKeys);
      expect(content).toContain('source body');
      expect(await app.vault.adapter.exists('source.md')).toBe(false);
      if (strategy === FrontmatterMergeStrategy.ReplaceWithNewFrontmatter) {
        expect(frontmatter['targetOnly']).toBeUndefined();
      }
    });

    it('should await the key transfer before reading the content to merge and deleting the source', async () => {
      const source = getSourceFile();
      const target = getTargetFile();
      const moveKeys = vi.fn(async (fromFile: TFile, toFile: TFile) => {
        expect(fromFile).toBe(source);
        expect(toFile).toBe(target);
        expect(await app.vault.adapter.exists('source.md')).toBe(true);
        await app.vault.modify(fromFile, 'source after key transfer');
      });
      publishPermanentLinks(moveKeys);

      await createComposer().mergeFile();

      expect(moveKeys).toHaveBeenCalledExactlyOnceWith(source, target);
      expect(await app.vault.adapter.exists('source.md')).toBe(false);
      expect(await app.vault.adapter.read('target.md')).toContain('source after key transfer');
      expect(await app.vault.adapter.read('target.md')).not.toContain('source body');
    });

    it('should preserve both notes when the key transfer rejects after writing frontmatter', async () => {
      publishPermanentLinks(async (fromFile, toFile) => {
        await app.vault.modify(fromFile, 'changed source');
        await app.vault.modify(toFile, 'changed target');
        throw new Error('key transfer failed');
      });

      await expect(createComposer().mergeFile()).rejects.toThrow('key transfer failed');

      expect(await app.vault.adapter.read('source.md')).toBe('source body');
      expect(await app.vault.adapter.read('target.md')).toBe('target body');
    });

    it('should merge without calling an older Permanent Links API', async () => {
      const moveKeys = vi.fn<() => Promise<void>>();
      publishPermanentLinks(moveKeys, '1.0.0');

      await createComposer().mergeFile();

      expect(moveKeys).not.toHaveBeenCalled();
      expect(await app.vault.adapter.exists('source.md')).toBe(false);
      expect(await app.vault.adapter.read('target.md')).toContain('source body');
    });

    it('should restore both notes when a merge is cancelled after transferring keys', async () => {
      const composer = createComposer();
      const moveKeys = vi.fn(async (fromFile: TFile, toFile: TFile) => {
        await app.vault.modify(fromFile, 'source without keys');
        await app.vault.modify(toFile, 'target with transferred keys');
        castTo<AbortableComposer>(composer).abortController.abort();
      });
      publishPermanentLinks(moveKeys);

      await composer.mergeFile();

      expect(moveKeys).toHaveBeenCalledOnce();
      expect(await app.vault.adapter.read('source.md')).toBe('source body');
      expect(await app.vault.adapter.read('target.md')).toBe('target body');
    });

    it('should merge the source content into the target and trash the source', async () => {
      await createComposer().mergeFile();

      // The transaction stages/commits deletions through app.vault.adapter, so assert via the adapter
      // (test-mocks does not sync the in-memory vault tree from adapter moves).
      expect(await app.vault.adapter.exists('source.md')).toBe(false);
      const targetContent = await app.vault.adapter.read('target.md');
      expect(targetContent).toContain('target body');
      expect(targetContent).toContain('source body');
    });

    it('should keep the source title when merging into a brand-new target file (issue #114)', async () => {
      // A folder merge routes each non-colliding source note into a freshly created empty target file
      // (isNewTargetFile === true). The moved note's `title` must survive rather than being dropped.
      await app.vault.modify(getSourceFile(), '---\ntitle: Source Title\n---\nsource body');

      await createComposer(undefined, true).mergeFile();

      const targetContent = await app.vault.adapter.read('target.md');
      expect(targetContent).toContain('title: Source Title');
      expect(targetContent).toContain('source body');
    });

    it('should not touch the vault when the target path is ignored', async () => {
      await createComposer({ isPathIgnored: () => true }).mergeFile();

      expect(app.vault.getAbstractFileByPath('source.md')).not.toBeNull();
      expect(await app.vault.adapter.read('target.md')).toBe('target body');
    });

    it('should abort and not trash the source when a file is modified during the operation', async () => {
      const composer = createComposer();
      // Simulate an external edit to the source while the operation is in progress: bump its mtime
      // between the mtime capture and the unchanged-check.
      vi.spyOn(app.vault, 'read').mockImplementation((file) => {
        ensureNonNullable(app.vault.getFileByPath('source.md')).stat.mtime += 1;
        return Promise.resolve(castTo<TFile>(file).path === 'source.md' ? 'source body' : 'target body');
      });

      await composer.mergeFile();

      expect(app.vault.getAbstractFileByPath('source.md')).not.toBeNull();
      expect(await app.vault.adapter.read('target.md')).toBe('target body');
    });

    it('should report nothing when the guard trips inside an injected transaction (issue #289)', async () => {
      // A folder merge injects its spanning transaction; the runner then leaves commit and rollback to that
      // owner and returns normally, so the composer's own abort check is what stops the completion notice.
      const pluginNoticeComponent = createPluginNoticeComponentStub();
      const composer = new MergeComposer({
        app,
        consoleDebugComponent: strictProxy<ConsoleDebugComponent>({ consoleDebug: vi.fn() }),
        isNewTargetFile: false,
        pluginNoticeComponent,
        pluginSettingsComponent: createPluginSettingsComponentStub(),
        resourceLockComponent,
        sourceFile: getSourceFile(),
        targetFile: getTargetFile(),
        vaultTransaction: new VaultTransaction({ app })
      });
      vi.spyOn(app.vault, 'read').mockImplementation((file) => {
        ensureNonNullable(app.vault.getFileByPath('source.md')).stat.mtime += 1;
        return Promise.resolve(castTo<TFile>(file).path === 'source.md' ? 'source body' : 'target body');
      });

      await composer.mergeFile();

      expect(app.vault.getAbstractFileByPath('source.md')).not.toBeNull();
      // Only the guard's own refusal is shown, never a completion notice for a merge that did not happen.
      const noticeTexts = vi.mocked(pluginNoticeComponent.showNotice).mock.calls.map((call) => castTo<Node>(call[0]).textContent);
      expect(noticeTexts).toHaveLength(1);
      expect(noticeTexts[0]).toContain('was modified during the operation');
    });

    it('should swallow the cancellation and roll back when aborted mid-operation', async () => {
      const composer = createComposer();
      // Simulate the user clicking the lock indicator's Unlock mid-operation.
      castTo<AbortableComposer>(composer).abortController.abort();

      await expect(composer.mergeFile()).resolves.toBeUndefined();

      // Rolled back: the source is untouched and the target is unchanged.
      expect(app.vault.getAbstractFileByPath('source.md')).not.toBeNull();
      expect(await app.vault.adapter.read('target.md')).toBe('target body');
    });

    it('should open the target note after the merge when the setting is enabled', async () => {
      const openFile = vi.fn().mockResolvedValue(undefined);
      vi.spyOn(app.workspace, 'getLeaf').mockReturnValue(strictProxy<WorkspaceLeaf>({ openFile }));

      await createComposer({ shouldOpenNoteAfterMerge: true }).mergeFile();

      expect(openFile).toHaveBeenCalledWith(getTargetFile(), { active: true });
    });

    it('should NOT open the target note when shouldOpenAfterMerge is false, even if the setting is on (folder merge, issue #106)', async () => {
      // A folder merge passes shouldOpenAfterMerge: false so it does not open each merged note in turn
      // (the "visual cycling" of issue #106). The per-instance override must win over the enabled setting.
      const openFile = vi.fn().mockResolvedValue(undefined);
      vi.spyOn(app.workspace, 'getLeaf').mockReturnValue(strictProxy<WorkspaceLeaf>({ openFile }));

      await new MergeComposer({
        app,
        consoleDebugComponent: strictProxy<ConsoleDebugComponent>({ consoleDebug: vi.fn() }),
        isNewTargetFile: false,
        pluginNoticeComponent: createPluginNoticeComponentStub(),
        pluginSettingsComponent: createPluginSettingsComponentStub({ shouldOpenNoteAfterMerge: true }),
        resourceLockComponent,
        shouldOpenAfterMerge: false,
        sourceFile: getSourceFile(),
        targetFile: getTargetFile()
      }).mergeFile();

      expect(openFile).not.toHaveBeenCalled();
    });

    it('should rethrow when the merge fails for a reason other than cancellation', async () => {
      vi.spyOn(app.fileManager, 'processFrontMatter').mockRejectedValue(new Error('boom'));

      await expect(createComposer().mergeFile()).rejects.toThrow('boom');
    });

    it('should rewrite a target link that resolved to the merged-away source and leave others alone', async () => {
      // The target links to both the source and an unrelated note. After the merge folds the source
      // into the target, the [[source]] backlink must be rewritten to the surviving target note, while
      // the [[other]] link (which does not resolve to the source) is left untouched.
      await app.vault.create('other.md', 'other body');
      await app.vault.modify(getTargetFile(), 'target body\n[[source]]\n[[other]]\n');
      // Link-format resolution (getNewLinkFormat / shouldUseWikilinks) reads Vault.getConfig, which
      // test-mocks does not model; absolute format plus wikilinks emits a plain [[target]] wikilink.
      castTo<GenericObject>(app.vault)['getConfig'] = vi.fn((key: string) => {
        switch (key) {
          case 'newLinkFormat': {
            return 'absolute';
          }
          case 'useMarkdownLinks': {
            return false;
          }
          default: {
            // eslint-disable-next-line unicorn/no-useless-undefined -- tsc's noImplicitReturns wants every path to return.
            return undefined;
          }
        }
      });

      await createComposer().mergeFile();

      const targetContent = await app.vault.adapter.read('target.md');
      expect(targetContent).toContain('[[target]]');
      expect(targetContent).not.toContain('[[source]]');
      expect(targetContent).toContain('[[other]]');
    });
  });

  describe('attachment relocation (issue #161)', () => {
    it('should move an attachment the source owns into the destination note\'s attachment folder', async () => {
      initAttachmentApp();

      await createAttachmentComposer().mergeFile();

      // Attachments live beside their note, and the note now lives in `Other`.
      expect(await app.vault.adapter.exists('Other/img.png')).toBe(true);
      expect(await app.vault.adapter.exists('Docs/img.png')).toBe(false);
      // The embed was rewritten by the vault's own rename before the content was merged.
      expect(await app.vault.adapter.read('Other/target.md')).toContain('img.png');
    });

    it('should leave the attachment where it is when the setting is off', async () => {
      initAttachmentApp();

      await createAttachmentComposer({ shouldMoveAttachmentsWhenMergingFile: false }).mergeFile();

      expect(await app.vault.adapter.exists('Docs/img.png')).toBe(true);
      expect(await app.vault.adapter.exists('Other/img.png')).toBe(false);
    });

    it('should leave an attachment another note also references', async () => {
      initAttachmentApp({ 'Docs/keeper.md': '![[img.png]]' });

      await createAttachmentComposer().mergeFile();

      expect(await app.vault.adapter.exists('Docs/img.png')).toBe(true);
      expect(await app.vault.adapter.exists('Other/img.png')).toBe(false);
    });

    it('should honor an attachment-location plugin\'s destination', async () => {
      // What issue #161 asked for: the destination comes from whatever patched Obsidian's attachment
      // resolution (e.g. `Custom Attachment Location`), without this plugin knowing that plugin exists.
      initAttachmentApp({}, (notePath) => `Assets/${notePath.replace(/\.md$/, '')}`);

      await createAttachmentComposer().mergeFile();

      expect(await app.vault.adapter.exists('Assets/Other/target/img.png')).toBe(true);
      expect(await app.vault.adapter.exists('Docs/img.png')).toBe(false);
    });

    it('should put the attachment back when the merge is cancelled', async () => {
      initAttachmentApp();
      const composer = createAttachmentComposer();
      castTo<AbortableComposer>(composer).abortController.abort();

      await composer.mergeFile();

      expect(await app.vault.adapter.exists('Docs/img.png')).toBe(true);
      expect(await app.vault.adapter.exists('Other/img.png')).toBe(false);
      expect(await app.vault.adapter.exists('Docs/source.md')).toBe(true);
    });
  });
});

function createAttachmentComposer(settingsOverrides?: Partial<PluginSettings>): MergeComposer {
  return new MergeComposer({
    app,
    consoleDebugComponent: strictProxy<ConsoleDebugComponent>({ consoleDebug: vi.fn() }),
    isNewTargetFile: false,
    pluginNoticeComponent: createPluginNoticeComponentStub(),
    pluginSettingsComponent: createPluginSettingsComponentStub({ shouldMoveAttachmentsWhenMergingFile: true, ...settingsOverrides }),
    resourceLockComponent,
    sourceFile: ensureNonNullable(app.vault.getFileByPath('Docs/source.md')),
    targetFile: ensureNonNullable(app.vault.getFileByPath('Other/target.md'))
  });
}

function initAttachmentApp(extraFiles: Record<string, string> = {}, resolveAttachmentFolderPathForNote?: (notePath: string) => string): void {
  resourceLockComponent.unload();
  app = App.createConfigured__({
    files: {
      'Docs/img.png': 'PIC',
      'Docs/source.md': '![[img.png]]',
      'Other/target.md': 'target body',
      ...extraFiles
    }
  }).asOriginalType__();
  // Attachments live beside their note unless a plugin says otherwise, so the merge has to move the
  // image out of `Docs` and into `Other`.
  app.vault.setConfig('attachmentFolderPath', './');
  // The link settings the rewriting behind a moved attachment reads carry no modeled default; absolute
  // wikilinks are the deterministic choice, since `shortest` would depend on the rest of the fixture vault.
  app.vault.setConfig('newLinkFormat', 'absolute');
  app.vault.setConfig('useMarkdownLinks', false);
  if (resolveAttachmentFolderPathForNote) {
    stubAttachmentLocationPlugin(resolveAttachmentFolderPathForNote);
  }
  resourceLockComponent = new ResourceLockComponent(app, 'test-plugin');
  resourceLockComponent.load();
}

/**
 * Models an attachment-location plugin (e.g. `Custom Attachment Location`): the attachment-path API it publishes is what
 * `@mnaoumov/obsidian-lib` dispatches to instead of the native resolution. This is the only way a note gets an attachment folder OF ITS OWN — every native mode
 * resolves the same folder for every note in a folder.
 *
 * @param resolveAttachmentFolderPathForNote - Maps a note's path to the folder its attachments belong in.
 */
function stubAttachmentLocationPlugin(resolveAttachmentFolderPathForNote: (notePath: string) => string): void {
  function extended(params: GetAvailablePathForAttachmentsExtendedFunctionParams): Promise<string> {
    // A real attachment-location plugin also handles a note-less resolution; these tests never ask for one,
    // so fail loudly rather than invent a fallback folder.
    const notePath = getPath(app, ensureNonNullable(params.notePathOrFile));
    const folderPath = resolveAttachmentFolderPathForNote(notePath);
    const basePath = folderPath === '' ? params.attachmentFileBaseName : `${folderPath}/${params.attachmentFileBaseName}`;
    return Promise.resolve(
      params.shouldSkipDuplicateCheck
        ? `${basePath}.${params.attachmentFileExtension}`
        : app.vault.getAvailablePath(basePath, params.attachmentFileExtension)
    );
  }

  publishCustomAttachmentLocationStub({ getAvailablePathForAttachments: extended, isAttachmentUnitFolder: () => false });
}
