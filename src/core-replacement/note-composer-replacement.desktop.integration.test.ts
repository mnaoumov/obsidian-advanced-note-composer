import { evalInObsidian } from 'obsidian-integration-testing';
import { getTemporaryVault } from 'obsidian-integration-testing/vitest-global-setup-plugin';
import {
  describe,
  expect,
  it
} from 'vitest';

// Isolation:
// `npx vitest run --project integration-tests:desktop src/core-replacement/note-composer-replacement.desktop.integration.test.ts`.

const PLUGIN_ID = 'advanced-note-composer';
const PLUGIN_NAME = 'Advanced Note Composer';

interface ReplacementProbe {
  readonly coreMenuItemsHiddenWhileOn: readonly string[];
  readonly coreMenuItemsWhileOff: readonly string[];
  readonly isCoreInPaletteWhileOn: boolean;
  readonly isCoreRegisteredWhileOff: boolean;
  readonly resolvedAfterOff: readonly string[];
  readonly resolvedWhileOff: readonly string[];
  readonly resolvedWhileOn: readonly string[];
}

/*
 * The `Replace the built-in Note composer` setting against a real Obsidian. Every hotkey resolves its command through
 * `app.commands.findCommand`, so that lookup answering a core id with this plugin's command IS the hotkey takeover; the
 * palette lists `listCommands()`. The core plugin's menu items come from its own `file-menu` listener, so a real file
 * menu is built with the setting off and on. The unit tests show the same against stubs; this shows the patches sit
 * where Obsidian looks, and that the menu listener is the one the core plugin registered.
 */
describe('Replace the built-in Note composer', () => {
  it('routes the core commands to this plugin and hides the core menu items only while the setting is on', async () => {
    const result = await evalInObsidian({
      async callback({ app, obsidianModule, pluginId, pluginName }): Promise<ReplacementProbe> {
        const CORE_COMMAND_IDS = ['note-composer:merge-file', 'note-composer:split-file', 'note-composer:extract-heading'];

        interface ReplacementSettingsLike {
          // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- The settings editor assigns it.
          shouldReplaceNoteComposer: boolean;
        }

        interface SettingsEditor {
          readonly editAndSave: (this: void, settingsEditor: (settings: ReplacementSettingsLike) => void) => Promise<void>;
        }

        interface MenuItemLike {
          readonly dom?: HTMLElement;
          readonly section?: string;
        }

        interface MenuLike {
          readonly hide: () => void;
          readonly items: MenuItemLike[];
        }

        const corePlugin = app.internalPlugins.getPluginById('note-composer');
        if (!corePlugin?.enabled) {
          throw new Error('The built-in Note composer is off, so replacing it proves nothing.');
        }

        const plugin = app.plugins.getPlugin(pluginId);
        if (!plugin || !('pluginSettingsComponent' in plugin)) {
          throw new Error('The plugin exposes no settings component.');
        }
        const candidate: unknown = plugin.pluginSettingsComponent;
        if (typeof candidate !== 'object' || candidate === null || !('editAndSave' in candidate)) {
          throw new TypeError('The settings component cannot save.');
        }
        const settingsEditor = candidate as SettingsEditor;

        const notePath = 'note-composer-replacement.md';
        const existing = app.vault.getFileByPath(notePath);
        const note = existing ?? await app.vault.create(notePath, '# Heading\n\nbody\n');

        try {
          await setShouldReplace(false);
          const coreMenuItemsWhileOff = collectCoreMenuItems();
          const resolvedWhileOff = resolveCoreCommands();
          const isCoreRegisteredWhileOff = CORE_COMMAND_IDS.every((id) => Object.hasOwn(app.commands.commands, id));

          await setShouldReplace(true);
          const coreMenuItemsWhileOn = collectCoreMenuItems();
          const resolvedWhileOn = resolveCoreCommands();
          const isCoreInPaletteWhileOn = isCoreInPalette();

          await setShouldReplace(false);
          return {
            coreMenuItemsHiddenWhileOn: coreMenuItemsWhileOff.filter((text) => !coreMenuItemsWhileOn.includes(text)),
            coreMenuItemsWhileOff,
            isCoreInPaletteWhileOn,
            isCoreRegisteredWhileOff,
            resolvedAfterOff: resolveCoreCommands(),
            resolvedWhileOff,
            resolvedWhileOn
          };
        } finally {
          // Left as it was found, because the suites share one Obsidian and one settings file.
          await setShouldReplace(false);
        }

        async function setShouldReplace(shouldReplace: boolean): Promise<void> {
          await settingsEditor.editAndSave((settings) => {
            settings.shouldReplaceNoteComposer = shouldReplace;
          });
        }

        function resolveCoreCommands(): string[] {
          return CORE_COMMAND_IDS.map((id) => app.commands.findCommand(id)?.id ?? '(none)');
        }

        function isCoreInPalette(): boolean {
          return app.commands.listCommands().some((command) => CORE_COMMAND_IDS.includes(command.id));
        }

        function collectCoreMenuItems(): string[] {
          const menu = new obsidianModule.Menu();
          app.workspace.trigger('file-menu', menu, note, 'file-explorer-context-menu');
          const texts = (menu as MenuLike).items
            .filter((item) => item.section !== pluginName)
            .map((item) => item.dom?.textContent ?? '');
          (menu as MenuLike).hide();
          return texts;
        }
      },
      input: { pluginId: PLUGIN_ID, pluginName: PLUGIN_NAME },
      vaultPath: getTemporaryVault().path
    });

    expect(result.resolvedWhileOff).toEqual(['note-composer:merge-file', 'note-composer:split-file', 'note-composer:extract-heading']);
    expect(result.resolvedWhileOn).toEqual([
      `${PLUGIN_ID}:merge-file`,
      `${PLUGIN_ID}:extract-current-selection`,
      `${PLUGIN_ID}:extract-this-heading`
    ]);
    expect(result.resolvedAfterOff).toEqual(result.resolvedWhileOff);
    expect(result.isCoreRegisteredWhileOff).toBe(true);
    expect(result.isCoreInPaletteWhileOn).toBe(false);
    // Exactly the core plugin's `Merge file with...` entry goes; every other non-plugin item stays.
    expect(result.coreMenuItemsHiddenWhileOn).toEqual(['Merge file with...']);
  });
});
