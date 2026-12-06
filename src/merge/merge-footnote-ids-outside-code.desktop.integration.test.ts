import type { TFile } from 'obsidian';

import { evalInObsidian } from 'obsidian-integration-testing';
import { getTemporaryVault } from 'obsidian-integration-testing/vitest-global-setup-plugin';
import {
  describe,
  expect,
  it
} from 'vitest';

// A merge renames a footnote id the target already uses. Only real footnote references and definitions are
// renamed: a `[^1]` inside a code span or a fenced code block is text, and must come through as written.
// Isolation: `npx vitest run --project integration-tests:desktop src/merge/merge-footnote-ids-outside-code.desktop.integration.test.ts`.
const PLUGIN_ID = 'advanced-note-composer';

interface ComponentTreeNode {
  readonly _children?: ComponentTreeNode[];
  readonly editAndSave?: unknown;
  readonly settings?: FootnoteSettings;
}

interface FootnoteSettings {
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup and callbacks reassign this shared fixture state.
  shouldAllowOnlyCurrentFolderByDefault: boolean;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup and callbacks reassign this shared fixture state.
  shouldAskBeforeMerging: boolean;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup and callbacks reassign this shared fixture state.
  shouldFixFootnotesByDefault: boolean;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup and callbacks reassign this shared fixture state.
  shouldMergeAtSourceLinkByDefault: boolean;
}

interface SettingsCarrier {
  readonly editAndSave: (editor: (settings: FootnoteSettings) => void) => Promise<void>;
  readonly settings: FootnoteSettings;
}

describe('merging renames footnote ids only where they are footnotes', () => {
  it('renames a colliding footnote and leaves [^1] in code as written', async () => {
    const mergedContent = await evalInObsidian({
      async callback({ app, lib: { pressKey, waitUntil }, obsidianModule, pluginId }) {
        /**
         * Shared by every wait below. The closure declares four, so 5000 ms each keeps the sum at 20 s, under the
         * transport's ~30 s cap. Each step settles in well under a second.
         */
        const WAIT_TIMEOUT_IN_MILLISECONDS = 5000;
        const RENDER_DELAY_IN_MILLISECONDS = 400;
        const SOURCE_PATH = 't8207-source.md';
        const TARGET_PATH = 't8207-target.md';
        const SOURCE_CONTENT = 'claim[^1] and `[^1]` in a span\n\n```\ncode [^1]\n```\n\n[^1]: source definition\n';
        const TARGET_CONTENT = 'target claim[^1]\n\n[^1]: target definition\n';

        const settingsComponent = findSettingsComponent();
        const original = { ...settingsComponent.settings };

        try {
          await settingsComponent.editAndSave((settings) => {
            settings.shouldAskBeforeMerging = false;
            settings.shouldAllowOnlyCurrentFolderByDefault = false;
            settings.shouldFixFootnotesByDefault = true;
            settings.shouldMergeAtSourceLinkByDefault = false;
          });

          const source = await resetFile(SOURCE_PATH, SOURCE_CONTENT);
          const target = await resetFile(TARGET_PATH, TARGET_CONTENT);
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
          const query = 't8207-target';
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
          return await app.vault.read(target);
        } finally {
          await settingsComponent.editAndSave((settings) => {
            settings.shouldAskBeforeMerging = original.shouldAskBeforeMerging;
            settings.shouldAllowOnlyCurrentFolderByDefault = original.shouldAllowOnlyCurrentFolderByDefault;
            settings.shouldFixFootnotesByDefault = original.shouldFixFootnotesByDefault;
            settings.shouldMergeAtSourceLinkByDefault = original.shouldMergeAtSourceLinkByDefault;
          });
        }

        function findSettingsComponent(): SettingsCarrier {
          const plugin = app.plugins.getPlugin(pluginId) as ComponentTreeNode | null;
          const queue: ComponentTreeNode[] = plugin ? [plugin] : [];
          while (queue.length > 0) {
            const node = queue.shift();
            if (!node) {
              continue;
            }
            if (isSettingsComponent(node)) {
              return node;
            }
            if (node._children) {
              queue.push(...node._children);
            }
          }
          throw new Error('Settings component was not found.');
        }

        function isSettingsComponent(node: ComponentTreeNode): node is SettingsCarrier {
          return typeof node.editAndSave === 'function'
            && typeof node.settings?.shouldFixFootnotesByDefault === 'boolean';
        }

        async function resetFile(path: string, content: string): Promise<TFile> {
          const existing = app.vault.getAbstractFileByPath(path);
          if (existing instanceof obsidianModule.TFile) {
            await app.vault.modify(existing, content);
            return existing;
          }
          return app.vault.create(path, content);
        }
      },
      input: { pluginId: PLUGIN_ID },
      vaultPath: getTemporaryVault().path
    });

    expect(mergedContent).toContain('target claim[^1]');
    expect(mergedContent).toContain('[^1]: target definition');
    expect(mergedContent).toContain('claim[^1-1] and `[^1]` in a span');
    expect(mergedContent).toContain('```\ncode [^1]\n```');
    expect(mergedContent).toContain('[^1-1]: source definition');
  });
});
