import type {
  PluginSettingsImportResult,
  ReadonlyPluginSettingsState
} from '@mnaoumov/obsidian-lib/components/plugin-settings-component';
import type { DataHandler } from '@mnaoumov/obsidian-lib/data-handler';
import type { PluginEventSource } from '@mnaoumov/obsidian-lib/plugin/plugin-event-source';
import type { MaybeReturn } from '@mnaoumov/typescript-lib/type';

import {
  COMMAND_SWITCHES_RECORD_KEY,
  parseCommandSwitchesRecord
} from '@mnaoumov/obsidian-lib/command-handlers/command-switches';
import { PluginSettingsComponentBase } from '@mnaoumov/obsidian-lib/components/plugin-settings-component';
import { pathsValidator } from '@mnaoumov/obsidian-lib/path-settings';

import type {
  CreateFolderTemplateTokens,
  HeadingNumberTemplateTokens,
  NameTransformTokens,
  ReorderedFileTemplateTokens
} from '../templates/template-tokens.ts';
import type {
  CommandCategoryContentPathsSettingName,
  CommandCategoryPathsSettingName
} from './plugin-settings.ts';

import { INVALID_CHARACTERS_REG_EXP } from '../composers/filename-validation.ts';
import { parseFolderContentTemplate } from '../create/folder-with-notes/folder-content-template.ts';
import {
  HEADING_INDEX_TOKEN_KEYS,
  HEADING_TEXT_TOKEN_KEY
} from '../reorder/headings/heading-numbering.ts';
import {
  BASE_TOKEN_KEYS,
  ReorderItemKind
} from '../reorder/reorder-items.ts';
import { TEMPLATE_TOKEN_REG_EXP } from '../templates/template-token-reg-exp.ts';
import {
  getTemplateTokenKeys,
  resolveCreateFolderTemplateTokens,
  resolveHeadingNumberTemplateTokens,
  resolveNameTransformTokens,
  resolveReorderedFileTemplateTokens
} from '../templates/template-tokens.ts';
import { menuPlaceableCommandsOfCategory } from './command-visibility/menu-placeable-commands.ts';
import {
  COMMAND_CATEGORY_PATH_SETTING_NAMES,
  CommandCategory,
  CommandMenuPlacement,
  FrontmatterTitleMode,
  PluginSettings
} from './plugin-settings.ts';

/**
 * Token keys that only mean something once the folder EXISTS, so they cannot appear in the template that
 * names it — that template is what produces them.
 */
const FOLDER_ONLY_TOKEN_KEYS = new Set(['folderName'.toLowerCase(), 'folderPath'.toLowerCase()]);

/**
 * Stand-in values for validating a create-folder template without creating anything. Only their shape
 * matters: the point is to make the resolver run so an unknown token key throws where the user can see it,
 * rather than at the moment they invoke the command.
 */
const SAMPLE_CREATE_FOLDER_TOKENS: CreateFolderTemplateTokens = {
  folderName: '1. Sample',
  folderPath: 'Parent/1. Sample',
  index: 1,
  parentFolder: 'Parent',
  parentFolderPath: 'Parent',
  rawFolderName: 'sample',
  safeFolderName: 'Sample'
};

/**
 * Stand-in value for validating a `nameTransformTemplate` without a name to transform. As with
 * {@link SAMPLE_CREATE_FOLDER_TOKENS}, only its shape matters — the point is to make the resolver run.
 */
const SAMPLE_NAME_TRANSFORM_TOKENS: NameTransformTokens = { rawString: 'Sample' };

/**
 * Stand-in values for validating a reordered-FILE template. As above, only the shape matters.
 */
const SAMPLE_HEADING_NUMBER_TOKENS: HeadingNumberTemplateTokens = {
  headingText: 'Sample',
  index: 1,
  outlineIndex: [1]
};

const SAMPLE_REORDERED_FILE_TOKENS: ReorderedFileTemplateTokens = {
  extension: '.md',
  index: 1,
  name: '1. Sample',
  parentFolder: 'Parent',
  parentFolderPath: 'Parent',
  path: 'Parent/1. Sample.md',
  safeName: 'Sample'
};

/**
 * Token keys a reordered FILE's name template cannot use: they are what that template PRODUCES.
 */
const REORDER_FILE_RESULT_TOKEN_KEYS = new Set(['name', 'path']);

/**
 * The name someone TYPED into the create-folder prompt. A reorder never has one, so this is meaningless in
 * every reorder template, the title included.
 */
const RAW_FOLDER_NAME_TOKEN_KEY = 'rawFolderName'.toLowerCase();

/**
 * Token keys a reorder's folder NAME template cannot use: the two it produces itself, plus the typed name.
 */
const REORDER_FOLDER_FORBIDDEN_TOKEN_KEYS = new Set([...FOLDER_ONLY_TOKEN_KEYS, RAW_FOLDER_NAME_TOKEN_KEY]);

/**
 * What a reorder TITLE template cannot use — only the typed name.
 *
 * It deliberately does NOT inherit the rest of the name template's ban: `{{folderName}}` is precisely what
 * a title wants (it is the default), because by the time the title is written the folder HAS its new name.
 */
const REORDER_TYPED_NAME_TOKEN_KEYS = new Set([RAW_FOLDER_NAME_TOKEN_KEY]);

/**
 * The name of any per-category path list — content or visibility — as the issue #271 fan-out addresses it.
 */
type CategoryPathsSettingName = CommandCategoryContentPathsSettingName | CommandCategoryPathsSettingName;

/**
 * The settings record a legacy converter is handed: a partial of the retired keys and a partial of the
 * current ones, which is what lets the fan-out read the former and write the latter.
 */
type LegacyPathSettings = Partial<LegacySettings> & Partial<PluginSettings>;

interface PluginSettingsComponentConstructorParams {
  readonly dataHandler: DataHandler;
  readonly pluginEventSource: PluginEventSource;
}

interface ValidateReorderNameTemplateParams {
  /**
   * The token carrying the item's own name — the one the template must contain.
   */
  readonly baseTokenKey: string;

  /**
   * Reports the first token key this kind's resolver does not know.
   *
   * @param template - The template to check.
   * @returns The unknown key, or `null` when every token resolves.
   */
  readonly findUnknownTokenKey: (this: void, template: string) => null | string;

  /**
   * Token keys this kind's name template may not use.
   */
  readonly forbiddenTokenKeys: ReadonlySet<string>;

  /**
   * How the message names what is being validated, e.g. `Folder name`.
   */
  readonly subject: string;
  readonly value: string;
}

/* v8 ignore start -- LegacySettings is only instantiated during legacy settings migration. */
class LegacySettings {
  /**
   * The all-commands command-VISIBILITY pair, retired by issue #271 in favour of the nine per-category
   * pairs it used to be a baseline for.
   */
  public commandExcludePaths: string[] = [];
  public commandIncludePaths: string[] = [];
  // eslint-disable-next-line unicorn/no-non-function-verb-prefix -- A retired settings key, named by the category it covered.
  public createCommandMenuPlacement?: CommandMenuPlacement;

  /**
   * The all-commands CONTENT pair, retired by issue #271 alongside the visibility pair above.
   */
  public excludePaths: string[] = [];
  public includePaths: string[] = [];
  public markdownAttachmentSubExtensions: string[] = [];
  public renameCommandMenuPlacement?: CommandMenuPlacement;

  /**
   * Rename's CONTENT pair, retired by issue #288: its only reader was the source refusal that issue removed.
   */
  public renameExcludePaths: string[] = [];
  public renameIncludePaths: string[] = [];
  public reorderCommandMenuPlacement?: CommandMenuPlacement;

  /**
   * The plugin's own submenu switch, retired when obsidian-lib's command switches took the job (issue #317).
   */
  public shouldAddCommandsToSubmenu = true;
  public shouldAddInvalidTitleToFrontmatterTitleKey = true;
  public shouldBlockCommandsOnExcludedPaths = false;
  public smartCutAndPasteCommandMenuPlacement?: CommandMenuPlacement;
  public splitCommandMenuPlacement?: CommandMenuPlacement;
  public swapCommandMenuPlacement?: CommandMenuPlacement;
}
/* v8 ignore stop */

export class PluginSettingsComponent extends PluginSettingsComponentBase<PluginSettings> {
  /**
   * The retired `shouldAddCommandsToSubmenu` value a load just read, held until the load finishes, because the
   * library record it moves into is read before the legacy converters run and only writable once the load is done.
   */
  private retiredShouldAddCommandsToSubmenu: boolean | undefined;

  public constructor(params: PluginSettingsComponentConstructorParams) {
    super({
      ...params,
      pluginSettingsClass: PluginSettings
    });
  }

  /**
   * Imports the settings, carrying a retired `shouldAddCommandsToSubmenu: false` from an old export into the command
   * switches. An import runs the legacy converters but no load, so `onLoadSettings` alone would leave the submenu on
   * until the next reload.
   *
   * @param json - The JSON text.
   * @param context - The save context.
   * @returns The import result.
   */
  public override async importFromJson(json: string, context?: unknown): Promise<PluginSettingsImportResult> {
    const result = await super.importFromJson(json, context);
    await this.moveRetiredSubmenuSetting();
    return result;
  }

  /**
   * Carries a retired `shouldAddCommandsToSubmenu: false` into obsidian-lib's command switches (issue #317), so a
   * vault that turned the submenu off keeps its flat menus. `true` was the default, which an absent switch already
   * means, and a submenu choice already made in the switches is never overwritten.
   *
   * @param loadedState - The loaded settings state.
   * @param isInitialLoad - Whether this is the initial load.
   */
  protected override async onLoadSettings(loadedState: ReadonlyPluginSettingsState<PluginSettings>, isInitialLoad: boolean): Promise<void> {
    await super.onLoadSettings(loadedState, isInitialLoad);
    await this.moveRetiredSubmenuSetting();
  }

  protected override registerLegacySettingsConverters(): void {
    super.registerLegacySettingsConverters();
    this.registerLegacySettingsConverter(PluginSettings, (legacySettings) => {
      if (legacySettings.mergeTemplate?.includes('{{content}}')) {
        return;
      }

      legacySettings.mergeTemplate ??= '';
      legacySettings.mergeTemplate += '\n\n{{content}}';
    });

    this.registerLegacySettingsConverter(LegacySettings, (legacySettings) => {
      // Moved into obsidian-lib's command switches once the load finishes; see `onLoadSettings`. Set only when
      // present: the load reads its own normalized record again, which no longer holds the key, before it finishes.
      if (legacySettings.shouldAddCommandsToSubmenu !== undefined) {
        this.retiredShouldAddCommandsToSubmenu = legacySettings.shouldAddCommandsToSubmenu;
      }

      if (legacySettings.shouldAddInvalidTitleToFrontmatterTitleKey !== undefined) {
        legacySettings.frontmatterTitleMode = legacySettings.shouldAddInvalidTitleToFrontmatterTitleKey
          ? FrontmatterTitleMode.UseForInvalidTitleOnly
          : FrontmatterTitleMode.None;
      }

      // `markdownAttachmentSubExtensions` configured invented SUB-extensions matched against the base
      // name of a markdown file, so `excalidraw` meant exactly `*.excalidraw.md`. Its successor
      // `attachmentExtensions` configures REAL extensions matched against the whole name, which is what
      // `@mnaoumov/obsidian-lib` `isTreatedAsAttachment` takes. Appending `.md` is therefore the faithful
      // conversion — and the migration is mandatory rather than cosmetic, because a bare `excalidraw`
      // survives the shared predicate's normalization only to match nothing at all.
      if (legacySettings.markdownAttachmentSubExtensions !== undefined) {
        legacySettings.attachmentExtensions = legacySettings.markdownAttachmentSubExtensions
          .map((subExtension) => subExtension.trim().replace(/^\.+/, ''))
          .filter((subExtension) => subExtension !== '')
          .map((subExtension) => `.${subExtension}.md`);
      }

      // `shouldBlockCommandsOnExcludedPaths` made command blocking borrow the CONTENT filter's lists;
      // Issue #198 gave command visibility a filter of its own, so the toggle is gone. Seeding both halves
      // of the new filter from the old lists is what keeps an upgraded vault behaving identically: the old
      // blocking fired on `isPathIgnored`, which already accounted for `includePaths`, so copying only the
      // exclude half would silently un-block everything outside a configured include list. With the toggle
      // off there is nothing to carry over — two empty lists ARE that behavior — so the key is simply
      // dropped (`@mnaoumov/obsidian-lib` deletes it from the record, since it is no longer a plugin setting).
      if (legacySettings.shouldBlockCommandsOnExcludedPaths) {
        legacySettings.commandIncludePaths = legacySettings.includePaths ?? [];
        legacySettings.commandExcludePaths = legacySettings.excludePaths ?? [];
      }

      /*
       * Issue #271 retired those four all-commands lists — `includePaths` / `excludePaths` (CONTENT) and
       * `commandIncludePaths` / `commandExcludePaths` (VISIBILITY) — that every category's own pair used
       * to narrow. Keeping both invited a vault with entries in the all-commands list AND in a category
       * list, where neither row on its own explained what the plugin did; the per-category pairs that
       * issues #249 and #270 completed are the whole filter now.
       *
       * Dropping the retired lists silently would un-protect every path they covered — including the
       * attachment folder the old `Exclude paths` description told users to list — so they are fanned out
       * across every category instead, and the upgraded vault behaves as it did.
       *
       * This runs AFTER the block above on purpose: that one can still populate the visibility pair from
       * an even older toggle, and what it writes has to be fanned out too.
       */
      const retiredIncludePaths = legacySettings.includePaths ?? [];
      const retiredExcludePaths = legacySettings.excludePaths ?? [];
      const retiredCommandIncludePaths = legacySettings.commandIncludePaths ?? [];
      const retiredCommandExcludePaths = legacySettings.commandExcludePaths ?? [];
      for (const pathSettingNames of COMMAND_CATEGORY_PATH_SETTING_NAMES.values()) {
        // `Select` passes `undefined` for the content pair — it has none — and the helpers ignore it.
        fanOutRetiredIncludePaths(legacySettings, pathSettingNames.contentIncludePathsPropertyName, retiredIncludePaths);
        fanOutRetiredExcludePaths(legacySettings, pathSettingNames.contentExcludePathsPropertyName, retiredExcludePaths);
        fanOutRetiredIncludePaths(legacySettings, pathSettingNames.commandIncludePathsPropertyName, retiredCommandIncludePaths);
        fanOutRetiredExcludePaths(legacySettings, pathSettingNames.commandExcludePathsPropertyName, retiredCommandExcludePaths);
      }

      foldRetiredRenameContentPaths(legacySettings, retiredIncludePaths, retiredExcludePaths);

      /*
       * Menu placement was chosen one CATEGORY at a time (issue #252) and is now chosen one COMMAND at a
       * time (issue #254), so each retired key is expanded across every command of its category — which is
       * exactly what that key used to mean, and leaves an upgraded vault with the menus it had.
       *
       * A category left at the default writes nothing: an absent key already IS the default, so expanding
       * it would put thirty entries nobody chose into `data.json` and make the next default change
       * unreachable for anyone who had ever opened the settings tab.
       */
      const legacyCategoryMenuPlacements: readonly (readonly [CommandCategory, CommandMenuPlacement | undefined])[] = [
        [CommandCategory.Create, legacySettings.createCommandMenuPlacement],
        [CommandCategory.Rename, legacySettings.renameCommandMenuPlacement],
        [CommandCategory.Reorder, legacySettings.reorderCommandMenuPlacement],
        [CommandCategory.SmartCutAndPaste, legacySettings.smartCutAndPasteCommandMenuPlacement],
        [CommandCategory.SplitAndExtract, legacySettings.splitCommandMenuPlacement],
        [CommandCategory.Swap, legacySettings.swapCommandMenuPlacement]
      ];
      const commandMenuPlacements = legacySettings.commandMenuPlacements ?? new Map<string, CommandMenuPlacement>();
      for (const [commandCategory, commandMenuPlacement] of legacyCategoryMenuPlacements) {
        if (commandMenuPlacement === undefined || commandMenuPlacement === CommandMenuPlacement.EditorMenu) {
          continue;
        }
        for (const command of menuPlaceableCommandsOfCategory(commandCategory)) {
          commandMenuPlacements.set(command.id, commandMenuPlacement);
        }
      }
      if (commandMenuPlacements.size > 0) {
        legacySettings.commandMenuPlacements = commandMenuPlacements;
      }
    });
  }

  protected override registerValidators(): void {
    super.registerValidators();
    this.registerValidator('replacement', (value): MaybeReturn<string> => {
      if (INVALID_CHARACTERS_REG_EXP.test(value) || value === '/') {
        return 'Invalid replacement string';
      }
    });

    // Only the token keys are checked. There is deliberately NO invalid-character check on the literal
    // text, unlike every other name-shaped template here: emitting a `:` or a ` - ` is the entire point of
    // A transform, and whatever it leaves invalid is answered downstream by
    // `shouldReplaceInvalidTitleCharacters`. `Templater` syntax cannot be validated statically at all — a
    // broken template surfaces when it runs, in the prompt that refuses the name.
    this.registerValidator('nameTransformTemplate', (value): MaybeReturn<string> => {
      const unknownKey = findUnknownTokenKey(value, (probe) => {
        resolveNameTransformTokens({ template: probe, tokens: SAMPLE_NAME_TRANSFORM_TOKENS });
      });
      if (unknownKey) {
        return `Unknown token {{${unknownKey}}}`;
      }
    });

    this.registerValidator('mergeTemplate', (value): MaybeReturn<string> => {
      if (!value.includes('{{content}}')) {
        return 'Merge template should contain {{content}} token';
      }
    });

    this.registerValidator('splitTemplate', (value): MaybeReturn<string> => {
      if (value && !value.includes('{{content}}')) {
        return 'Split template should contain {{content}} token';
      }
    });

    this.registerValidator('smartCutAndPasteTemplate', (value): MaybeReturn<string> => {
      if (value && !value.includes('{{content}}')) {
        return 'Smart cut & paste template should contain {{content}} token';
      }
    });

    this.registerValidator('smartCutAndPasteToTopTemplate', (value): MaybeReturn<string> => {
      if (value && !value.includes('{{content}}')) {
        return 'Smart cut & paste (to top of file) template should contain {{content}} token';
      }
    });

    this.registerValidator('smartCutAndPasteToBottomTemplate', (value): MaybeReturn<string> => {
      if (value && !value.includes('{{content}}')) {
        return 'Smart cut & paste (to bottom of file) template should contain {{content}} token';
      }
    });

    this.registerValidator('splitIntoFolderNoteNameTemplate', validateNoteNameTemplate);
    this.registerValidator('mergeFolderIntoFileNoteNameTemplate', validateNoteNameTemplate);

    this.registerValidator('newFolderNameTemplate', validateCreateFolderNameTemplate);
    this.registerValidator('newFolderContentTemplate', validateCreateFolderContentTemplate);

    // The folder note's own name follows the same rules as the plugin's two other note-name templates —
    // same vocabulary, same "must be one file-name segment" constraint (issue #216).
    this.registerValidator('folderNoteNameTemplate', validateNoteNameTemplate);

    // The auto-numbering templates — the split pair (issue #269) and the relocation pair (issue #273) —
    // each take their kind's reorder rules, with empty allowed as the opt-out; see
    // `validateOptionalNumberedNameTemplate`.
    this.registerValidator('numberedSplitFolderNameTemplate', validateNumberedSplitFolderNameTemplate);
    this.registerValidator('numberedSplitNoteNameTemplate', validateNumberedSplitNoteNameTemplate);
    this.registerValidator('numberedMovedFolderNameTemplate', validateNumberedMovedFolderNameTemplate);
    this.registerValidator('numberedMovedNoteNameTemplate', validateNumberedMovedNoteNameTemplate);

    this.registerValidator('reorderedFolderNameTemplate', validateReorderedFolderNameTemplate);
    this.registerValidator('reorderedFileNameTemplate', validateReorderedFileNameTemplate);
    this.registerValidator('folderNoteTitleTemplate', validateFolderNotePropertyTemplate);
    this.registerValidator('folderNoteAliasesTemplate', validateFolderNotePropertyTemplate);
    this.registerValidator('reorderedFileTitleTemplate', validateReorderedFileTitleTemplate);
    this.registerValidator('headingNumberTemplate', validateHeadingNumberTemplate);

    // An un-parseable `/regular expression/` entry no longer throws from the setter (`@mnaoumov/obsidian-lib`
    // 88.4.0, issue #155) — the whole list quietly falls back to its default pattern instead. Without a
    // validator that fallback is invisible, so a single broken entry would silently stop the other
    // entries from matching. The validator is the `@mnaoumov/obsidian-lib` export, not a local copy.
    //
    // Every list below is per-category since issue #271 retired the all-commands `includePaths` /
    // `excludePaths` / `commandIncludePaths` / `commandExcludePaths` quartet these used to narrow; the
    // converter above fans an upgrading vault's entries out across them.
    this.registerValidator('createCommandIncludePaths', pathsValidator);
    this.registerValidator('createCommandExcludePaths', pathsValidator);
    this.registerValidator('mergeCommandIncludePaths', pathsValidator);
    this.registerValidator('mergeCommandExcludePaths', pathsValidator);
    this.registerValidator('moveAndFlattenCommandIncludePaths', pathsValidator);
    this.registerValidator('moveAndFlattenCommandExcludePaths', pathsValidator);
    this.registerValidator('renameCommandIncludePaths', pathsValidator);
    this.registerValidator('renameCommandExcludePaths', pathsValidator);
    this.registerValidator('reorderCommandIncludePaths', pathsValidator);
    this.registerValidator('reorderCommandExcludePaths', pathsValidator);
    this.registerValidator('smartCutAndPasteCommandIncludePaths', pathsValidator);
    this.registerValidator('smartCutAndPasteCommandExcludePaths', pathsValidator);
    this.registerValidator('splitCommandIncludePaths', pathsValidator);
    this.registerValidator('splitCommandExcludePaths', pathsValidator);
    this.registerValidator('swapCommandIncludePaths', pathsValidator);
    this.registerValidator('swapCommandExcludePaths', pathsValidator);

    // The `Select` pair was missing from the block above since issue #249 — the list is spelled out
    // literally, because `registerValidator` needs a property-name literal, and nine categories written
    // by hand lost one. A broken regex in those two boxes therefore fell back silently, exactly the
    // failure the validator exists to prevent. `plugin-settings-component.test.ts` now asserts the
    // registered set against the two derived setting-name types, so a tenth category cannot repeat it.
    this.registerValidator('selectCommandIncludePaths', pathsValidator);
    this.registerValidator('selectCommandExcludePaths', pathsValidator);

    // Each category's own CONTENT pair (issue #270) is the same kind of list again — the reporter's
    // screenshot was of the then-`Include paths` / `Exclude paths` rows, so these decide what the
    // category's commands may TOUCH rather than where they are offered.
    this.registerValidator('createIncludePaths', pathsValidator);
    this.registerValidator('createExcludePaths', pathsValidator);
    this.registerValidator('mergeIncludePaths', pathsValidator);
    this.registerValidator('mergeExcludePaths', pathsValidator);
    this.registerValidator('moveAndFlattenIncludePaths', pathsValidator);
    this.registerValidator('moveAndFlattenExcludePaths', pathsValidator);
    this.registerValidator('reorderIncludePaths', pathsValidator);
    this.registerValidator('reorderExcludePaths', pathsValidator);
    this.registerValidator('smartCutAndPasteIncludePaths', pathsValidator);
    this.registerValidator('smartCutAndPasteExcludePaths', pathsValidator);
    this.registerValidator('splitIncludePaths', pathsValidator);
    this.registerValidator('splitExcludePaths', pathsValidator);
    this.registerValidator('swapIncludePaths', pathsValidator);
    this.registerValidator('swapExcludePaths', pathsValidator);

    // Issue #267's list is not a path list — its entries are folder NAMES — but the one syntax the
    // validator checks, a `/regular expression/` literal that parses, is exactly this list's too, and a
    // broken entry here fails the same silent way: `shouldKeepFolderNameSeparate` answers `false` for it
    // and the folder merges as if it had never been listed. The name deliberately does not end in
    // `includePaths` / `excludePaths`, which is the suffix `plugin-settings-component.test.ts` derives the
    // path-list roster from off the prototype.
    this.registerValidator('keepSeparateFolderNames', pathsValidator);
    // Issue #296's sibling IS a path list, with the same all-or-nothing fallback on a broken entry.
    this.registerValidator('keepSeparateFolderPaths', pathsValidator);
  }

  private async moveRetiredSubmenuSetting(): Promise<void> {
    const retiredShouldAddCommandsToSubmenu = this.retiredShouldAddCommandsToSubmenu;
    this.retiredShouldAddCommandsToSubmenu = undefined;
    if (retiredShouldAddCommandsToSubmenu !== false) {
      return;
    }

    const commandSwitchesRecord = parseCommandSwitchesRecord(this.getLibraryRecordValue(COMMAND_SWITCHES_RECORD_KEY));
    if (commandSwitchesRecord.shouldAddCommandsToSubmenu !== undefined) {
      return;
    }

    await this.setLibraryRecordValue(COMMAND_SWITCHES_RECORD_KEY, { ...commandSwitchesRecord, shouldAddCommandsToSubmenu: false });
  }
}

/**
 * Copies a retired all-commands EXCLUDE list into one category's own exclude list (issue #271).
 *
 * Concatenating is exactly faithful to what the retired list meant: `PathSettings.isPathIgnored` ORs its
 * two halves, so one list holding both sets of entries excludes precisely what the two lists excluded
 * between them. The retired entries go first, so the category's own remain readable as the ones the user
 * typed there.
 *
 * @param legacySettings - The settings record being migrated, edited in place.
 * @param propertyName - The category's exclude list, or `undefined` where the category has none.
 * @param retiredPaths - The retired list's entries.
 */
function fanOutRetiredExcludePaths(
  legacySettings: LegacyPathSettings,
  propertyName: CategoryPathsSettingName | undefined,
  retiredPaths: string[]
): void {
  if (propertyName === undefined || retiredPaths.length === 0) {
    return;
  }

  legacySettings[propertyName] = [...retiredPaths, ...(legacySettings[propertyName] ?? [])];
}

/**
 * Copies a retired all-commands INCLUDE list into one category's own include list (issue #271), but only
 * while that list is still empty.
 *
 * Include lists cannot be concatenated the way {@link fanOutRetiredExcludePaths} concatenates: the retired
 * pair ignored a path unless it matched BOTH lists, while one list holding both sets allows a path
 * matching EITHER — the union where the intersection was meant. An intersection of two path lists is not
 * expressible as a third list at all (each entry is a plain path or a `/regular expression/`), so where a
 * category already carries include entries of its own those win and the retired half is dropped. That is
 * only reachable in a vault where someone filled in both, which needs a category configured since 5.10.x,
 * when the per-category lists first shipped.
 *
 * @param legacySettings - The settings record being migrated, edited in place.
 * @param propertyName - The category's include list, or `undefined` where the category has none.
 * @param retiredPaths - The retired list's entries.
 */
function fanOutRetiredIncludePaths(
  legacySettings: LegacyPathSettings,
  propertyName: CategoryPathsSettingName | undefined,
  retiredPaths: string[]
): void {
  if (propertyName === undefined || retiredPaths.length === 0 || (legacySettings[propertyName]?.length ?? 0) > 0) {
    return;
  }

  legacySettings[propertyName] = [...retiredPaths];
}

/**
 * Reports the first token key the template uses out of a forbidden set, spelled the way it was typed.
 *
 * @param template - The template to check.
 * @param forbiddenTokenKeys - The lower-cased keys to look for.
 * @returns The offending key, or `null` when the template uses none of them.
 */
function findTokenKey(template: string, forbiddenTokenKeys: ReadonlySet<string>): null | string {
  return getTemplateTokenKeys(template).find((key) => forbiddenTokenKeys.has(key.toLowerCase())) ?? null;
}

/**
 * Reports the first token key the create-folder resolver does not know.
 *
 * @param template - The template to check.
 * @returns The unknown key, or `null` when every token resolves.
 */
function findUnknownCreateFolderTokenKey(template: string): null | string {
  return findUnknownTokenKey(template, (probe) => {
    resolveCreateFolderTemplateTokens({ template: probe, tokens: SAMPLE_CREATE_FOLDER_TOKENS });
  });
}

/**
 * Reports the first token key the reordered-file resolver does not know.
 *
 * @param template - The template to check.
 * @returns The unknown key, or `null` when every token resolves.
 */
function findUnknownReorderedFileTokenKey(template: string): null | string {
  return findUnknownTokenKey(template, (probe) => {
    resolveReorderedFileTemplateTokens({ template: probe, tokens: SAMPLE_REORDERED_FILE_TOKENS });
  });
}

/**
 * Reports the first token key a resolver does not know.
 *
 * Each key is probed on its own rather than the whole template being resolved once, so the message can name
 * the offending token. Probing THROUGH the resolver — instead of comparing against a hard-coded key list —
 * is what keeps this from drifting the day a token is added, and taking the resolver as a parameter is what
 * lets each template vocabulary reuse it (issue #196 added the second one).
 *
 * @param template - The template to check.
 * @param resolveToken - Resolves a single `{{key}}` probe, throwing when the key is unknown.
 * @returns The unknown key, or `null` when every token resolves.
 */
function findUnknownTokenKey(template: string, resolveToken: (probe: string) => void): null | string {
  for (const key of getTemplateTokenKeys(template)) {
    try {
      resolveToken(`{{${key}}}`);
    } catch {
      return key;
    }
  }

  return null;
}

/**
 * Folds Rename's retired CONTENT pair into Rename's COMMAND pair (issue #288).
 *
 * All that pair ever did was refuse to rename the folder or heading it covered — a rename has no picker and
 * sweeps up nothing — which is exactly what Rename's command pair does, so its values move there rather than
 * being dropped. The retired all-commands content lists (issue #271) used to reach Rename through that pair
 * too, so they come along on the same terms.
 *
 * @param legacySettings - The settings record being migrated, edited in place.
 * @param retiredIncludePaths - The retired all-commands content include list.
 * @param retiredExcludePaths - The retired all-commands content exclude list.
 */
function foldRetiredRenameContentPaths(
  legacySettings: LegacyPathSettings,
  retiredIncludePaths: string[],
  retiredExcludePaths: string[]
): void {
  const renameIncludePaths = legacySettings.renameIncludePaths ?? [];
  fanOutRetiredIncludePaths(
    legacySettings,
    'renameCommandIncludePaths',
    renameIncludePaths.length > 0 ? renameIncludePaths : retiredIncludePaths
  );

  // A vault that had blocking on already fanned the same retired entries into this list through the
  // command half, so an entry it holds is not added a second time.
  const renameCommandExcludePaths = legacySettings.renameCommandExcludePaths ?? [];
  fanOutRetiredExcludePaths(
    legacySettings,
    'renameCommandExcludePaths',
    [...retiredExcludePaths, ...(legacySettings.renameExcludePaths ?? [])].filter((path) => !renameCommandExcludePaths.includes(path))
  );
}

/**
 * Whether the template's own LITERAL text (tokens removed) can be part of a single file-name segment. What a
 * token expands to is sanitized when the note is created, so only the literal is the user's problem here.
 *
 * @param template - The template to check.
 * @returns `true` when the literal text is usable.
 */
function hasValidFileNameLiteral(template: string): boolean {
  const literal = template.replaceAll(TEMPLATE_TOKEN_REG_EXP, '');
  return !literal.includes('/') && !new RegExp(INVALID_CHARACTERS_REG_EXP.source).test(literal);
}

/**
 * Validates the `newFolderContentTemplate` setting (issue #191) the same way the command reads it: parse
 * the `{{file}}` markers first, then check each declared note's name and content templates. Parsing first is
 * what keeps `{{file}}` from being reported as an unknown token — it is a marker, not a value.
 *
 * @param value - The template as typed.
 * @returns The error message, or nothing when the template is valid.
 */
function validateCreateFolderContentTemplate(value: string): MaybeReturn<string> {
  for (const section of parseFolderContentTemplate(value)) {
    const unknownNameKey = findUnknownCreateFolderTokenKey(section.nameTemplate);
    if (unknownNameKey) {
      return `Unknown token {{${unknownNameKey}}} in a note name`;
    }

    if (!hasValidFileNameLiteral(section.nameTemplate)) {
      return `Invalid note name: ${section.nameTemplate}`;
    }

    const unknownContentKey = findUnknownCreateFolderTokenKey(section.contentTemplate);
    if (unknownContentKey) {
      return `Unknown token {{${unknownContentKey}}}`;
    }
  }
}

/**
 * Validates the `newFolderNameTemplate` setting (issue #191).
 *
 * Beyond the usual file-name rules it rejects `{{folderName}}` / `{{folderPath}}`, which resolve perfectly
 * well and would still be wrong: this template IS the folder name, so those tokens have nothing to resolve
 * against yet and would silently render as nothing.
 *
 * @param value - The template as typed.
 * @returns The error message, or nothing when the template is valid.
 */
function validateCreateFolderNameTemplate(value: string): MaybeReturn<string> {
  if (!value.trim()) {
    return 'Folder name template should not be empty';
  }

  const folderOnlyKey = getTemplateTokenKeys(value).find((key) => FOLDER_ONLY_TOKEN_KEYS.has(key.toLowerCase()));
  if (folderOnlyKey) {
    return `{{${folderOnlyKey}}} cannot be used here, because this template IS the folder name`;
  }

  const unknownKey = findUnknownCreateFolderTokenKey(value);
  if (unknownKey) {
    return `Unknown token {{${unknownKey}}}`;
  }

  if (!hasValidFileNameLiteral(value)) {
    return 'Invalid folder name';
  }
}

/**
 * Validates a template that writes a PROPERTY of a folder note — `folderNoteTitleTemplate` (issue #216) and
 * `folderNoteAliasesTemplate` (issue #217). Both describe the same folder from the same vocabulary, so they
 * are judged by the same rules.
 *
 * Unlike the name templates these may be EMPTY — that is how each property is left alone, which is why
 * there is no separate toggle beside either.
 *
 * @param value - The template as typed.
 * @returns The error message, or nothing when the template is valid.
 */
function validateFolderNotePropertyTemplate(value: string): MaybeReturn<string> {
  if (!value) {
    return;
  }

  const typedOnlyKey = findTokenKey(value, REORDER_TYPED_NAME_TOKEN_KEYS);
  if (typedOnlyKey) {
    return `{{${typedOnlyKey}}} cannot be used here, because the property describes the folder rather than what was typed`;
  }

  const unknownKey = findUnknownCreateFolderTokenKey(value);
  if (unknownKey) {
    return `Unknown token {{${unknownKey}}}`;
  }
}

/**
 * Validates the `headingNumberTemplate` setting (issue #295).
 *
 * The two required tokens are what make renumbering possible, exactly as for a reordered folder name:
 * without a number token there is nothing to renumber, and without `{{headingText}}` the heading would lose
 * its own text. A heading is one line, so a line break is refused too.
 *
 * @param value - The template as typed.
 * @returns The error message, or nothing when the template is valid.
 */
function validateHeadingNumberTemplate(value: string): MaybeReturn<string> {
  if (!value.trim()) {
    return 'Heading number template should not be empty';
  }

  if (/[\r\n]/.test(value)) {
    return 'Heading number template should be a single line';
  }

  const unknownKey = findUnknownTokenKey(value, (probe) => {
    resolveHeadingNumberTemplateTokens({ template: probe, tokens: SAMPLE_HEADING_NUMBER_TOKENS });
  });
  if (unknownKey) {
    return `Unknown token {{${unknownKey}}}`;
  }

  const tokenKeys = new Set(getTemplateTokenKeys(value).map((key) => key.toLowerCase()));
  if (HEADING_INDEX_TOKEN_KEYS.every((key) => !tokenKeys.has(key.toLowerCase()))) {
    return 'Heading number template should contain {{index}} or {{outlineIndex}}, which is the number it writes';
  }

  if (!tokenKeys.has(HEADING_TEXT_TOKEN_KEY.toLowerCase())) {
    return `Heading number template should contain {{${HEADING_TEXT_TOKEN_KEY}}}, or numbering would drop the heading's text`;
  }
}

/**
 * Validates a template that names a NOTE (rather than formatting its content): it must not carry
 * `{{content}}`, and its literal text must be usable as a single file-name segment. Shared by
 * `splitIntoFolderNoteNameTemplate` (issue #153) and `mergeFolderIntoFileNoteNameTemplate` (issue #160),
 * which have exactly the same constraints.
 *
 * @param value - The template as typed.
 * @returns The error message, or nothing when the template is valid.
 */
function validateNoteNameTemplate(value: string): MaybeReturn<string> {
  if (!value) {
    return;
  }

  if (value.includes('{{content}}')) {
    return 'Note name should not contain {{content}} token';
  }

  // Only the literal text is checked: what a token expands to is sanitized when the note is created.
  if (!hasValidFileNameLiteral(value)) {
    return 'Invalid note name';
  }
}

/**
 * Validates the `numberedMovedFolderNameTemplate` setting (issue #273).
 *
 * @param value - The template as typed.
 * @returns The error message, or nothing when the template is valid.
 */
function validateNumberedMovedFolderNameTemplate(value: string): MaybeReturn<string> {
  return validateOptionalNumberedNameTemplate({
    baseTokenKey: BASE_TOKEN_KEYS[ReorderItemKind.Folder],
    findUnknownTokenKey: findUnknownCreateFolderTokenKey,
    forbiddenTokenKeys: REORDER_FOLDER_FORBIDDEN_TOKEN_KEYS,
    subject: 'Auto-numbered moved folder name',
    value
  });
}

/**
 * Validates the `numberedMovedNoteNameTemplate` setting (issue #273).
 *
 * @param value - The template as typed.
 * @returns The error message, or nothing when the template is valid.
 */
function validateNumberedMovedNoteNameTemplate(value: string): MaybeReturn<string> {
  return validateOptionalNumberedNameTemplate({
    baseTokenKey: BASE_TOKEN_KEYS[ReorderItemKind.File],
    findUnknownTokenKey: findUnknownReorderedFileTokenKey,
    forbiddenTokenKeys: REORDER_FILE_RESULT_TOKEN_KEYS,
    subject: 'Auto-numbered moved note name',
    value
  });
}

/**
 * Validates the `numberedSplitFolderNameTemplate` setting (issue #269).
 *
 * @param value - The template as typed.
 * @returns The error message, or nothing when the template is valid.
 */
function validateNumberedSplitFolderNameTemplate(value: string): MaybeReturn<string> {
  return validateOptionalNumberedNameTemplate({
    baseTokenKey: BASE_TOKEN_KEYS[ReorderItemKind.Folder],
    findUnknownTokenKey: findUnknownCreateFolderTokenKey,
    forbiddenTokenKeys: REORDER_FOLDER_FORBIDDEN_TOKEN_KEYS,
    subject: 'Auto-numbered split folder name',
    value
  });
}

/**
 * Validates the `numberedSplitNoteNameTemplate` setting (issue #269).
 *
 * @param value - The template as typed.
 * @returns The error message, or nothing when the template is valid.
 */
function validateNumberedSplitNoteNameTemplate(value: string): MaybeReturn<string> {
  return validateOptionalNumberedNameTemplate({
    baseTokenKey: BASE_TOKEN_KEYS[ReorderItemKind.File],
    findUnknownTokenKey: findUnknownReorderedFileTokenKey,
    forbiddenTokenKeys: REORDER_FILE_RESULT_TOKEN_KEYS,
    subject: 'Auto-numbered split note name',
    value
  });
}

/**
 * The rules every auto-numbering template shares — the split pair of issue #269 and the relocation pair of
 * issue #273: the reorder rules, minus the one that cannot apply here.
 *
 * A reorder template may not be EMPTY — a reorder always renames, so an empty template would leave it with
 * no name to write. Auto-numbering is the opposite: empty is the documented opt-out, and it is the default,
 * which is what keeps every existing vault producing the names it produces today. Everything else is
 * identical, because all of these features number the same items by the same `1 + max` rule and read each
 * other's names back through the parser `numbered-name.ts` derives from these very templates.
 *
 * @param params - The template, its kind's tokens, and the wording for the message.
 * @returns The error message, or nothing when the template is valid.
 */
function validateOptionalNumberedNameTemplate(params: ValidateReorderNameTemplateParams): MaybeReturn<string> {
  if (!params.value) {
    return;
  }

  return validateReorderNameTemplate(params);
}

/**
 * Validates the `reorderedFileNameTemplate` setting (issue #216).
 *
 * @param value - The template as typed.
 * @returns The error message, or nothing when the template is valid.
 */
function validateReorderedFileNameTemplate(value: string): MaybeReturn<string> {
  return validateReorderNameTemplate({
    baseTokenKey: BASE_TOKEN_KEYS[ReorderItemKind.File],
    findUnknownTokenKey: findUnknownReorderedFileTokenKey,
    forbiddenTokenKeys: REORDER_FILE_RESULT_TOKEN_KEYS,
    subject: 'File name',
    value
  });
}

/**
 * Validates the `reorderedFileTitleTemplate` setting (issue #216). Empty is the opt-out, as above.
 *
 * @param value - The template as typed.
 * @returns The error message, or nothing when the template is valid.
 */
function validateReorderedFileTitleTemplate(value: string): MaybeReturn<string> {
  if (!value) {
    return;
  }

  const unknownKey = findUnknownReorderedFileTokenKey(value);
  if (unknownKey) {
    return `Unknown token {{${unknownKey}}}`;
  }
}

/**
 * Validates the `reorderedFolderNameTemplate` setting (issue #216).
 *
 * @param value - The template as typed.
 * @returns The error message, or nothing when the template is valid.
 */
function validateReorderedFolderNameTemplate(value: string): MaybeReturn<string> {
  return validateReorderNameTemplate({
    baseTokenKey: BASE_TOKEN_KEYS[ReorderItemKind.Folder],
    findUnknownTokenKey: findUnknownCreateFolderTokenKey,
    forbiddenTokenKeys: REORDER_FOLDER_FORBIDDEN_TOKEN_KEYS,
    subject: 'Folder name',
    value
  });
}

/**
 * The rules every reorder NAME template shares, whichever kind it names.
 *
 * The two required tokens are what make a renumbering possible at all: without `{{index}}` there is no
 * number to rewrite, and without the base token the new name would not carry the item's own name — the
 * rename would erase it. Requiring them here is also what lets `numbered-name.ts` build its parser from the
 * same template and always succeed.
 *
 * @param params - The template, its kind's tokens, and the wording for the message.
 * @returns The error message, or nothing when the template is valid.
 */
function validateReorderNameTemplate(params: ValidateReorderNameTemplateParams): MaybeReturn<string> {
  const {
    baseTokenKey,
    findUnknownTokenKey: findUnknownKey,
    forbiddenTokenKeys,
    subject,
    value
  } = params;

  if (!value.trim()) {
    return `${subject} template should not be empty`;
  }

  const resultKey = findTokenKey(value, forbiddenTokenKeys);
  if (resultKey) {
    return `{{${resultKey}}} cannot be used here, because this template IS the name`;
  }

  const unknownKey = findUnknownKey(value);
  if (unknownKey) {
    return `Unknown token {{${unknownKey}}}`;
  }

  const tokenKeys = new Set(getTemplateTokenKeys(value).map((key) => key.toLowerCase()));
  if (!tokenKeys.has('index')) {
    return `${subject} template should contain {{index}}, which is the number it writes`;
  }

  if (!tokenKeys.has(baseTokenKey.toLowerCase())) {
    return `${subject} template should contain {{${baseTokenKey}}}, or renumbering would drop the name`;
  }

  if (!hasValidFileNameLiteral(value)) {
    return `Invalid ${subject.toLowerCase()}`;
  }
}
