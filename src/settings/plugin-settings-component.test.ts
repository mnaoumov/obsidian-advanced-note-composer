import type { DataHandler } from '@mnaoumov/obsidian-lib/data-handler';
import type { PluginEventSource } from '@mnaoumov/obsidian-lib/plugin/plugin-event-source';
import type { AsyncEventRef } from '@mnaoumov/typescript-lib/async-events';
import type { GenericObject } from '@mnaoumov/typescript-lib/type-guards';

import { PluginDataReadError } from '@mnaoumov/obsidian-lib/data-handler';
import { noopAsync } from '@mnaoumov/typescript-lib/function';
import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import { strictProxy } from '@mnaoumov/typescript-test-toolkit/strict-proxy';
import {
  describe,
  expect,
  it,
  vi
} from 'vitest';

import { menuPlaceableCommandsOfCategory } from './command-visibility/menu-placeable-commands.ts';
import { PluginSettingsComponent } from './plugin-settings-component.ts';
import {
  COMMAND_CATEGORIES,
  COMMAND_CATEGORY_PATH_SETTING_NAMES,
  COMMAND_MENU_PLACEMENTS,
  CommandCategory,
  CommandMenuPlacement,
  PluginSettings
} from './plugin-settings.ts';

/**
 * Every settings property registered with `@mnaoumov/obsidian-lib`'s shared paths validator: the two baseline
 * pairs, the eighteen per-category visibility lists (issue #249) and the sixteen per-category content
 * lists (issue #270 — `Select` has no content pair; see the comment in `plugin-settings.ts`).
 *
 * Spelled out because `registerValidator` needs a property-name LITERAL, so `plugin-settings-component.ts`
 * lists them one by one and can lose one — it did: the `Select` visibility pair went unregistered from
 * issue #249 until #270, so a broken regular expression in those two boxes fell back silently. The two
 * assertions under `paths validator coverage` compare this list against the derived setting-name types,
 * which is what turns the next such omission into a failure here.
 */
const PATHS_VALIDATOR_PROPERTY_NAMES = [
  'createCommandExcludePaths',
  'createCommandIncludePaths',
  'createExcludePaths',
  'createIncludePaths',
  'mergeCommandExcludePaths',
  'mergeCommandIncludePaths',
  'mergeExcludePaths',
  'mergeIncludePaths',
  'moveAndFlattenCommandExcludePaths',
  'moveAndFlattenCommandIncludePaths',
  'moveAndFlattenExcludePaths',
  'moveAndFlattenIncludePaths',
  'renameCommandExcludePaths',
  'renameCommandIncludePaths',
  'reorderCommandExcludePaths',
  'reorderCommandIncludePaths',
  'reorderExcludePaths',
  'reorderIncludePaths',
  'selectCommandExcludePaths',
  'selectCommandIncludePaths',
  'smartCutAndPasteCommandExcludePaths',
  'smartCutAndPasteCommandIncludePaths',
  'smartCutAndPasteExcludePaths',
  'smartCutAndPasteIncludePaths',
  'splitCommandExcludePaths',
  'splitCommandIncludePaths',
  'splitExcludePaths',
  'splitIncludePaths',
  'swapCommandExcludePaths',
  'swapCommandIncludePaths',
  'swapExcludePaths',
  'swapIncludePaths'
] as const;

class TestablePluginSettingsComponent extends PluginSettingsComponent {
  public async runLegacyConverters(record: GenericObject): Promise<void> {
    await this.onLoadRecord(record);
  }
}

function createComponent(): TestablePluginSettingsComponent {
  return new TestablePluginSettingsComponent({
    dataHandler: strictProxy<DataHandler>({}),
    pluginEventSource: strictProxy<PluginEventSource>({})
  });
}

/**
 * Loads a component whose `data.json` is the given record through the REAL load path
 * (`loadWithPromises` → `onloadAsync` → `loadFromFile`) rather than the converters alone — which is what
 * proves a migrated key is actually a recognized plugin setting and survives into `component.settings`.
 *
 * @param record - The persisted record to load.
 * @returns The loaded component.
 */
async function loadComponentFromRecord(record: GenericObject): Promise<TestablePluginSettingsComponent> {
  const component = new TestablePluginSettingsComponent({
    dataHandler: strictProxy<DataHandler>({
      loadData: () => Promise.resolve(record),
      recoveryStore: null,
      saveData: noopAsync
    }),
    pluginEventSource: strictProxy<PluginEventSource>({
      on: () => strictProxy<AsyncEventRef>({})
    })
  });
  await component.loadWithPromises();
  return component;
}

async function validateProperty<PropertyName extends keyof PluginSettings>(
  component: TestablePluginSettingsComponent,
  propertyName: PropertyName,
  value: PluginSettings[PropertyName]
): Promise<null | string> {
  const settings = new PluginSettings();
  settings[propertyName] = value;
  const result = await component.validate(settings);
  return result[propertyName] ?? null;
}

describe('PluginSettingsComponent', () => {
  describe('an unreadable data.json', () => {
    it('should never save the defaults over settings that could not be read', async () => {
      const saveData = vi.fn(noopAsync);
      const component = new TestablePluginSettingsComponent({
        dataHandler: strictProxy<DataHandler>({
          loadData: () =>
            Promise.reject(
              new PluginDataReadError({
                cause: new Error('EBUSY: resource busy or locked'),
                path: '.obsidian/plugins/advanced-note-composer/data.json',
                pluginId: 'advanced-note-composer',
                pluginName: 'Advanced Note Composer'
              })
            ),
          recoveryStore: null,
          saveData
        }),
        pluginEventSource: strictProxy<PluginEventSource>({
          on: () => strictProxy<AsyncEventRef>({})
        })
      });

      await expect(component.loadWithPromises()).rejects.toThrow('could not be read');
      await expect(component.editAndSave((settings) => {
        settings.replacement = '-';
      })).rejects.toThrow('The settings were never loaded from data.json');
      expect(saveData).not.toHaveBeenCalled();
    });
  });

  describe('validators', () => {
    describe('replacement validator', () => {
      it('should reject replacement containing invalid characters', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'replacement', '*')).toBe('Invalid replacement string');
      });

      it('should reject forward slash as replacement', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'replacement', '/')).toBe('Invalid replacement string');
      });

      it('should accept valid replacement string', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'replacement', '_')).toBeNull();
      });

      it('should accept empty replacement string', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'replacement', '')).toBeNull();
      });
    });

    describe('nameTransformTemplate validator', () => {
      it('should accept an empty template', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'nameTransformTemplate', '')).toBeNull();
      });

      it('should accept the rawString token', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'nameTransformTemplate', 'Project {{rawString}}')).toBeNull();
      });

      it('should reject an unknown token', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'nameTransformTemplate', '{{folderName}}')).toBe('Unknown token {{folderName}}');
      });

      it('should accept literal text that is not a valid file name, since the result is sanitized afterwards', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'nameTransformTemplate', '{{rawString}}: extra')).toBeNull();
      });

      it('should accept templater syntax, which cannot be checked until it runs', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'nameTransformTemplate', '<% TOKENS.rawString.replaceAll(": ", " - ") %>')).toBeNull();
      });
    });

    describe('mergeTemplate validator', () => {
      it('should reject template without content token', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'mergeTemplate', 'no token here')).toBe('Merge template should contain {{content}} token');
      });

      it('should accept template with content token', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'mergeTemplate', '\n\n{{content}}')).toBeNull();
      });
    });

    describe('splitTemplate validator', () => {
      it('should reject non-empty template without content token', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'splitTemplate', 'no token here')).toBe('Split template should contain {{content}} token');
      });

      it('should accept template with content token', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'splitTemplate', '{{content}}')).toBeNull();
      });

      it('should accept empty template', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'splitTemplate', '')).toBeNull();
      });
    });

    describe('smartCutAndPasteTemplate validator', () => {
      it('should reject non-empty template without content token', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'smartCutAndPasteTemplate', 'no token here')).toBe('Smart cut & paste template should contain {{content}} token');
      });

      it('should accept template with content token', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'smartCutAndPasteTemplate', '{{content}}')).toBeNull();
      });

      it('should accept empty template', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'smartCutAndPasteTemplate', '')).toBeNull();
      });
    });

    describe('smartCutAndPasteToTopTemplate validator', () => {
      it('should reject non-empty template without content token', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'smartCutAndPasteToTopTemplate', 'no token here'))
          .toBe('Smart cut & paste (to top of file) template should contain {{content}} token');
      });

      it('should accept template with content token', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'smartCutAndPasteToTopTemplate', '{{content}}')).toBeNull();
      });

      it('should accept empty template, which means "use the shared template"', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'smartCutAndPasteToTopTemplate', '')).toBeNull();
      });
    });

    describe('smartCutAndPasteToBottomTemplate validator', () => {
      it('should reject non-empty template without content token', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'smartCutAndPasteToBottomTemplate', 'no token here'))
          .toBe('Smart cut & paste (to bottom of file) template should contain {{content}} token');
      });

      it('should accept template with content token', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'smartCutAndPasteToBottomTemplate', '{{content}}')).toBeNull();
      });

      it('should accept empty template, which means "use the shared template"', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'smartCutAndPasteToBottomTemplate', '')).toBeNull();
      });
    });

    describe('splitIntoFolderNoteNameTemplate validator', () => {
      it('should accept empty note name', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'splitIntoFolderNoteNameTemplate', '')).toBeNull();
      });

      it('should accept a constant note name', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'splitIntoFolderNoteNameTemplate', 'Overview')).toBeNull();
      });

      it('should accept a note name built from tokens', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'splitIntoFolderNoteNameTemplate', '{{newTitle}} index')).toBeNull();
      });

      it('should accept a token whose format contains characters invalid outside a token', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'splitIntoFolderNoteNameTemplate', '{{date:YYYY/MM}}')).toBeNull();
      });

      it('should reject the content token', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'splitIntoFolderNoteNameTemplate', 'Note {{content}}')).toBe('Note name should not contain {{content}} token');
      });

      it('should reject a note name spanning folders', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'splitIntoFolderNoteNameTemplate', 'Notes/Overview')).toBe('Invalid note name');
      });

      it('should reject a note name with characters invalid in a file name', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'splitIntoFolderNoteNameTemplate', 'Over:view')).toBe('Invalid note name');
      });
    });

    describe('mergeFolderIntoFileNoteNameTemplate validator', () => {
      it('should accept empty note name', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'mergeFolderIntoFileNoteNameTemplate', '')).toBeNull();
      });

      it('should accept a note name built from folder tokens', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'mergeFolderIntoFileNoteNameTemplate', '{{folderName}} summary')).toBeNull();
      });

      it('should reject the content token', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'mergeFolderIntoFileNoteNameTemplate', 'Note {{content}}')).toBe('Note name should not contain {{content}} token');
      });

      it('should reject a note name spanning folders', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'mergeFolderIntoFileNoteNameTemplate', 'Notes/Summary')).toBe('Invalid note name');
      });

      it('should reject a note name with characters invalid in a file name', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'mergeFolderIntoFileNoteNameTemplate', 'Sum:mary')).toBe('Invalid note name');
      });
    });

    describe('newFolderNameTemplate validator', () => {
      it('should accept the default template', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'newFolderNameTemplate', '{{index}}. {{safeFolderName}}')).toBeNull();
      });

      it('should accept a template with no index token, which simply does not number', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'newFolderNameTemplate', '{{safeFolderName}}')).toBeNull();
      });

      it('should accept a date token', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'newFolderNameTemplate', '{{date:YYYY}} {{safeFolderName}}')).toBeNull();
      });

      it('should reject an empty template', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'newFolderNameTemplate', '')).toBe('Folder name template should not be empty');
      });

      it('should reject a whitespace-only template', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'newFolderNameTemplate', ' '.repeat(3))).toBe('Folder name template should not be empty');
      });

      it('should reject the folder name token, which this template IS', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'newFolderNameTemplate', '{{folderName}}'))
          .toBe('{{folderName}} cannot be used here, because this template IS the folder name');
      });

      it('should reject the folder path token for the same reason', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'newFolderNameTemplate', '{{folderPath}}'))
          .toBe('{{folderPath}} cannot be used here, because this template IS the folder name');
      });

      it('should reject an unknown token', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'newFolderNameTemplate', '{{nope}}')).toBe('Unknown token {{nope}}');
      });

      it('should reject a template spanning folders', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'newFolderNameTemplate', 'a/{{safeFolderName}}')).toBe('Invalid folder name');
      });

      it('should reject literal characters invalid in a file name', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'newFolderNameTemplate', '{{safeFolderName}}:x')).toBe('Invalid folder name');
      });
    });

    describe('newFolderContentTemplate validator', () => {
      it('should accept an empty template', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'newFolderContentTemplate', '')).toBeNull();
      });

      it('should accept the reporter\'s two-note layout', async () => {
        const component = createComponent();
        const template = '{{file}} !.md\n---\ntitle: "{{folderName}}"\n---\n{{file}} {{safeFolderName}}.md\n# {{folderName}}';
        expect(await validateProperty(component, 'newFolderContentTemplate', template)).toBeNull();
      });

      it('should not report the file marker itself as an unknown token', async () => {
        // It is parsed out as a marker before any token is resolved.
        const component = createComponent();
        expect(await validateProperty(component, 'newFolderContentTemplate', '{{file}} a.md\nbody')).toBeNull();
      });

      it('should reject an unknown token in a note name', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'newFolderContentTemplate', '{{file}} {{nope}}.md\nbody'))
          .toBe('Unknown token {{nope}} in a note name');
      });

      it('should reject an unknown token in a note body', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'newFolderContentTemplate', '{{file}} a.md\n{{nope}}')).toBe('Unknown token {{nope}}');
      });

      it('should reject a note name spanning folders', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'newFolderContentTemplate', '{{file}} sub/a.md\nbody'))
          .toBe('Invalid note name: sub/a.md');
      });
    });

    // Issue #155. The message is `@mnaoumov/obsidian-lib`'s own i18n string, asserted verbatim so an upstream
    // wording change fails here instead of silently degrading the setting's feedback.
    // The command-visibility filter (issue #198) takes the same entry forms and so shares the validator,
    // and so does every per-category pair below it (issue #249) — a broken regex there fails the same
    // silent all-or-nothing way.
    describe.each(PATHS_VALIDATOR_PROPERTY_NAMES)('%s validator', (propertyName) => {
      it('should accept an empty list', async () => {
        const component = createComponent();
        expect(await validateProperty(component, propertyName, [])).toBeNull();
      });

      it('should accept a plain path', async () => {
        const component = createComponent();
        expect(await validateProperty(component, propertyName, ['Inbox'])).toBeNull();
      });

      it('should accept a valid regular expression literal', async () => {
        const component = createComponent();
        expect(await validateProperty(component, propertyName, [String.raw`/^Inbox\/[^\/]*$/`])).toBeNull();
      });

      it('should reject an un-parseable regular expression literal', async () => {
        const component = createComponent();
        expect(await validateProperty(component, propertyName, [String.raw`/^Inbox\/`])).toBe(String.raw`Invalid regular expression: /^Inbox\/ (\ at end of pattern)`);
      });

      it('should report the first invalid entry of a mixed list', async () => {
        const component = createComponent();
        expect(await validateProperty(component, propertyName, ['Inbox', '/^Archive[/', '/^Drafts(/'])).toBe('Invalid regular expression: /^Archive[/ (Unterminated character class)');
      });
    });

    // The cases above prove that every property NAMED in the list has a validator — an unregistered one
    // would accept the un-parseable literal. This is the other half: that the list names every such
    // property. Read off the prototype rather than spelled out again, because a hand-written second copy
    // is exactly what let the `Select` pair go unvalidated from issue #249 until #270.
    it('should list every include/exclude settings property', () => {
      const pathListPropertyNames = Object.getOwnPropertyNames(PluginSettings.prototype)
        .filter((propertyName) => /(?:exclude|include)Paths$/i.test(propertyName))
        .sort();
      expect([...PATHS_VALIDATOR_PROPERTY_NAMES].sort()).toEqual(pathListPropertyNames);
    });
  });

  /*
   * Issue #254 replaced the six per-category placement settings with one per-command map, so there is no
   * settings property left for a validator to bind to. An unknown value out of a hand-edited `data.json`
   * is answered by `PluginSettings.commandMenuPlacement` instead, which is covered in
   * `command-menu-placement.test.ts`.
   */
  describe('commandMenuPlacement', () => {
    it('should answer the default for a command with no stored placement', () => {
      const settings = new PluginSettings();
      expect(settings.commandMenuPlacement('split-note-by-headings-recursively')).toBe(CommandMenuPlacement.EditorMenu);
    });

    it('should answer the default for a command that has no settings row at all', () => {
      const settings = new PluginSettings();
      expect(settings.commandMenuPlacement('merge-folder')).toBe(CommandMenuPlacement.EditorMenu);
    });

    it('should answer every stored placement it is given', () => {
      const settings = new PluginSettings();
      for (const commandMenuPlacement of COMMAND_MENU_PLACEMENTS) {
        settings.commandMenuPlacements.set('rename-heading', commandMenuPlacement);
        expect(settings.commandMenuPlacement('rename-heading')).toBe(commandMenuPlacement);
      }
    });

    it('should answer the default for a stored value that is not a known member', () => {
      const settings = new PluginSettings();
      settings.commandMenuPlacements.set('rename-heading', castTo<CommandMenuPlacement>('bogus'));
      expect(settings.commandMenuPlacement('rename-heading')).toBe(CommandMenuPlacement.EditorMenu);
    });
  });

  describe('legacy settings converters', () => {
    it('should add content token to merge template if missing', async () => {
      const component = createComponent();
      const legacySettings: GenericObject = { mergeTemplate: 'old template' };
      await component.runLegacyConverters(legacySettings);
      expect(legacySettings['mergeTemplate']).toBe('old template\n\n{{content}}');
    });

    it('should not modify merge template if content token exists', async () => {
      const component = createComponent();
      const legacySettings: GenericObject = { mergeTemplate: '{{content}} existing' };
      await component.runLegacyConverters(legacySettings);
      expect(legacySettings['mergeTemplate']).toBe('{{content}} existing');
    });

    it('should add content token to null merge template', async () => {
      const component = createComponent();
      const legacySettings: GenericObject = {};
      await component.runLegacyConverters(legacySettings);
      expect(legacySettings['mergeTemplate']).toBe('\n\n{{content}}');
    });

    it('should convert shouldAddInvalidTitleToFrontmatterTitleKey true to UseForInvalidTitleOnly', async () => {
      const component = createComponent();
      const legacySettings: GenericObject = { shouldAddInvalidTitleToFrontmatterTitleKey: true };
      await component.runLegacyConverters(legacySettings);
      expect(legacySettings['frontmatterTitleMode']).toBe('UseForInvalidTitleOnly');
    });

    it('should convert shouldAddInvalidTitleToFrontmatterTitleKey false to None', async () => {
      const component = createComponent();
      const legacySettings: GenericObject = { shouldAddInvalidTitleToFrontmatterTitleKey: false };
      await component.runLegacyConverters(legacySettings);
      expect(legacySettings['frontmatterTitleMode']).toBe('None');
    });

    it('should not modify settings when shouldAddInvalidTitleToFrontmatterTitleKey is undefined', async () => {
      const component = createComponent();
      const legacySettings: GenericObject = {};
      await component.runLegacyConverters(legacySettings);
      expect(legacySettings['frontmatterTitleMode']).toBeUndefined();
    });

    /*
     * Issue #254: placement moved from six per-category keys to one per-command map. The expansion has to
     * keep an upgraded vault's menus exactly as they were — which for the reporter of #252 means the whole
     * `Split/extract` category still sitting on the margin until they thin it out command by command.
     */
    it('should expand a per-category menu placement across every command of that category', async () => {
      const component = createComponent();
      const legacySettings: GenericObject = { splitCommandMenuPlacement: CommandMenuPlacement.ViewportMenu };
      await component.runLegacyConverters(legacySettings);
      const commandMenuPlacements = castTo<Map<string, CommandMenuPlacement>>(legacySettings['commandMenuPlacements']);
      for (const command of menuPlaceableCommandsOfCategory(CommandCategory.SplitAndExtract)) {
        expect(commandMenuPlacements.get(command.id)).toBe(CommandMenuPlacement.ViewportMenu);
      }
      // Only that category moved.
      expect(commandMenuPlacements.has('rename-heading')).toBe(false);
    });

    it('should write nothing for a per-category menu placement left at the default', async () => {
      const component = createComponent();
      const legacySettings: GenericObject = { splitCommandMenuPlacement: CommandMenuPlacement.EditorMenu };
      await component.runLegacyConverters(legacySettings);
      // An absent key already IS the default, so expanding it would only bloat `data.json`.
      expect(legacySettings['commandMenuPlacements']).toBeUndefined();
    });

    it('should leave the placements alone when no per-category key was stored', async () => {
      const component = createComponent();
      const legacySettings: GenericObject = {};
      await component.runLegacyConverters(legacySettings);
      expect(legacySettings['commandMenuPlacements']).toBeUndefined();
    });

    it('should convert markdownAttachmentSubExtensions to attachmentExtensions', async () => {
      const component = createComponent();
      const legacySettings: GenericObject = { markdownAttachmentSubExtensions: ['excalidraw'] };
      await component.runLegacyConverters(legacySettings);
      expect(legacySettings['attachmentExtensions']).toEqual(['.excalidraw.md']);
      expect(legacySettings['markdownAttachmentSubExtensions']).toBeUndefined();
    });

    it('should normalize a leading dot and surrounding spaces when converting a sub-extension', async () => {
      const component = createComponent();
      const legacySettings: GenericObject = { markdownAttachmentSubExtensions: ['  .excalidraw ', 'drawio'] };
      await component.runLegacyConverters(legacySettings);
      expect(legacySettings['attachmentExtensions']).toEqual(['.excalidraw.md', '.drawio.md']);
    });

    it('should drop a blank sub-extension when converting', async () => {
      const component = createComponent();
      const legacySettings: GenericObject = { markdownAttachmentSubExtensions: ['', ' '.repeat(3), '...'] };
      await component.runLegacyConverters(legacySettings);
      expect(legacySettings['attachmentExtensions']).toEqual([]);
    });

    it('should not set attachmentExtensions when markdownAttachmentSubExtensions is undefined', async () => {
      const component = createComponent();
      const legacySettings: GenericObject = {};
      await component.runLegacyConverters(legacySettings);
      expect(legacySettings['attachmentExtensions']).toBeUndefined();
    });

    // Issue #198's toggle made command blocking borrow the content filter's lists, and issue #271 then
    // retired the all-commands lists both of them wrote to — so the old toggle now has to reach the
    // per-category lists, through the #271 fan-out that runs after it.
    it('should seed every category command list from the old lists when blocking was on', async () => {
      const component = createComponent();
      const legacySettings: GenericObject = {
        excludePaths: ['secret'],
        includePaths: ['allowed'],
        shouldBlockCommandsOnExcludedPaths: true
      };
      await component.runLegacyConverters(legacySettings);
      for (const { commandExcludePathsPropertyName, commandIncludePathsPropertyName } of COMMAND_CATEGORY_PATH_SETTING_NAMES.values()) {
        expect(legacySettings[commandExcludePathsPropertyName]).toEqual(['secret']);
        // The include half matters: the old blocking fired on `isPathIgnored`, which already accounted for
        // `includePaths`, so copying only the exclude half would un-block everything outside the include list.
        expect(legacySettings[commandIncludePathsPropertyName]).toEqual(['allowed']);
      }
      expect(legacySettings['shouldBlockCommandsOnExcludedPaths']).toBeUndefined();
    });

    it('should seed no command path list when blocking was on with no paths configured', async () => {
      const component = createComponent();
      const legacySettings: GenericObject = { shouldBlockCommandsOnExcludedPaths: true };
      await component.runLegacyConverters(legacySettings);
      expect(legacySettings['mergeCommandExcludePaths']).toBeUndefined();
      expect(legacySettings['mergeCommandIncludePaths']).toBeUndefined();
    });

    it('should leave the command path lists alone when blocking was off', async () => {
      const component = createComponent();
      const legacySettings: GenericObject = {
        excludePaths: ['secret'],
        shouldBlockCommandsOnExcludedPaths: false
      };
      await component.runLegacyConverters(legacySettings);
      expect(legacySettings['mergeCommandExcludePaths']).toBeUndefined();
      expect(legacySettings['mergeCommandIncludePaths']).toBeUndefined();
      expect(legacySettings['shouldBlockCommandsOnExcludedPaths']).toBeUndefined();
      // The content half still moves: what was excluded from merges/splits stays excluded, one category
      // at a time (issue #271).
      expect(legacySettings['mergeExcludePaths']).toEqual(['secret']);
    });

    it('should not set the command path lists when the toggle was never persisted', async () => {
      const component = createComponent();
      const legacySettings: GenericObject = {};
      await component.runLegacyConverters(legacySettings);
      expect(legacySettings['mergeCommandExcludePaths']).toBeUndefined();
      expect(legacySettings['mergeCommandIncludePaths']).toBeUndefined();
    });

    // Issue #271 retired the four all-commands lists. Every entry has to reach the per-category lists that
    // replaced them, or an upgraded vault silently loses the paths it was protecting.
    it('should fan a retired content exclude list out to every category with a content pair', async () => {
      const component = createComponent();
      const legacySettings: GenericObject = { excludePaths: ['secret'] };
      await component.runLegacyConverters(legacySettings);
      for (const { contentExcludePathsPropertyName } of COMMAND_CATEGORY_PATH_SETTING_NAMES.values()) {
        if (contentExcludePathsPropertyName === undefined) {
          continue;
        }
        expect(legacySettings[contentExcludePathsPropertyName]).toEqual(['secret']);
      }
      // `Select` has no content pair to receive it, and must not grow one.
      expect(legacySettings['selectExcludePaths']).toBeUndefined();
    });

    it('should fan a retired command exclude list out to every category', async () => {
      const component = createComponent();
      const legacySettings: GenericObject = { commandExcludePaths: ['secret'] };
      await component.runLegacyConverters(legacySettings);
      for (const { commandExcludePathsPropertyName } of COMMAND_CATEGORY_PATH_SETTING_NAMES.values()) {
        expect(legacySettings[commandExcludePathsPropertyName]).toEqual(['secret']);
      }
    });

    // Exclude lists UNION, which is exactly faithful: `PathSettings` ORs its two halves, so one list
    // holding both sets excludes precisely what the retired pair excluded between them.
    it('should concatenate a retired exclude list with a category list already set', async () => {
      const component = createComponent();
      const legacySettings: GenericObject = {
        excludePaths: ['secret'],
        mergeExcludePaths: ['Archive']
      };
      await component.runLegacyConverters(legacySettings);
      expect(legacySettings['mergeExcludePaths']).toEqual(['secret', 'Archive']);
      expect(legacySettings['reorderExcludePaths']).toEqual(['secret']);
    });

    // Include lists cannot union: the retired pair ignored a path unless it matched BOTH lists, while one
    // concatenated list allows a path matching EITHER. A category that already carries include entries
    // therefore keeps them, and the retired half is dropped — an intersection is not expressible as a list.
    it('should seed a retired include list only into the categories that have none', async () => {
      const component = createComponent();
      const legacySettings: GenericObject = {
        includePaths: ['allowed'],
        mergeIncludePaths: ['Projects']
      };
      await component.runLegacyConverters(legacySettings);
      expect(legacySettings['mergeIncludePaths']).toEqual(['Projects']);
      expect(legacySettings['reorderIncludePaths']).toEqual(['allowed']);
    });

    it('should write no path list when no retired list was set', async () => {
      const component = createComponent();
      const legacySettings: GenericObject = { mergeExcludePaths: ['Archive'] };
      await component.runLegacyConverters(legacySettings);
      expect(legacySettings['mergeExcludePaths']).toEqual(['Archive']);
      expect(legacySettings['reorderExcludePaths']).toBeUndefined();
      expect(legacySettings['reorderCommandExcludePaths']).toBeUndefined();
    });

    // Issue #288 retired Rename's content pair. All it did was refuse to rename what it covered, which is
    // what Rename's command pair does, so its entries move there: excludes union, as every exclude does.
    it('should fold the retired Rename content pair into the Rename command pair', async () => {
      const component = createComponent();
      const legacySettings: GenericObject = {
        renameCommandExcludePaths: ['Drafts'],
        renameExcludePaths: ['Archive'],
        renameIncludePaths: ['Projects']
      };
      await component.runLegacyConverters(legacySettings);
      expect(legacySettings['renameCommandExcludePaths']).toEqual(['Archive', 'Drafts']);
      expect(legacySettings['renameCommandIncludePaths']).toEqual(['Projects']);
    });

    // Include lists cannot union, for the reason the #271 fan-out gives: a command include list already
    // set wins, and the retired half is dropped.
    it('should keep a Rename command include list already set', async () => {
      const component = createComponent();
      const legacySettings: GenericObject = {
        renameCommandIncludePaths: ['Work'],
        renameIncludePaths: ['Projects']
      };
      await component.runLegacyConverters(legacySettings);
      expect(legacySettings['renameCommandIncludePaths']).toEqual(['Work']);
    });

    // A pre-#271 vault reached Rename's content pair through the all-commands content list, so that list
    // now reaches Rename's command pair instead — and only once, even when blocking was on and the command
    // half fanned the same entries in already.
    it('should route a retired all-commands content list to the Rename command pair', async () => {
      const component = createComponent();
      const legacySettings: GenericObject = { excludePaths: ['secret'], includePaths: ['allowed'] };
      await component.runLegacyConverters(legacySettings);
      expect(legacySettings['renameCommandExcludePaths']).toEqual(['secret']);
      expect(legacySettings['renameCommandIncludePaths']).toEqual(['allowed']);
    });

    it('should carry a Rename content exclude list through a real load as a command block', async () => {
      const component = await loadComponentFromRecord({ renameExcludePaths: ['Archive'] });

      expect(component.settings.renameCommandExcludePaths).toEqual(['Archive']);
      expect(component.settings.shouldBlockCommandOnPath('Archive/folder', CommandCategory.Rename)).toBe(true);
      expect(component.settings.shouldBlockCommandOnPath('Archive/folder', CommandCategory.Merge)).toBe(false);
    });

    // Driving the REAL load pipeline, not just the converters: this is what proves the migrated keys are
    // recognized plugin settings that survive into `component.settings` — the per-category accessor pairs
    // would be silently dropped if the base did not enumerate them.
    it('should carry a pre-#198 data.json through a real load with its blocking behavior intact', async () => {
      const component = await loadComponentFromRecord({
        excludePaths: ['secret'],
        shouldBlockCommandsOnExcludedPaths: true
      });

      expect(component.settings.mergeCommandExcludePaths).toEqual(['secret']);
      // The behavior the upgraded user had before: commands hidden on the excluded path, and only there.
      for (const commandCategory of COMMAND_CATEGORIES) {
        expect(component.settings.shouldBlockCommandOnPath('secret/note.md', commandCategory)).toBe(true);
        expect(component.settings.shouldBlockCommandOnPath('public/note.md', commandCategory)).toBe(false);
      }
      // And the content filter still refuses that path, one category at a time now.
      expect(component.settings.isPathIgnored('secret/note.md', CommandCategory.Merge)).toBe(true);
    });

    it('should leave a pre-#198 data.json with blocking off offering commands everywhere', async () => {
      const component = await loadComponentFromRecord({
        excludePaths: ['secret'],
        shouldBlockCommandsOnExcludedPaths: false
      });

      expect(component.settings.mergeCommandExcludePaths).toEqual([]);
      expect(component.settings.mergeCommandIncludePaths).toEqual([]);
      expect(component.settings.shouldBlockCommandOnPath('secret/note.md', CommandCategory.Merge)).toBe(false);
      expect(component.settings.isPathIgnored('secret/note.md', CommandCategory.Merge)).toBe(true);
    });

    // Issue #249's own version of the accessor question above: the per-category pairs are getters too, so
    // the real load pipeline is what proves they are recognized settings that survive a `data.json` rather
    // than values the base silently drops on the way in.
    it('should carry a per-category list through a real load and block only that category', async () => {
      const component = await loadComponentFromRecord({
        mergeCommandExcludePaths: ['secret']
      });

      expect(component.settings.mergeCommandExcludePaths).toEqual(['secret']);
      expect(component.settings.shouldBlockCommandOnPath('secret/note.md', CommandCategory.Merge)).toBe(true);
      expect(component.settings.shouldBlockCommandOnPath('secret/note.md', CommandCategory.Reorder)).toBe(false);
      expect(component.settings.shouldBlockCommandOnPath('public/note.md', CommandCategory.Merge)).toBe(false);
    });

    // A `data.json` written before issue #271 carries the all-commands key and none of the per-category
    // ones, and must behave exactly as it did — which is the whole point of the fan-out.
    it('should leave a pre-#271 data.json blocking every category as it did', async () => {
      const component = await loadComponentFromRecord({
        commandExcludePaths: ['secret']
      });

      expect(component.settings.mergeCommandExcludePaths).toEqual(['secret']);
      for (const commandCategory of COMMAND_CATEGORIES) {
        expect(component.settings.shouldBlockCommandOnPath('secret/note.md', commandCategory)).toBe(true);
        expect(component.settings.shouldBlockCommandOnPath('public/note.md', commandCategory)).toBe(false);
      }
    });
  });

  describe('reorder validators (issue #216)', () => {
    describe('reorderedFolderNameTemplate validator', () => {
      it('should accept the default template', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'reorderedFolderNameTemplate', '{{index}}. {{safeFolderName}}')).toBeNull();
      });

      it('should accept a template that pads the index and puts it last', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'reorderedFolderNameTemplate', '{{safeFolderName}} ({{index:000}})')).toBeNull();
      });

      it('should reject an empty template', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'reorderedFolderNameTemplate', '  ')).toBe('Folder name template should not be empty');
      });

      it('should reject a template with no index, which could not renumber anything', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'reorderedFolderNameTemplate', '{{safeFolderName}}'))
          .toBe('Folder name template should contain {{index}}, which is the number it writes');
      });

      it('should reject a template that never names the folder, which would drop the name', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'reorderedFolderNameTemplate', '{{index}}. {{parentFolder}}'))
          .toBe('Folder name template should contain {{safeFolderName}}, or renumbering would drop the name');
      });

      it('should reject the token this template itself produces', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'reorderedFolderNameTemplate', '{{index}}. {{folderName}}'))
          .toBe('{{folderName}} cannot be used here, because this template IS the name');
      });

      it('should reject the typed name, which a reorder never has', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'reorderedFolderNameTemplate', '{{index}}. {{rawFolderName}}'))
          .toBe('{{rawFolderName}} cannot be used here, because this template IS the name');
      });

      it('should reject an unknown token', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'reorderedFolderNameTemplate', '{{index}}. {{safeFolderName}} {{nope}}'))
          .toBe('Unknown token {{nope}}');
      });

      it('should reject a name that could not be a single folder name', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'reorderedFolderNameTemplate', '{{index}}/{{safeFolderName}}')).toBe('Invalid folder name');
      });
    });

    describe('reorderedFileNameTemplate validator', () => {
      it('should accept the default template', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'reorderedFileNameTemplate', '{{index}}. {{safeName}}')).toBeNull();
      });

      it('should reject a template with no index', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'reorderedFileNameTemplate', '{{safeName}}'))
          .toBe('File name template should contain {{index}}, which is the number it writes');
      });

      it('should reject a template that never names the file', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'reorderedFileNameTemplate', '{{index}}. {{parentFolder}}'))
          .toBe('File name template should contain {{safeName}}, or renumbering would drop the name');
      });

      it('should reject the token this template itself produces', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'reorderedFileNameTemplate', '{{index}}. {{name}}'))
          .toBe('{{name}} cannot be used here, because this template IS the name');
      });

      it('should reject an unknown token', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'reorderedFileNameTemplate', '{{index}}. {{safeName}} {{nope}}')).toBe('Unknown token {{nope}}');
      });
    });

    describe('folderNoteTitleTemplate validator', () => {
      it('should accept the default template', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'folderNoteTitleTemplate', '{{folderName}}')).toBeNull();
      });

      it('should accept an empty template, which is how the property is left alone', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'folderNoteTitleTemplate', '')).toBeNull();
      });

      it('should accept a title that is not a valid file name, a title being no such thing', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'folderNoteTitleTemplate', '{{parentFolder}}: {{folderName}}')).toBeNull();
      });

      it('should reject the typed name, which describes nothing about the folder', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'folderNoteTitleTemplate', '{{rawFolderName}}'))
          .toBe('{{rawFolderName}} cannot be used here, because the property describes the folder rather than what was typed');
      });

      it('should reject an unknown token', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'folderNoteTitleTemplate', '{{nope}}')).toBe('Unknown token {{nope}}');
      });
    });

    describe('folderNoteAliasesTemplate validator (issue #217)', () => {
      it('should accept the default template', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'folderNoteAliasesTemplate', '{{safeFolderName}}')).toBeNull();
      });

      it('should accept an empty template, which is how the property is left alone', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'folderNoteAliasesTemplate', '')).toBeNull();
      });

      it('should reject the typed name, which describes nothing about the folder', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'folderNoteAliasesTemplate', '{{rawFolderName}}'))
          .toBe('{{rawFolderName}} cannot be used here, because the property describes the folder rather than what was typed');
      });

      it('should reject an unknown token', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'folderNoteAliasesTemplate', '{{nope}}')).toBe('Unknown token {{nope}}');
      });
    });

    describe('headingNumberTemplate validator', () => {
      it('should accept the default per-sibling template', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'headingNumberTemplate', '{{index}}. {{headingText}}')).toBeNull();
      });

      it('should accept an outline template', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'headingNumberTemplate', '{{outlineIndex:00}} {{headingText}}')).toBeNull();
      });

      it('should reject an empty template', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'headingNumberTemplate', ' ')).toBe('Heading number template should not be empty');
      });

      it('should reject a line break, since a heading is one line', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'headingNumberTemplate', '{{index}}.\n{{headingText}}')).toBe('Heading number template should be a single line');
      });

      it('should reject an unknown token', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'headingNumberTemplate', '{{index}}. {{safeName}}')).toBe('Unknown token {{safeName}}');
      });

      it('should require a number token', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'headingNumberTemplate', '{{headingText}}'))
          .toBe('Heading number template should contain {{index}} or {{outlineIndex}}, which is the number it writes');
      });

      it('should require the heading text', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'headingNumberTemplate', '{{index}}.'))
          .toBe('Heading number template should contain {{headingText}}, or numbering would drop the heading\'s text');
      });
    });

    describe('reorderedFileTitleTemplate validator', () => {
      it('should accept an empty template, which is the default and leaves the property alone', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'reorderedFileTitleTemplate', '')).toBeNull();
      });

      it('should accept the new basename with its index', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'reorderedFileTitleTemplate', '{{name}}')).toBeNull();
      });

      it('should reject an unknown token', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'reorderedFileTitleTemplate', '{{nope}}')).toBe('Unknown token {{nope}}');
      });
    });

    describe('folderNoteNameTemplate validator', () => {
      it('should accept a note named after its folder', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'folderNoteNameTemplate', '{{folderName}}')).toBeNull();
      });

      it('should reject a name spanning folders', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'folderNoteNameTemplate', 'notes/{{folderName}}')).toBe('Invalid note name');
      });
    });
  });

  describe('auto-numbered split validators (issue #269)', () => {
    describe('numberedSplitFolderNameTemplate validator', () => {
      it('should accept an empty template, which is the default and switches numbering off', async () => {
        // The one rule these do NOT share with the reorder templates: a reorder always renames, so an
        // empty template would leave it with no name to write, while here empty IS the opt-out.
        const component = createComponent();
        expect(await validateProperty(component, 'numberedSplitFolderNameTemplate', '')).toBeNull();
      });

      it('should accept a template that pads the index and puts it last', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'numberedSplitFolderNameTemplate', '{{safeFolderName}} ({{index:000}})')).toBeNull();
      });

      it('should reject a template with no index, which would number nothing', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'numberedSplitFolderNameTemplate', '{{safeFolderName}}'))
          .toBe('Auto-numbered split folder name template should contain {{index}}, which is the number it writes');
      });

      it('should reject a template that never names the folder, which would drop the name', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'numberedSplitFolderNameTemplate', '{{index}}. {{parentFolder}}'))
          .toBe('Auto-numbered split folder name template should contain {{safeFolderName}}, or renumbering would drop the name');
      });

      it('should reject the token this template itself produces', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'numberedSplitFolderNameTemplate', '{{index}}. {{folderName}}'))
          .toBe('{{folderName}} cannot be used here, because this template IS the name');
      });

      it('should reject a name that could not be a single folder name', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'numberedSplitFolderNameTemplate', '{{index}}/{{safeFolderName}}'))
          .toBe('Invalid auto-numbered split folder name');
      });
    });

    describe('numberedSplitNoteNameTemplate validator', () => {
      it('should accept an empty template, which is the default and switches numbering off', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'numberedSplitNoteNameTemplate', '')).toBeNull();
      });

      it('should accept the reporter\'s own numbering', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'numberedSplitNoteNameTemplate', '{{index}}. {{safeName}}')).toBeNull();
      });

      it('should reject a template with no index, which would number nothing', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'numberedSplitNoteNameTemplate', '{{safeName}}'))
          .toBe('Auto-numbered split note name template should contain {{index}}, which is the number it writes');
      });

      it('should reject the token this template itself produces', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'numberedSplitNoteNameTemplate', '{{index}}. {{name}}'))
          .toBe('{{name}} cannot be used here, because this template IS the name');
      });

      it('should reject an unknown token', async () => {
        const component = createComponent();
        expect(await validateProperty(component, 'numberedSplitNoteNameTemplate', '{{index}}. {{safeName}} {{nope}}'))
          .toBe('Unknown token {{nope}}');
      });
    });
  });
});

interface LoadedComponentWithSaves {
  readonly component: TestablePluginSettingsComponent;
  readonly savedRecords: GenericObject[];
}

describe('retired shouldAddCommandsToSubmenu', () => {
  async function loadAndCaptureSave(record: GenericObject): Promise<LoadedComponentWithSaves> {
    const savedRecords: GenericObject[] = [];
    const component = new TestablePluginSettingsComponent({
      dataHandler: strictProxy<DataHandler>({
        loadData: () => Promise.resolve(record),
        recoveryStore: null,
        saveData: async (data: unknown) => {
          savedRecords.push(castTo<GenericObject>(data));
          await noopAsync();
        }
      }),
      pluginEventSource: strictProxy<PluginEventSource>({
        on: () => strictProxy<AsyncEventRef>({})
      })
    });
    await component.loadWithPromises();
    return { component, savedRecords };
  }

  it('should carry a stored false into the obsidian-lib command switches', async () => {
    const { component, savedRecords } = await loadAndCaptureSave({ shouldAddCommandsToSubmenu: false });
    expect(component.getLibraryRecordValue('commandSwitches')).toEqual({ shouldAddCommandsToSubmenu: false });
    const lastSavedRecord = savedRecords.at(-1);
    expect(lastSavedRecord?.['shouldAddCommandsToSubmenu']).toBeUndefined();
    expect(lastSavedRecord?.['__obsidianLib']).toEqual({ commandSwitches: { shouldAddCommandsToSubmenu: false } });
  });

  it('should write no switch for the old default', async () => {
    const { component } = await loadAndCaptureSave({ shouldAddCommandsToSubmenu: true });
    expect(component.getLibraryRecordValue('commandSwitches')).toBeUndefined();
  });

  it('should write no switch when the key was never stored', async () => {
    const { component } = await loadAndCaptureSave({});
    expect(component.getLibraryRecordValue('commandSwitches')).toBeUndefined();
  });

  it('should keep a submenu choice already made in the switches', async () => {
    const { component } = await loadAndCaptureSave({
      __obsidianLib: { commandSwitches: { hiddenCommandIds: ['a'], shouldAddCommandsToSubmenu: true } },
      shouldAddCommandsToSubmenu: false
    });
    expect(component.getLibraryRecordValue('commandSwitches')).toEqual({ hiddenCommandIds: ['a'], shouldAddCommandsToSubmenu: true });
  });

  it('should keep the hidden commands when carrying the value over', async () => {
    const { component } = await loadAndCaptureSave({
      __obsidianLib: { commandSwitches: { hiddenCommandIds: ['a'] } },
      shouldAddCommandsToSubmenu: false
    });
    expect(component.getLibraryRecordValue('commandSwitches')).toEqual({ hiddenCommandIds: ['a'], shouldAddCommandsToSubmenu: false });
  });

  it('should carry a false imported from an old export', async () => {
    const { component } = await loadAndCaptureSave({});
    await component.importFromJson(JSON.stringify({ shouldAddCommandsToSubmenu: false }));
    expect(component.getLibraryRecordValue('commandSwitches')).toEqual({ shouldAddCommandsToSubmenu: false });
  });

  it('should write no switch when an imported export holds the old default', async () => {
    const { component } = await loadAndCaptureSave({});
    await component.importFromJson(JSON.stringify({ shouldAddCommandsToSubmenu: true }));
    expect(component.getLibraryRecordValue('commandSwitches')).toBeUndefined();
  });
});
