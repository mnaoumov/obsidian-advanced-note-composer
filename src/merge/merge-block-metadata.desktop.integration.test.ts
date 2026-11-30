import type { TFile } from 'obsidian';

import { evalInObsidian } from 'obsidian-integration-testing';
import { getTemporaryVault } from 'obsidian-integration-testing/vitest-global-setup-plugin';
import {
  describe,
  expect,
  it
} from 'vitest';

// Discussion #318: a merge at the link writes the merged note's properties as an `Advanced Metadata Cache` block
// metadata code block under the heading the note opens with, and leaves the destination's frontmatter alone. The
// picker and its availability check are UI, so only the real app shows the option reaching the composer, and
// switching off with the provider gone.
// Isolation: `npx vitest run --project integration-tests:desktop src/merge/merge-block-metadata.desktop.integration.test.ts`.
const PLUGIN_ID = 'advanced-note-composer';

/**
 * The plugin id `Advanced Metadata Cache` publishes its API under. Spelled out rather than imported, since the
 * closure cannot reach an import and the test should fail if the production constant drifts from it.
 */
const ADVANCED_METADATA_CACHE_PLUGIN_ID = 'advanced-metadata-cache';

interface BlockMetadataSettings {
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup and callbacks reassign this shared fixture state.
  shouldAllowOnlyCurrentFolderByDefault: boolean;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup and callbacks reassign this shared fixture state.
  shouldAskBeforeMerging: boolean;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup and callbacks reassign this shared fixture state.
  shouldConvertSourceFrontmatterToBlockMetadataByDefault: boolean;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup and callbacks reassign this shared fixture state.
  shouldMergeAtSourceLinkByDefault: boolean;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup and callbacks reassign this shared fixture state.
  shouldMergeHeadingsByDefault: boolean;
}

interface ComponentTreeNode {
  readonly _children?: ComponentTreeNode[];
  readonly editAndSave?: unknown;
  readonly settings?: BlockMetadataSettings;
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
  readonly editAndSave: (editor: (settings: BlockMetadataSettings) => void) => Promise<void>;
  readonly settings: BlockMetadataSettings;
}

describe('merging a note\'s properties as block metadata (discussion #318)', () => {
  it('writes the properties under the source heading while Advanced Metadata Cache reads block metadata, and as frontmatter without it', async () => {
    const result = await evalInObsidian({
      async callback({ advancedMetadataCachePluginId, app, lib: { pressKey, waitUntil }, obsidianModule, pluginId }) {
        /**
         * Shared by every wait below. The closure declares twelve (three merges of four), so 2000 ms each keeps the
         * sum at 24 s, under the transport's ~30 s cap. Each step settles in well under a second.
         */
        const WAIT_TIMEOUT_IN_MILLISECONDS = 2000;
        const RENDER_DELAY_IN_MILLISECONDS = 400;
        const SOURCE_PATH = 't7727-source.md';
        const TARGET_PATH = 't7727-target.md';
        const OTHER_PATH = 't7727-other.md';
        const SOURCE_PROPERTIES = '---\nstatus: done\nrelated: "[[t7727-other]]"\n---\n';
        const TARGET_CONTENT = '---\nkept: 1\n---\nintro\n\n## Example\n\n[[t7727-source]]\noutro\n';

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
          shouldAllowOnlyCurrentFolderByDefault: settingsComponent.settings.shouldAllowOnlyCurrentFolderByDefault,
          shouldAskBeforeMerging: settingsComponent.settings.shouldAskBeforeMerging,
          shouldConvertSourceFrontmatterToBlockMetadataByDefault: settingsComponent.settings.shouldConvertSourceFrontmatterToBlockMetadataByDefault,
          shouldMergeAtSourceLinkByDefault: settingsComponent.settings.shouldMergeAtSourceLinkByDefault,
          shouldMergeHeadingsByDefault: settingsComponent.settings.shouldMergeHeadingsByDefault
        };

        try {
          await settingsComponent.editAndSave((settings) => {
            settings.shouldAllowOnlyCurrentFolderByDefault = false;
            settings.shouldAskBeforeMerging = false;
            settings.shouldConvertSourceFrontmatterToBlockMetadataByDefault = true;
            settings.shouldMergeAtSourceLinkByDefault = true;
            settings.shouldMergeHeadingsByDefault = true;
          });
          await resetFile(OTHER_PATH, 'other');

          records[advancedMetadataCachePluginId] = [...(records[advancedMetadataCachePluginId] ?? []), standInRecord];
          notifyRegistrySubscribers();
          const contentWithBlockMetadata = await mergeOnce(TARGET_CONTENT, 'Example');
          // No link to merge at, so the heading-aware merge appends the note as a new section of its own.
          const contentHeadingAware = await mergeOnce('## Old\n\nold body\n', 'New');

          revokeStandIn();
          const contentWithoutProvider = await mergeOnce(TARGET_CONTENT, 'Example');

          return { contentHeadingAware, contentWithBlockMetadata, contentWithoutProvider };
        } finally {
          revokeStandIn();
          await settingsComponent.editAndSave((settings) => {
            settings.shouldAllowOnlyCurrentFolderByDefault = original.shouldAllowOnlyCurrentFolderByDefault;
            settings.shouldAskBeforeMerging = original.shouldAskBeforeMerging;
            settings.shouldConvertSourceFrontmatterToBlockMetadataByDefault = original.shouldConvertSourceFrontmatterToBlockMetadataByDefault;
            settings.shouldMergeAtSourceLinkByDefault = original.shouldMergeAtSourceLinkByDefault;
            settings.shouldMergeHeadingsByDefault = original.shouldMergeHeadingsByDefault;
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
            if (typeof node.editAndSave === 'function' && typeof node.settings?.shouldMergeAtSourceLinkByDefault === 'boolean') {
              return node as SettingsCarrier;
            }
            if (node._children) {
              queue.push(...node._children);
            }
          }
          throw new Error('Settings component was not found.');
        }

        async function mergeOnce(targetContent: string, sourceHeading: string): Promise<string> {
          const source = await resetFile(SOURCE_PATH, `${SOURCE_PROPERTIES}## ${sourceHeading}\n\nSource body\n`);
          const target = await resetFile(TARGET_PATH, targetContent);
          await app.workspace.getLeaf(false).openFile(source);
          await waitUntil({
            message: 'the source note did not become active',
            predicate: () => app.workspace.getActiveFile()?.path === SOURCE_PATH,
            timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS
          });
          app.commands.executeCommandById(`${pluginId}:merge-file`);
          await waitUntil({
            message: 'the merge picker did not open',
            predicate: () => document.querySelector('.prompt') !== null,
            timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS
          });
          await sleep(RENDER_DELAY_IN_MILLISECONDS);
          const query = 't7727-target';
          const input = document.querySelector('.prompt-input');
          if (!(input instanceof HTMLInputElement)) {
            throw new TypeError('No merge picker input.');
          }
          input.value = query;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          await waitUntil({
            message: 'the target did not appear as a suggestion',
            predicate: () => [...document.querySelectorAll('.suggestion-title')].some((el) => el.textContent.includes(query)),
            timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS
          });
          input.focus();
          await pressKey({ key: 'Enter' });
          await waitUntil({
            message: 'the merge did not complete',
            predicate: () => app.vault.getAbstractFileByPath(SOURCE_PATH) === null,
            timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS
          });
          await sleep(RENDER_DELAY_IN_MILLISECONDS);
          return app.vault.read(target);
        }

        function notifyRegistrySubscribers(): void {
          for (const subscriber of registry.subscribers ?? []) {
            subscriber();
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
      input: { advancedMetadataCachePluginId: ADVANCED_METADATA_CACHE_PLUGIN_ID, pluginId: PLUGIN_ID },
      vaultPath: getTemporaryVault().path
    });

    // With the module on: the destination's properties are untouched, the heading is written once (issue #314),
    // and the block sits right under it with the quoted link that makes it a link to `Advanced Metadata Cache`.
    expect(result.contentWithBlockMetadata).toBe(
      '---\nkept: 1\n---\nintro\n\n## Example\n```advanced-metadata-cache\nstatus: done\nrelated: "[[t7727-other]]"\n```\n\nSource body\noutro\n'
    );

    // The heading-aware merge (rule 3.1 only): the block goes right under the new section's heading.
    expect(result.contentHeadingAware).toMatch(/## New\n+```advanced-metadata-cache\nstatus: done\n/);
    expect(result.contentHeadingAware).toContain('## Old\n\nold body\n');

    // With the provider gone the option is off whatever the setting says, so the properties merge as frontmatter.
    expect(result.contentWithoutProvider).not.toContain('advanced-metadata-cache');
    expect(result.contentWithoutProvider).toContain('status: done');
    expect(result.contentWithoutProvider).toContain('kept: 1');
  });
});
