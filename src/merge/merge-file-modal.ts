import type { ResourceLockComponent } from '@mnaoumov/obsidian-lib/resource-lock';
import type { PromiseResolve } from '@mnaoumov/typescript-lib/async';

import { appendCodeBlock } from '@mnaoumov/obsidian-lib/html-element';
import { renderInternalLink } from '@mnaoumov/obsidian-lib/markdown';
import { ModalCommandBuilder } from '@mnaoumov/obsidian-lib/modals/modal-command-builder';
import { trashSafe } from '@mnaoumov/obsidian-lib/vault';
import {
  App,
  Keymap,
  TAbstractFile,
  TFile
} from 'obsidian';

import type { PluginSettingsComponent } from '../settings/plugin-settings-component.ts';
import type { ConfirmDialogModalResult } from '../ui/confirm-dialog-modal.ts';
import type {
  Item,
  SuggestModalBaseConstructorParams
} from '../ui/suggest-modal-base.ts';

import { getInsertModeFromEvent } from '../composers/composer-base.ts';
import { InsertMode } from '../composers/insert-mode.ts';
import {
  BLOCK_METADATA_DOCS_URL,
  checkIsBlockMetadataAvailable
} from '../integrations/advanced-metadata-cache.ts';
import { toEnumValue } from '../settings/enum-value.ts';
import {
  CommandCategory,
  FrontmatterMergeStrategy
} from '../settings/plugin-settings.ts';
import { ConfirmDialogModal } from '../ui/confirm-dialog-modal.ts';
import {
  openConfirmDialogModal,
  openModal
} from '../ui/open-minimizable-modal.ts';
import { SuggestModalBase } from '../ui/suggest-modal-base.ts';
import { MergeItemSelector } from './merge-item-selector.ts';
import { findResidualSourceLink } from './residual-source-link.ts';

interface BuildMergeConfirmContentParams {
  readonly app: App;
  readonly fragment: DocumentFragment;

  /**
   * The zero-based line of the link the source goes in place of, or `null` for an ordinary bottom/top merge.
   */
  readonly residualLinkLine: null | number;

  /**
   * Whether the source's properties are converted to a block metadata code block.
   */
  readonly shouldConvertSourceFrontmatterToBlockMetadata: boolean;
  readonly source: TAbstractFile;
  readonly target: TAbstractFile;
}

interface ConfirmMergeParams {
  readonly abortController: AbortController;
  readonly app: App;
  readonly resourceLockComponent: ResourceLockComponent;
  readonly shouldConvertSourceFrontmatterToBlockMetadata: boolean;
  readonly shouldMergeAtSourceLink: boolean;
  readonly sourceFile: TFile;
  readonly targetFile: TFile;
}

interface MergeFileModalConstructorParams extends SuggestModalBaseConstructorParams {
  readonly promiseResolve: PromiseResolve<MergeFileModalResult | null>;
}

interface MergeFileModalResult {
  readonly frontmatterMergeStrategy: FrontmatterMergeStrategy;
  readonly inputValue: string;
  readonly insertMode: InsertMode;
  readonly isModifier: boolean;
  readonly item: Item | null;
  readonly shouldAddSourceNameToAliases: boolean;
  readonly shouldAllowOnlyCurrentFolder: boolean;
  readonly shouldAllowSplitIntoUnresolvedPath: boolean;
  readonly shouldConvertSourceFrontmatterToBlockMetadata: boolean;
  readonly shouldFixFootnotes: boolean;
  readonly shouldMergeAtSourceLink: boolean;
  readonly shouldMergeHeadings: boolean;
}

interface PrepareForMergeFileParams {
  readonly app: App;
  readonly pluginSettingsComponent: PluginSettingsComponent;
  readonly resourceLockComponent: ResourceLockComponent;
  readonly sourceFile: TFile;
}

interface PrepareForMergeFileResult {
  readonly frontmatterMergeStrategy: FrontmatterMergeStrategy;
  readonly insertMode: InsertMode;
  readonly isNewTargetFile: boolean;
  readonly shouldAddSourceNameToAliases: boolean;
  readonly shouldAllowOnlyCurrentFolder: boolean;
  readonly shouldAllowSplitIntoUnresolvedPath: boolean;
  readonly shouldConvertSourceFrontmatterToBlockMetadata: boolean;
  readonly shouldFixFootnotes: boolean;
  readonly shouldMergeAtSourceLink: boolean;
  readonly shouldMergeHeadings: boolean;
  readonly targetFile: TFile;
}

/* v8 ignore start -- MergeFileModal is an internal UI class tested through exported functions. */
class MergeFileModal extends SuggestModalBase {
  protected override get commandCategory(): CommandCategory {
    return CommandCategory.Merge;
  }

  private frontmatterMergeStrategy: FrontmatterMergeStrategy;

  private isSelected = false;
  private readonly promiseResolve: PromiseResolve<MergeFileModalResult | null>;
  private shouldAddSourceNameToAliases: boolean;
  private shouldAllowSplitIntoUnresolvedPath: boolean;
  private shouldConvertSourceFrontmatterToBlockMetadata: boolean;
  private shouldFixFootnotes: boolean;
  private shouldMergeAtSourceLink: boolean;
  private shouldMergeHeadings: boolean;

  public constructor(params: MergeFileModalConstructorParams) {
    super(params);

    this.promiseResolve = params.promiseResolve;

    this.shouldFixFootnotes = this.pluginSettingsComponent.settings.shouldFixFootnotesByDefault;
    this.shouldMergeHeadings = this.pluginSettingsComponent.settings.shouldMergeHeadingsByDefault;
    this.shouldMergeAtSourceLink = this.pluginSettingsComponent.settings.shouldMergeAtSourceLinkByDefault;
    this.shouldAddSourceNameToAliases = this.pluginSettingsComponent.settings.shouldAddMergedNoteNameToAliases;
    this.shouldAllowSplitIntoUnresolvedPath = this.pluginSettingsComponent.settings.shouldAllowSplitIntoUnresolvedPathByDefault;
    // Offered only while `Advanced Metadata Cache` reads block metadata (discussion #318): without it the block
    // would be a plain code block, and the properties would be lost to every property-based view.
    const isBlockMetadataAvailable = checkIsBlockMetadataAvailable(this.app);
    this.shouldConvertSourceFrontmatterToBlockMetadata = isBlockMetadataAvailable
      && this.pluginSettingsComponent.settings.shouldConvertSourceFrontmatterToBlockMetadataByDefault;
    this.frontmatterMergeStrategy = this.pluginSettingsComponent.settings.defaultFrontmatterMergeStrategy;

    // An excluded note can only be merged into while the setting that offers excluded destinations is on
    // (issue #253, split out of the swallow-side setting this used to read — issue #240).
    this.shouldAllowIgnoredPaths = this.pluginSettingsComponent.settings.shouldOfferExcludedPathsAsMergeDestinations;

    this.emptyStateText = 'No files found.';
    this.shouldShowNonImageAttachments = false;
    this.shouldShowImages = false;
    this.shouldShowNonAttachments = false;
    this.setPlaceholder('Select file to merge into...');

    const builder = new ModalCommandBuilder();

    builder.addKeyboardCommand({
      key: 'UpDown',
      purpose: 'to navigate'
    });

    builder.addKeyboardCommand({
      key: 'Enter',
      purpose: 'to move to bottom'
    });

    builder.addKeyboardCommand({
      key: 'Enter',
      modifiers: ['Mod'],
      onKey: ($event) => {
        this.selectActiveSuggestion($event);
        return false;
      },
      purpose: 'to create new'
    });

    builder.addKeyboardCommand({
      key: 'Enter',
      modifiers: ['Shift'],
      onKey: ($event) => {
        this.selectActiveSuggestion($event);
        return false;
      },
      purpose: 'to merge at top'
    });

    builder.addKeyboardCommand({
      key: 'Escape',
      onKey: () => {
        this.close();
        return false;
      },
      purpose: 'to dismiss'
    });

    builder.addCheckbox({
      key: '1',
      modifiers: ['Alt'],
      onChange: (isChecked: boolean) => {
        this.shouldFixFootnotes = isChecked;
      },
      onInit: (checkboxEl) => {
        checkboxEl.checked = this.shouldFixFootnotes;
      },
      purpose: 'Fix footnotes'
    });

    builder.addCheckbox({
      key: '2',
      modifiers: ['Alt'],
      onChange: (isChecked: boolean) => {
        this.shouldAllowOnlyCurrentFolder = isChecked;
        this.updateSuggestions();
      },
      onInit: (checkboxEl) => {
        checkboxEl.checked = this.shouldAllowOnlyCurrentFolder;
      },
      purpose: 'Allow only current folder'
    });

    builder.addCheckbox({
      key: '3',
      modifiers: ['Alt'],
      onChange: (isChecked: boolean) => {
        this.shouldMergeHeadings = isChecked;
        this.updateSuggestions();
      },
      onInit: (checkboxEl) => {
        checkboxEl.checked = this.shouldMergeHeadings;
      },
      purpose: 'Merge headings'
    });

    builder.addCheckbox({
      key: '4',
      modifiers: ['Alt'],
      onChange: (isChecked: boolean) => {
        this.shouldAllowSplitIntoUnresolvedPath = isChecked;
        this.shouldShowUnresolved = isChecked;
        this.updateSuggestions();
      },
      onInit: (checkboxEl) => {
        checkboxEl.checked = this.shouldAllowSplitIntoUnresolvedPath;
      },
      purpose: 'Allow split into unresolved path'
    });

    builder.addDropDown({
      key: '5',
      modifiers: ['Alt'],
      onChange: (value: string) => {
        this.frontmatterMergeStrategy = toEnumValue(FrontmatterMergeStrategy, value);
      },
      onInit: (dropdownComponent) => {
        dropdownComponent.addOptions({
          /* eslint-disable perfectionist/sort-objects -- Need to keep order. */
          [FrontmatterMergeStrategy.MergeAndPreferNewValues]: 'Merge and prefer new values',
          [FrontmatterMergeStrategy.MergeAndPreferOriginalValues]: 'Merge and prefer original values',
          [FrontmatterMergeStrategy.KeepOriginalFrontmatter]: 'Keep original frontmatter',
          [FrontmatterMergeStrategy.ReplaceWithNewFrontmatter]: 'Replace with new frontmatter',
          [FrontmatterMergeStrategy.PreserveBothOriginalAndNewFrontmatter]: 'Preserve both original and new frontmatter'
          /* eslint-enable perfectionist/sort-objects -- Need to keep order. */
        });
        dropdownComponent.setValue(this.frontmatterMergeStrategy);
      },
      purpose: 'Frontmatter merge strategy'
    });

    builder.addCheckbox({
      key: '6',
      modifiers: ['Alt'],
      onChange: (isChecked: boolean) => {
        this.shouldMergeAtSourceLink = isChecked;
      },
      onInit: (checkboxEl) => {
        checkboxEl.checked = this.shouldMergeAtSourceLink;
      },
      purpose: 'Merge at the link to the source'
    });

    builder.addCheckbox({
      key: '7',
      modifiers: ['Alt'],
      onChange: (isChecked: boolean) => {
        this.shouldAddSourceNameToAliases = isChecked;
      },
      onInit: (checkboxEl) => {
        checkboxEl.checked = this.shouldAddSourceNameToAliases;
      },
      purpose: 'Add the merged note name to aliases'
    });

    builder.addCheckbox({
      checkIsAvailable: () => isBlockMetadataAvailable,
      key: '8',
      modifiers: ['Alt'],
      onChange: (isChecked: boolean) => {
        this.shouldConvertSourceFrontmatterToBlockMetadata = isChecked;
      },
      onInit: (checkboxEl) => {
        checkboxEl.checked = this.shouldConvertSourceFrontmatterToBlockMetadata;
      },
      purpose: isBlockMetadataAvailable
        ? 'Convert source properties to block metadata'
        : 'Convert source properties to block metadata (needs Advanced Metadata Cache with its Block metadata module on)'
    });

    builder.build(this, { shouldShowInstructions: this.pluginSettingsComponent.settings.shouldShowModalInstructions });
  }

  public override onClose(): void {
    super.onClose();
    if (!this.isSelected) {
      this.promiseResolve(null);
    }
  }

  public override selectSuggestion(value: Item | null, $event: KeyboardEvent | MouseEvent): void {
    this.isSelected = true;
    super.selectSuggestion(value, $event);
  }

  // eslint-disable-next-line @typescript-eslint/require-await -- Abstract base class requires Promise<void> return type.
  protected override async onChooseSuggestionAsync(item: Item | null, $event: KeyboardEvent | MouseEvent): Promise<void> {
    this.promiseResolve({
      frontmatterMergeStrategy: this.frontmatterMergeStrategy,
      inputValue: this.inputEl.value,
      insertMode: getInsertModeFromEvent($event),
      isModifier: Keymap.isModifier($event, 'Mod'),
      item,
      shouldAddSourceNameToAliases: this.shouldAddSourceNameToAliases,
      shouldAllowOnlyCurrentFolder: this.shouldAllowOnlyCurrentFolder,
      shouldAllowSplitIntoUnresolvedPath: this.shouldAllowSplitIntoUnresolvedPath,
      shouldConvertSourceFrontmatterToBlockMetadata: this.shouldConvertSourceFrontmatterToBlockMetadata,
      shouldFixFootnotes: this.shouldFixFootnotes,
      shouldMergeAtSourceLink: this.shouldMergeAtSourceLink,
      shouldMergeHeadings: this.shouldMergeHeadings
    });
  }
}

/* v8 ignore stop */

export async function prepareForMergeFile(params: PrepareForMergeFileParams): Promise<null | PrepareForMergeFileResult> {
  // Lock the source note for the whole setup flow so it cannot be edited while the
  // (minimizable) merge/confirmation modal is open — an external edit would corrupt the pending merge.
  // The lock is cancelable: an unlock request aborts this controller, which closes the open modal
  // (so the setup flow cancels) and the `using` locks release on return.
  const abortController = new AbortController();
  using _sourceLock = params.resourceLockComponent.lockForPath({ abortController, operationName: 'Merge notes', pathOrFile: params.sourceFile });

  // The confirmation dialog can send the flow back to the target picker ("Change target"); loop until
  // the user confirms the merge or cancels. `pickerSeed` seeds the picker input with the previously-chosen
  // target's query when the picker is reopened.
  let pickerSeed = '';

  for (;;) {
    // Capture the picker seed in a per-iteration const so the modal-opening closure does not close over
    // the mutable `pickerSeed` (reassigned below on "Change target").
    const currentSeed = pickerSeed;

    const result = await new Promise<MergeFileModalResult | null>((promiseResolve) => {
      const modal = new MergeFileModal({
        ...params,
        initialInputValue: currentSeed,
        promiseResolve
      });
      // The initial picker is opened plainly (no minimize button): a target has not been chosen yet, so
      // minimizing serves no purpose and risks the user forgetting which note the merge was triggered on
      // (issue #125). The abort still closes it so an unlock request cancels the flow.
      openModal(modal, abortController);
    });

    if (!result) {
      return null;
    }

    const selectItemResult = await new MergeItemSelector({
      app: params.app,
      inputValue: result.inputValue,
      isModifier: result.isModifier,
      item: result.item,
      pluginSettingsComponent: params.pluginSettingsComponent,
      sourceFile: params.sourceFile
    }).selectItem();

    const prepareForMergeFileResult: PrepareForMergeFileResult = {
      frontmatterMergeStrategy: result.frontmatterMergeStrategy,
      insertMode: result.insertMode,
      isNewTargetFile: selectItemResult.isNewTargetFile,
      shouldAddSourceNameToAliases: result.shouldAddSourceNameToAliases,
      shouldAllowOnlyCurrentFolder: result.shouldAllowOnlyCurrentFolder,
      shouldAllowSplitIntoUnresolvedPath: result.shouldAllowSplitIntoUnresolvedPath,
      shouldConvertSourceFrontmatterToBlockMetadata: result.shouldConvertSourceFrontmatterToBlockMetadata,
      shouldFixFootnotes: result.shouldFixFootnotes,
      shouldMergeAtSourceLink: result.shouldMergeAtSourceLink,
      shouldMergeHeadings: result.shouldMergeHeadings,
      targetFile: selectItemResult.targetFile
    };

    if (!params.pluginSettingsComponent.settings.shouldAskBeforeMerging) {
      return prepareForMergeFileResult;
    }

    const confirmDialogResult = await confirmMerge({
      abortController,
      app: params.app,
      resourceLockComponent: params.resourceLockComponent,
      shouldConvertSourceFrontmatterToBlockMetadata: prepareForMergeFileResult.shouldConvertSourceFrontmatterToBlockMetadata,
      shouldMergeAtSourceLink: prepareForMergeFileResult.shouldMergeAtSourceLink,
      sourceFile: params.sourceFile,
      targetFile: prepareForMergeFileResult.targetFile
    });

    /* v8 ignore start -- requires ConfirmDialogModal to resolve, which is untestable in unit tests. */
    if (confirmDialogResult.shouldReselectTarget) {
      // Go back to the target picker: discard the abandoned target (trash it when it was freshly created
      // for this choice) and preselect the previous choice on reopen. `confirmMerge` already released the
      // target lock, so reopening the picker re-locks only the next target.
      if (prepareForMergeFileResult.isNewTargetFile) {
        await trashSafe(params.app, prepareForMergeFileResult.targetFile);
      }
      pickerSeed = result.inputValue;
      continue;
    }
    if (!confirmDialogResult.isConfirmed) {
      if (prepareForMergeFileResult.isNewTargetFile) {
        await trashSafe(params.app, prepareForMergeFileResult.targetFile);
      }
      return null;
    }
    await params.pluginSettingsComponent.editAndSave((settings) => {
      settings.shouldAskBeforeMerging = confirmDialogResult.shouldAskAgain;
    });

    return {
      ...prepareForMergeFileResult,
      insertMode: confirmDialogResult.insertMode
    };
    /* v8 ignore stop */
  }
}

/* v8 ignore start -- builds the confirmation dialog DOM; exercised via desktop integration tests, not unit tests. */
async function buildMergeConfirmContent(params: BuildMergeConfirmContentParams): Promise<void> {
  const {
    app,
    fragment,
    residualLinkLine,
    shouldConvertSourceFrontmatterToBlockMetadata,
    source,
    target
  } = params;
  fragment.appendText('Are you sure you want to merge ');
  appendCodeBlock(fragment, 'Source');
  fragment.appendText(' into ');
  appendCodeBlock(fragment, 'Target');
  fragment.appendText('? ');
  appendCodeBlock(fragment, 'Source');
  fragment.appendText(' will be deleted.');
  fragment.createEl('br');
  fragment.createEl('br');
  appendCodeBlock(fragment, 'Source');
  fragment.appendText(': ');
  fragment.append(await renderInternalLink({ app, pathOrAbstractFile: source }));
  fragment.createEl('br');
  fragment.createEl('br');
  appendCodeBlock(fragment, 'Target');
  fragment.appendText(': ');
  fragment.append(await renderInternalLink({ app, pathOrAbstractFile: target }));
  if (residualLinkLine !== null) {
    fragment.createEl('br');
    fragment.createEl('br');
    appendCodeBlock(fragment, 'Source');
    fragment.appendText(` will go in place of its link on line ${String(residualLinkLine + 1)} of `);
    appendCodeBlock(fragment, 'Target');
    fragment.appendText('.');
  }

  if (!shouldConvertSourceFrontmatterToBlockMetadata) {
    return;
  }

  fragment.createEl('br');
  fragment.createEl('br');
  appendCodeBlock(fragment, 'Source');
  fragment.appendText('\'s properties will be written as a ');
  fragment.createEl('a', { href: BLOCK_METADATA_DOCS_URL, text: 'block metadata' });
  fragment.appendText(' code block under the heading its content belongs to, not merged into ');
  appendCodeBlock(fragment, 'Target');
  fragment.appendText('\'s properties.');
}

async function confirmMerge(params: ConfirmMergeParams): Promise<ConfirmDialogModalResult> {
  // The target note is now known; lock it too while the (minimizable) confirmation dialog is open.
  // Released when this function returns, before the merge runs (and before the picker is reopened when the
  // user chooses "Change target").
  using _targetLock = params.resourceLockComponent.lockForPath({ abortController: params.abortController, operationName: 'Merge notes', pathOrFile: params.targetFile });

  const {
    app,
    sourceFile,
    targetFile
  } = params;
  const residualLink = params.shouldMergeAtSourceLink
    ? await findResidualSourceLink({ app, sourceFile, targetContent: await app.vault.read(targetFile), targetFile })
    : null;
  return await new Promise<ConfirmDialogModalResult>((promiseResolve) => {
    openConfirmDialogModal(
      new ConfirmDialogModal({
        app,
        buildContent: (fragment): Promise<void> =>
          buildMergeConfirmContent({
            app,
            fragment,
            residualLinkLine: residualLink?.line ?? null,
            shouldConvertSourceFrontmatterToBlockMetadata: params.shouldConvertSourceFrontmatterToBlockMetadata,
            source: sourceFile,
            target: targetFile
          }),
        canReselectTarget: true,
        confirmButtonText: 'Merge',
        promiseResolve,
        title: 'Merge file'
      }),
      params.abortController
    );
  });
}

/* v8 ignore stop */
