import type {
  Editor,
  TFile
} from 'obsidian';

import { evalInObsidian } from 'obsidian-integration-testing';
import { getTemporaryVault } from 'obsidian-integration-testing/vitest-global-setup-plugin';
import {
  describe,
  expect,
  it
} from 'vitest';

// Discussion #319: `Extract this heading...` makes the `Advanced Metadata Cache` block metadata right under the
// heading the new note's properties, and leaves a sub-heading's block where it is. The availability check and the
// heading resolution are the real app's, so only it shows the option reaching the composer.
// Isolation: `npx vitest run --project integration-tests:desktop src/split/split-block-metadata.desktop.integration.test.ts`.
const PLUGIN_ID = 'advanced-note-composer';

/**
 * The plugin id `Advanced Metadata Cache` publishes its API under. Spelled out rather than imported, since the
 * closure cannot reach an import and the test should fail if the production constant drifts from it.
 */
const ADVANCED_METADATA_CACHE_PLUGIN_ID = 'advanced-metadata-cache';

interface ComponentTreeNode {
  readonly _children?: ComponentTreeNode[];
  readonly editAndSave?: unknown;
  readonly settings?: SplitBlockMetadataSettings;
}

interface ExtractResult {
  readonly frontmatter: null | Record<string, unknown>;
  readonly isOtherLinked: boolean;
  readonly newNoteContent: string;
  readonly sourceContent: string;
}

interface ObsidianLibStateLike {
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup and callbacks reassign this shared fixture state.
  pluginApiRegistry?: PluginApiRegistryWrapperLike;
}

/**
 * The slice of the `@mnaoumov/obsidian-lib` cross-plugin registry the stand-in is published into.
 */
interface PluginApiRegistryHostLike {
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup and callbacks reassign this shared fixture state.
  __obsidianLib?: ObsidianLibStateLike;
}

interface PluginApiRegistryLike {
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup and callbacks reassign this shared fixture state.
  records?: Record<string, PublishedPluginApiRecordLike[]>;
  readonly subscribers?: (() => void)[];
}

interface PluginApiRegistryWrapperLike {
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup and callbacks reassign this shared fixture state.
  value?: PluginApiRegistryLike;
}

interface PublishedPluginApiRecordLike {
  readonly api: object;
  readonly apiVersion: string;
  readonly contract: Record<string, object>;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup and callbacks reassign this shared fixture state.
  isRevoked: boolean;
  readonly pluginId: string;
}

interface SettingsCarrier {
  readonly editAndSave: (editor: (settings: SplitBlockMetadataSettings) => void) => Promise<void>;
  readonly settings: SplitBlockMetadataSettings;
}

interface SplitBlockMetadataSettings {
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup and callbacks reassign this shared fixture state.
  shouldAskBeforeSplitting: boolean;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup and callbacks reassign this shared fixture state.
  shouldConvertBlockMetadataToFrontmatterByDefault: boolean;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup and callbacks reassign this shared fixture state.
  shouldSplitHeadingsAutomatically: boolean;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup and callbacks reassign this shared fixture state.
  shouldSplitIntoFolder: boolean;
}

/**
 * Runs one `Extract this heading...` with the setting as given, in a closure of its own so the two runs do not
 * share the transport's ~30 s cap.
 *
 * @param shouldConvert - The `shouldConvertBlockMetadataToFrontmatterByDefault` setting for this run.
 * @returns What the new note and the source hold afterwards.
 */
async function extractHeading(shouldConvert: boolean): Promise<ExtractResult> {
  return await evalInObsidian({
    async callback({ advancedMetadataCachePluginId, app, isConverting, lib: { waitUntil }, obsidianModule, pluginId }) {
      /**
       * Shared by the five waits below, so the sum stays at 20 s, under the transport's ~30 s cap. Each step
       * settles in well under a second.
       */
      const WAIT_TIMEOUT_IN_MILLISECONDS = 4000;
      const RENDER_DELAY_IN_MILLISECONDS = 400;
      // Each run has notes of its own, so the second never meets the first's open editor or extracted note.
      const RUN_SUFFIX = isConverting ? 'On' : 'Off';
      const HEADING = `Block Metadata Heading ${RUN_SUFFIX}`;
      const SOURCE_PATH = `block-metadata-split-source-${RUN_SUFFIX}.md`;
      const OTHER_PATH = 'block-metadata-split-other.md';
      const NEW_NOTE_PATH = `${HEADING}.md`;
      const SOURCE_CONTENT = [
        'Intro',
        '',
        `## ${HEADING}`,
        '```advanced-metadata-cache',
        'status: done',
        'related: "[[block-metadata-split-other]]"',
        '```',
        '',
        'Heading body',
        '',
        '### Sub',
        '```advanced-metadata-cache',
        'status: draft',
        '```',
        '',
        'Sub body',
        ''
      ].join('\n');

      const host = window as PluginApiRegistryHostLike;
      host.__obsidianLib ??= {};
      host.__obsidianLib.pluginApiRegistry ??= {};
      const registryWrapper = host.__obsidianLib.pluginApiRegistry;
      registryWrapper.value ??= {};
      const registry = registryWrapper.value;
      registry.records ??= {};
      const records = registry.records;

      // The module answers an empty list for a path no note answers to while it is on, which is all the
      // availability check asks. The schemas restate the provider's shapes, as this closure cannot import them.
      const standInRecord: PublishedPluginApiRecordLike = {
        api: {
          getBlockMetadata(): [] {
            return [];
          }
        },
        apiVersion: '1.16.0',
        contract: {
          getBlockMetadata: {
            input: createSchema('a path or a file', (value) => Array.isArray(value) && value.length === 1 && (typeof value[0] === 'string' || value[0] instanceof obsidianModule.TFile)),
            output: createSchema('an array or null', (value) => value === null || Array.isArray(value))
          }
        },
        isRevoked: false,
        pluginId: advancedMetadataCachePluginId
      };

      const settingsComponent = findSettingsComponent();
      const original = {
        shouldAskBeforeSplitting: settingsComponent.settings.shouldAskBeforeSplitting,
        shouldConvertBlockMetadataToFrontmatterByDefault: settingsComponent.settings.shouldConvertBlockMetadataToFrontmatterByDefault,
        shouldSplitHeadingsAutomatically: settingsComponent.settings.shouldSplitHeadingsAutomatically,
        shouldSplitIntoFolder: settingsComponent.settings.shouldSplitIntoFolder
      };

      try {
        await settingsComponent.editAndSave((settings) => {
          settings.shouldAskBeforeSplitting = false;
          settings.shouldConvertBlockMetadataToFrontmatterByDefault = isConverting;
          settings.shouldSplitHeadingsAutomatically = true;
          settings.shouldSplitIntoFolder = false;
        });
        records[advancedMetadataCachePluginId] = [...(records[advancedMetadataCachePluginId] ?? []), standInRecord];
        notifyRegistrySubscribers();

        await removeIfExists(NEW_NOTE_PATH);
        await resetFile(OTHER_PATH, 'other');
        const source = await resetFile(SOURCE_PATH, SOURCE_CONTENT);
        const editor = await openAndGetEditor(source);
        await waitUntil({
          message: 'the metadata cache did not index the source heading',
          predicate: () =>
            editor.getValue() === SOURCE_CONTENT
            && (app.metadataCache.getFileCache(source)?.headings ?? []).some((heading) => heading.heading === HEADING),
          timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS
        });

        // In the heading's body, not on the heading line.
        editor.setCursor({ ch: 0, line: 8 });
        app.commands.executeCommandById(`${pluginId}:extract-this-heading`);
        await waitUntil({
          message: 'the heading was not extracted into a note of its own',
          predicate: () => app.vault.getAbstractFileByPath(NEW_NOTE_PATH) instanceof obsidianModule.TFile,
          timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS
        });
        const newNote = app.vault.getAbstractFileByPath(NEW_NOTE_PATH);
        if (!(newNote instanceof obsidianModule.TFile)) {
          throw new TypeError('The new note was not created.');
        }
        // The source is written through its editor, whose save is debounced, so it is read from there.
        await waitUntil({
          message: 'the source kept the extracted heading',
          predicate: () => !editor.getValue().includes('Heading body'),
          timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS
        });
        await sleep(RENDER_DELAY_IN_MILLISECONDS);

        return {
          frontmatter: app.metadataCache.getFileCache(newNote)?.frontmatter ?? null,
          isOtherLinked: Object.keys(app.metadataCache.resolvedLinks[NEW_NOTE_PATH] ?? {}).includes(OTHER_PATH),
          newNoteContent: await app.vault.read(newNote),
          sourceContent: editor.getValue()
        };
      } finally {
        revokeStandIn();
        await settingsComponent.editAndSave((settings) => {
          settings.shouldAskBeforeSplitting = original.shouldAskBeforeSplitting;
          settings.shouldConvertBlockMetadataToFrontmatterByDefault = original.shouldConvertBlockMetadataToFrontmatterByDefault;
          settings.shouldSplitHeadingsAutomatically = original.shouldSplitHeadingsAutomatically;
          settings.shouldSplitIntoFolder = original.shouldSplitIntoFolder;
        });
      }

      function createSchema(expected: string, isValid: (value: unknown) => boolean): object {
        return {
          '~standard': {
            validate: (value: unknown): object => isValid(value) ? { value } : { issues: [{ message: `Expected ${expected}.` }] },
            vendor: advancedMetadataCachePluginId,
            version: 1
          }
        };
      }

      function findSettingsComponent(): SettingsCarrier {
        const plugin = app.plugins.getPlugin(pluginId) as ComponentTreeNode | null;
        const queue: ComponentTreeNode[] = plugin ? [plugin] : [];
        while (queue.length > 0) {
          const node = queue.shift();
          if (!node) {
            continue;
          }
          if (typeof node.editAndSave === 'function' && typeof node.settings?.shouldSplitHeadingsAutomatically === 'boolean') {
            return node as SettingsCarrier;
          }
          if (node._children) {
            queue.push(...node._children);
          }
        }
        throw new Error('Settings component was not found.');
      }

      function notifyRegistrySubscribers(): void {
        for (const subscriber of registry.subscribers ?? []) {
          subscriber();
        }
      }

      async function openAndGetEditor(file: TFile): Promise<Editor> {
        await app.workspace.getLeaf(false).openFile(file);
        await waitUntil({
          message: 'the markdown editor did not open',
          predicate: () => app.workspace.getActiveViewOfType(obsidianModule.MarkdownView)?.file?.path === file.path,
          timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS
        });
        const view = app.workspace.getActiveViewOfType(obsidianModule.MarkdownView);
        if (!view) {
          throw new Error('No active markdown view.');
        }
        return view.editor;
      }

      async function removeIfExists(path: string): Promise<void> {
        const existing = app.vault.getAbstractFileByPath(path);
        if (existing) {
          await app.fileManager.trashFile(existing);
        }
      }

      async function resetFile(path: string, content: string): Promise<TFile> {
        const existing = app.vault.getAbstractFileByPath(path);
        if (existing instanceof obsidianModule.TFile) {
          await app.vault.modify(existing, content);
          return existing;
        }
        return app.vault.create(path, content);
      }

      // Revoked and dropped, as `publishPluginApi` does when its provider unloads. Safe to call twice.
      function revokeStandIn(): void {
        standInRecord.isRevoked = true;
        records[advancedMetadataCachePluginId] = (records[advancedMetadataCachePluginId] ?? []).filter((record) => record !== standInRecord);
        notifyRegistrySubscribers();
      }
    },
    input: { advancedMetadataCachePluginId: ADVANCED_METADATA_CACHE_PLUGIN_ID, isConverting: shouldConvert, pluginId: PLUGIN_ID },
    vaultPath: getTemporaryVault().path
  });
}

/**
 * Runs `Split note by headings recursively...` on a two-level note, with the setting on.
 *
 * @returns The properties of the two notes it creates.
 */
async function splitRecursively(): Promise<Record<string, unknown>[]> {
  return await evalInObsidian({
    async callback({ advancedMetadataCachePluginId, app, lib: { waitUntil }, obsidianModule, pluginId }) {
      // Shared by the four waits below, so the sum stays at 20 s, under the transport's ~30 s cap.
      const WAIT_TIMEOUT_IN_MILLISECONDS = 5000;
      const SOURCE_PATH = 'block-metadata-recursive-source.md';
      const NOTE_PATHS = ['Recursive Top/Recursive Top.md', 'Recursive Top/Recursive Child/Recursive Child.md'];
      const SOURCE_CONTENT = [
        '# Recursive Top',
        '```advanced-metadata-cache',
        'level: top',
        '```',
        '',
        'Top body',
        '',
        '## Recursive Child',
        '```advanced-metadata-cache',
        'level: child',
        '```',
        '',
        'Child body',
        ''
      ].join('\n');

      const host = window as PluginApiRegistryHostLike;
      host.__obsidianLib ??= {};
      host.__obsidianLib.pluginApiRegistry ??= {};
      const registryWrapper = host.__obsidianLib.pluginApiRegistry;
      registryWrapper.value ??= {};
      const registry = registryWrapper.value;
      registry.records ??= {};
      const records = registry.records;
      const standInRecord: PublishedPluginApiRecordLike = {
        api: {
          getBlockMetadata(): [] {
            return [];
          }
        },
        apiVersion: '1.16.0',
        contract: {
          getBlockMetadata: {
            input: createSchema((value) => Array.isArray(value) && value.length === 1 && (typeof value[0] === 'string' || value[0] instanceof obsidianModule.TFile)),
            output: createSchema((value) => value === null || Array.isArray(value))
          }
        },
        isRevoked: false,
        pluginId: advancedMetadataCachePluginId
      };

      const settingsComponent = findSettingsComponent();
      const original = {
        shouldAskBeforeSplitting: settingsComponent.settings.shouldAskBeforeSplitting,
        shouldConvertBlockMetadataToFrontmatterByDefault: settingsComponent.settings.shouldConvertBlockMetadataToFrontmatterByDefault
      };

      try {
        await settingsComponent.editAndSave((settings) => {
          settings.shouldAskBeforeSplitting = false;
          settings.shouldConvertBlockMetadataToFrontmatterByDefault = true;
        });
        records[advancedMetadataCachePluginId] = [...(records[advancedMetadataCachePluginId] ?? []), standInRecord];
        notifyRegistrySubscribers();

        const existingFolder = app.vault.getAbstractFileByPath('Recursive Top');
        if (existingFolder) {
          await app.fileManager.trashFile(existingFolder);
        }
        const existingSource = app.vault.getAbstractFileByPath(SOURCE_PATH);
        const source = existingSource instanceof obsidianModule.TFile
          ? (await app.vault.modify(existingSource, SOURCE_CONTENT), existingSource)
          : await app.vault.create(SOURCE_PATH, SOURCE_CONTENT);
        await app.workspace.getLeaf(false).openFile(source);
        await waitUntil({
          message: 'the source editor did not open',
          predicate: () => app.workspace.getActiveViewOfType(obsidianModule.MarkdownView)?.editor.getValue() === SOURCE_CONTENT,
          timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS
        });
        await waitUntil({
          message: 'the metadata cache did not index the source headings',
          predicate: () => (app.metadataCache.getFileCache(source)?.headings ?? []).length === 2,
          timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS
        });

        app.commands.executeCommandById(`${pluginId}:split-note-by-headings-recursively`);
        await waitUntil({
          message: 'the recursive split did not create both notes',
          predicate: () => NOTE_PATHS.every((path) => app.vault.getAbstractFileByPath(path) instanceof obsidianModule.TFile),
          timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS
        });
        await waitUntil({
          message: 'the created notes were not indexed with their properties',
          predicate: () =>
            NOTE_PATHS.every((path) => {
              const file = app.vault.getAbstractFileByPath(path);
              return file instanceof obsidianModule.TFile && app.metadataCache.getFileCache(file)?.frontmatter?.['level'] !== undefined;
            }),
          timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS
        });

        return NOTE_PATHS.map((path) => {
          const file = app.vault.getAbstractFileByPath(path);
          return file instanceof obsidianModule.TFile ? { ...app.metadataCache.getFileCache(file)?.frontmatter } : {};
        });
      } finally {
        revokeStandIn();
        await settingsComponent.editAndSave((settings) => {
          settings.shouldAskBeforeSplitting = original.shouldAskBeforeSplitting;
          settings.shouldConvertBlockMetadataToFrontmatterByDefault = original.shouldConvertBlockMetadataToFrontmatterByDefault;
        });
      }

      function createSchema(isValid: (value: unknown) => boolean): object {
        return {
          '~standard': {
            validate: (value: unknown): object => isValid(value) ? { value } : { issues: [{ message: 'Unexpected value.' }] },
            vendor: advancedMetadataCachePluginId,
            version: 1
          }
        };
      }

      function findSettingsComponent(): SettingsCarrier {
        const plugin = app.plugins.getPlugin(pluginId) as ComponentTreeNode | null;
        const queue: ComponentTreeNode[] = plugin ? [plugin] : [];
        while (queue.length > 0) {
          const node = queue.shift();
          if (!node) {
            continue;
          }
          if (typeof node.editAndSave === 'function' && typeof node.settings?.shouldSplitHeadingsAutomatically === 'boolean') {
            return node as SettingsCarrier;
          }
          if (node._children) {
            queue.push(...node._children);
          }
        }
        throw new Error('Settings component was not found.');
      }

      function notifyRegistrySubscribers(): void {
        for (const subscriber of registry.subscribers ?? []) {
          subscriber();
        }
      }

      // Revoked and dropped, as `publishPluginApi` does when its provider unloads.
      function revokeStandIn(): void {
        standInRecord.isRevoked = true;
        records[advancedMetadataCachePluginId] = (records[advancedMetadataCachePluginId] ?? []).filter((record) => record !== standInRecord);
        notifyRegistrySubscribers();
      }
    },
    input: { advancedMetadataCachePluginId: ADVANCED_METADATA_CACHE_PLUGIN_ID, pluginId: PLUGIN_ID },
    vaultPath: getTemporaryVault().path
  });
}

describe('extracting a heading\'s block metadata as properties (discussion #319)', () => {
  it('gives every note a recursive split creates its own heading\'s block as properties', async () => {
    const [topProperties, childProperties] = await splitRecursively();

    expect(topProperties).toEqual({ level: 'top' });
    expect(childProperties).toEqual({ level: 'child' });
  });

  it('makes the heading\'s block the new note\'s properties and keeps the sub-heading\'s block', async () => {
    const result = await extractHeading(true);

    expect(result.frontmatter).toEqual({ related: '[[block-metadata-split-other]]', status: 'done' });
    // The quoted link is a property link, so it still resolves from the new note.
    expect(result.isOtherLinked).toBe(true);
    // The block is gone from the body: `status: done` is left only in the frontmatter.
    expect(result.newNoteContent.split('status: done')).toHaveLength(2);
    expect(result.newNoteContent).toContain('## Block Metadata Heading On\n\nHeading body');
    expect(result.newNoteContent).toContain('### Sub\n```advanced-metadata-cache\nstatus: draft\n```');
    expect(result.sourceContent).not.toContain('Heading body');
  });

  it('keeps the block under the heading while the setting is off', async () => {
    const result = await extractHeading(false);

    expect(result.frontmatter?.['status']).toBeUndefined();
    expect(result.newNoteContent).toContain('## Block Metadata Heading Off\n```advanced-metadata-cache\nstatus: done\n');
  });
});
