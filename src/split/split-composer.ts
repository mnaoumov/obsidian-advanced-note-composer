import type { ConsoleDebugComponent } from '@mnaoumov/obsidian-lib/components/console-debug-component';
import type { VaultTransaction } from '@mnaoumov/obsidian-lib/vault-transaction';
import type {
  Editor,
  EditorChange,
  EditorSelection,
  Pos
} from 'obsidian';

import {
  editReferencesInContent,
  extractReferenceFile,
  splitSubpath,
  updateLink
} from '@mnaoumov/obsidian-lib/link';
import { getCacheSafe } from '@mnaoumov/obsidian-lib/metadata-cache';
import { invokeAsyncSafely } from '@mnaoumov/typescript-lib/async';
import { createFragmentAsync } from '@mnaoumov/typescript-lib/html-element';
import { ensureNonNullable } from '@mnaoumov/typescript-lib/type-guards';
import { isReferenceCache } from '@obsidian-typings/obsidian-public-latest/implementations';
import { MarkdownView } from 'obsidian';

import type { AttachmentToRelocate } from '../attachments/attachments.ts';
import type {
  ComposerBaseConstructorParamsBase,
  ComposerBaseUpdateEditorSelectionsParams,
  Selection
} from '../composers/composer-base.ts';
import type { LockTarget } from '../composers/locked-transaction.ts';
import type { InsertedContentRange } from '../composers/reveal-inserted-content.ts';
import type { FrontmatterSelectionExtraction } from './extract/frontmatter-selection.ts';

import {
  collectAttachmentsReferencedBySelections,
  relocateAttachments
} from '../attachments/attachments.ts';
import {
  ComposerBase,
  resolveInsertOffset
} from '../composers/composer-base.ts';
import { runLockedTransaction } from '../composers/locked-transaction.ts';
import { openFileAfterOperation } from '../composers/open-after-operation.ts';
import {
  placeCaretFromEnd,
  POLL_TIMEOUT_WHILE_OPENING_IN_MILLISECONDS,
  pollForInsertedContent,
  revealInsertedContent
} from '../composers/reveal-inserted-content.ts';
import { resolveTemplateTail } from '../create/create-note-template.ts';
import {
  BLOCK_METADATA_DOCS_URL,
  checkIsBlockMetadataAvailable
} from '../integrations/advanced-metadata-cache.ts';
import { collectAttachmentsWithCustomAttachmentLocation } from '../integrations/custom-attachment-location.ts';
import {
  Action,
  SmartCutAndPasteCompletionFeedback,
  SmartCutAndPasteMoveKind,
  TextAfterExtractionMode
} from '../settings/plugin-settings.ts';
import { createMoveToken } from '../smart-cut/move/move-token.ts';
import {
  buildOperationNoticeContent,
  disposeOperationProgressNotice,
  renderOperationNoticeLink,
  showOperationCompletionNotice,
  showOperationProgressNotice
} from '../ui/operation-notices.ts';
import {
  BlockMetadataConversionKind,
  convertOpeningBlockMetadataToFrontmatter
} from './block-metadata-to-frontmatter.ts';
import { extractFrontmatterSelection } from './extract/frontmatter-selection.ts';
import { CONTENT_ONLY_TEMPLATE } from './recursive/apply-split-template.ts';

/**
 * The template settings {@link resolveSmartCutAndPasteTemplate} reads.
 */
export interface SmartCutAndPasteTemplateSettings {
  readonly smartCutAndPasteTemplate: string;
  readonly smartCutAndPasteToBottomTemplate: string;
  readonly smartCutAndPasteToTopTemplate: string;
}

/**
 * The template settings {@link resolveSplitTemplateForNewTargetFile} reads.
 */
export interface SplitTemplateSettings {
  readonly mergeTemplate: string;
  readonly splitTemplate: string;
}

interface SplitComposerConstructorParams extends ComposerBaseConstructorParamsBase {
  // The source selection offsets and selected text, captured BEFORE any modal opened, while `editor`
  // still showed the source note. They must NOT be re-read from `editor` inside the operation: the
  // editor is the leaf's instance, and if the user navigated that leaf to another note during the
  // setup flow (e.g. while the minimizable confirmation modal was minimized), the same `editor`
  // object now reflects THAT note — re-reading it would extract the wrong note's content.
  readonly capturedSelections: Selection[];
  readonly consoleDebugComponent: ConsoleDebugComponent;
  readonly editor: Editor;
  readonly heading?: string;
  readonly isMultipleSplit: boolean;
  readonly selectedText: string;

  /**
   * Whether the `Advanced Metadata Cache` block metadata right under the extracted heading becomes the new note's
   * properties (discussion #319). Defaults to the `shouldConvertBlockMetadataToFrontmatterByDefault` setting. It
   * applies only to a split that CREATES its note and only while `Advanced Metadata Cache` reads block metadata.
   */
  readonly shouldConvertBlockMetadataToFrontmatter?: boolean;

  readonly shouldIncludeFrontmatter?: boolean;

  // Whether a smart cut & paste move lands the cursor on the moved content in the target (issue #144).
  // Decided by the command handler, since only it knows which move this is: a move AT THE CURSOR always
  // jumps, while the top/bottom moves each read their own setting. Ignored unless
  // `smartCutAndPasteMoveKind` is set.
  readonly shouldJumpToMovedContent?: boolean;

  /**
   * Whether the attachments the extracted range references follow it into the target note's attachment
   * folder (issue #239). Defaults to the `shouldMoveAttachmentsWhenSplitting` setting, and is forced off
   * for a same-note extract — source and target share one attachment folder, so there is nowhere to move.
   */
  readonly shouldMoveAttachments?: boolean;

  /**
   * Whether a move flow (one with an `insertToken`) opens the target note once it has landed. Defaults to
   * `true`, which is what the smart cut & paste moves and the same-note extract want. `Move selection under
   * heading...` passes `false`: it writes into a note the user never opened, so it follows the `Should open
   * target note after split` setting like any other extract into an existing note.
   */
  readonly shouldOpenTargetAfterMove?: boolean;

  /**
   * Whether the template is made to start on a new line (see {@link padTemplateStartWithLineBreak}). Set by
   * `Move selection under heading...`, whose insert point is the end of a line in the middle of a note.
   */
  readonly shouldStartTemplateOnNewLine?: boolean;

  // Which smart cut & paste move this split is (mark → move here / at cursor / to top / bottom). Its
  // PRESENCE marks the split as a smart cut & paste move at all, so `getTemplate` prefers the smart cut &
  // paste templates (the per-direction override, then the shared one, then the split → merge chain when
  // both are empty — issue #174). Ordinary split-to-new-file extracts leave it unset. Supplied by the
  // command handler, since only it knows which move this is.
  readonly smartCutAndPasteMoveKind?: SmartCutAndPasteMoveKind;

  // The end of the target range the move flow replaces with the token. When greater than
  // `targetCursorOffset`, the moved content replaces that range (paste-over-selection at the cursor);
  // `null`/omitted (or equal to `targetCursorOffset`) means a plain insertion at `targetCursorOffset`.
  readonly targetCursorEndOffset?: null | number;

  // The offset in the target note where the move flow inserts the token. With an `insertToken` set,
  // `null`/omitted means derive the offset from `insertMode` (top = just after frontmatter, bottom =
  // end of note) — used by the top/bottom move commands and same-note extract; a number pins it to a
  // specific offset (the paste cursor of `Move marked selection here`). Ignored without an `insertToken`.
  readonly targetCursorOffset?: null | number;

  /**
   * The subpath (`#Heading`) the residual link or embed left in the source points at. Set by `Move selection
   * under heading...`, so the link leads to the heading the content went under rather than to the top of the
   * note. Empty by default.
   */
  readonly targetSubpath?: string;

  // Overrides the template resolution entirely for this operation, whatever the settings say. Set by the
  // recursive split, which passes the identity template so its structural passes write the extracted
  // content untouched and the real template is applied to each produced note afterwards, once its own
  // children are gone (issue #172 — see `applySplitTemplateToNotes`).
  //
  // A real override (anything but the identity template) also UN-SKIPS the empty-extract write: a caller
  // that names a template for an extract of nothing is asking for that template to be written, which is
  // exactly what `Create empty note at cursor...` asks for once a `Split template` is configured (#244).
  // The rule is deliberately tied to the override rather than to the resolved template, so an ordinary
  // empty extract — `Extract after cursor` with the cursor at EOF — keeps writing nothing instead of
  // regressing to the two blank lines the shipped `mergeTemplate` would leave around no content.
  readonly templateOverride?: string;

  // Overrides the `Text after extraction` setting for this operation (used by the move flow, where a
  // same-note move resolves to `None` unless overridden). Falls back to the setting when omitted.
  readonly textAfterExtractionMode?: TextAfterExtractionMode;
}

interface SplitComposerIsRangeOverlappingCapturedSelectionParams {
  readonly endOffset: number;
  readonly startOffset: number;
}

export class SplitComposer extends ComposerBase {
  // Not `readonly`: the same-note move flow re-maps these offsets after inserting the token.
  private capturedSelections: Selection[];
  private readonly consoleDebugComponent: ConsoleDebugComponent;
  private editor: Editor;
  private readonly isMultipleSplit: boolean;
  private readonly selectedText: string;
  private readonly shouldConvertBlockMetadataToFrontmatter: boolean | undefined;
  private readonly shouldJumpToMovedContent: boolean;
  private readonly shouldMoveAttachments: boolean;
  private readonly shouldOpenTargetAfterMove: boolean;
  private readonly shouldStartTemplateOnNewLine: boolean;
  private readonly smartCutAndPasteMoveKind: SmartCutAndPasteMoveKind | undefined;
  // The view the source was re-opened in, whose editor every later source write goes through.
  private sourceView: MarkdownView | null = null;
  private readonly targetCursorEndOffset: null | number;
  private readonly targetCursorOffset: null | number;
  private readonly targetSubpath: string;
  private readonly templateOverride: string | undefined;
  private readonly textAfterExtractionMode: TextAfterExtractionMode;

  public constructor(params: SplitComposerConstructorParams) {
    // A same-note split IS a move: the append/prepend path would write the note before removing the
    // source selection, collapsing the editor selection so the removal becomes a no-op (turning the
    // move into a copy). So synthesize a token (unless one was passed) to route it through the proven
    // same-note-move ordering. Footnote-fixing and frontmatter-inclusion are meaningless within one
    // note — footnote-fixing would even rename the moved ref and leave it dangling — so force them off.
    const isSameFile = params.sourceFile === params.targetFile;
    const settings = params.pluginSettingsComponent.settings;
    super({
      ...params,
      insertToken: params.insertToken ?? (isSameFile ? createMoveToken() : undefined),
      shouldFixFootnotes: !isSameFile && (params.shouldFixFootnotes ?? settings.shouldFixFootnotesByDefault),
      shouldIncludeFrontmatter: !isSameFile && (params.shouldIncludeFrontmatter ?? settings.shouldIncludeFrontmatterWhenSplittingByDefault)
    });

    this.consoleDebugComponent = params.consoleDebugComponent;
    this.editor = params.editor;
    this.isMultipleSplit = params.isMultipleSplit;
    this.smartCutAndPasteMoveKind = params.smartCutAndPasteMoveKind;
    this.capturedSelections = params.capturedSelections;
    this.selectedText = params.selectedText;
    // Read on demand: the setting matters only to a split that creates its note (see the override).
    this.shouldConvertBlockMetadataToFrontmatter = params.shouldConvertBlockMetadataToFrontmatter;
    this.shouldJumpToMovedContent = params.shouldJumpToMovedContent ?? true;
    // A same-note extract has one attachment folder for both ends, so there is nothing to relocate — and
    // `isAtProperAttachmentPath` would refuse every move anyway.
    this.shouldMoveAttachments = !isSameFile && (params.shouldMoveAttachments ?? settings.shouldMoveAttachmentsWhenSplitting);
    this.shouldOpenTargetAfterMove = params.shouldOpenTargetAfterMove ?? true;
    this.shouldStartTemplateOnNewLine = params.shouldStartTemplateOnNewLine ?? false;
    this.targetCursorOffset = params.targetCursorOffset ?? null;
    this.targetCursorEndOffset = params.targetCursorEndOffset ?? null;
    this.targetSubpath = params.targetSubpath ?? '';
    this.templateOverride = params.templateOverride;
    // A same-note residual (self-link/embed) is meaningless, so default it to `None` unless the user
    // opted in — mirroring the `Move marked selection here` handler.
    this.textAfterExtractionMode = params.textAfterExtractionMode
      ?? (isSameFile && !settings.shouldApplyTextAfterExtractionToSameFile
        ? TextAfterExtractionMode.None
        : settings.textAfterExtractionMode);
  }

  public async splitFile(): Promise<void> {
    if (!await this.checkTargetFileIgnored(Action.Split)) {
      return;
    }

    // Collected before the transaction so every attachment can be locked alongside the two notes: an
    // external change to one of them must abort the split just as a change to a note does. Read off the
    // source note's cache while it still holds the extracted text — after the extraction those references
    // live in the target instead.
    const attachmentsToRelocate = this.shouldMoveAttachments
      ? collectAttachmentsReferencedBySelections({
        app: this.app,
        attachmentExtensions: this.pluginSettingsComponent.settings.attachmentExtensions,
        selections: this.capturedSelections,
        sourceFile: this.sourceFile
      })
      : [];

    const mtimes = this.captureFileMtimes();
    const progressNotice = this.isMultipleSplit
      ? null
      : showOperationProgressNotice({
        abortController: this.abortController,
        app: this.app,
        content: () => this.buildProgressContent('Splitting'),
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent: this.pluginSettingsComponent
      });
    try {
      await runLockedTransaction({
        abortController: this.abortController,
        app: this.app,
        body: async (vaultTransaction) => {
          this.consoleDebugComponent.consoleDebug(`Splitting note ${this.sourceFile.path} into ${this.targetFile.path}`);

          if (!await this.checkFilesUnchanged(mtimes)) {
            // The pre-flight guard tripped (an external change): abort so nothing is committed and the
            // post-split open below is skipped. Nothing has been mutated yet, so there is nothing to undo.
            this.abortController.abort();
            return;
          }

          // A selection taken entirely from the source note's own frontmatter is merged into the TARGET's
          // frontmatter instead of being pasted as raw YAML into its body (issue #183). Resolved before the
          // token is placed, so the same-note case is refused before anything is written.
          const frontmatterExtraction = await this.resolveFrontmatterExtraction();
          if (frontmatterExtraction && this.sourceFile === this.targetFile) {
            // Moving properties from a note into that same note has nowhere to go: they are already there,
            // and the only insert points a same-note extract offers are in the body.
            this.pluginNoticeComponent.showNotice('Cannot extract a note\'s properties into that same note.');
            this.abortController.abort();
            return;
          }

          // Move flow: place the token at the insert point in the target note FIRST, inside the
          // transaction (so rollback captures the pre-token content). The processed content later
          // replaces the token by string match, so the insert point survives the source-selection
          // removal even when the target IS the source note.
          if (this.insertToken !== null) {
            const wasTokenInserted = await this.insertTokenIntoTargetFile(vaultTransaction);
            if (!wasTokenInserted) {
              // The insert point falls inside the text being moved (a same-note move of a selection that
              // spans the frontmatter boundary, sent to the top). The token would be removed with the
              // source, losing the content — so abort with a notice instead of corrupting the note.
              this.pluginNoticeComponent.showNotice('Cannot move a selection to the top of a note when the selection spans the note\'s properties.');
              this.abortController.abort();
              return;
            }
          }

          // Snapshot the source note as a rollback restore point BEFORE any edit. The destructive
          // Editor.replaceSelection below is an editor edit, not a vault op the transaction can capture,
          // so an identity process() records a restore-to-original inverse without changing the content.
          // Done before the re-open so the (no-op) write cannot disturb the restored selections.
          await vaultTransaction.process(this.sourceFile, (content) => content);

          // Re-open the source note and restore the captured selections FIRST, before any edit, so every
          // editor operation (footnote fix-up, the destructive replace) targets the source note even if
          // the active leaf navigated to another note during the setup flow (e.g. while the minimizable
          // confirmation modal was minimized).
          await this.reopenSourceFileAndRestoreSelections();

          if (frontmatterExtraction) {
            // Frontmatter-only extract: hand the selected properties over as a frontmatter block so the
            // target's own merge strategy applies to them, then rewrite the source's YAML region with what
            // is left. `textAfterExtractionMode` is not consulted — a link or an embed is not valid YAML.
            await this.insertIntoTargetFile({
              contentToInsert: `---\n${frontmatterExtraction.extractedYaml}\n---\n`,
              isFrontmatterOnlyExtract: true,
              vaultTransaction
            });
            if (this.refuseIfSourceEditorLeftSource()) {
              return;
            }
            this.replaceSourceFrontmatter(frontmatterExtraction);
          } else if (this.isSameNoteMove()) {
            // Same-note move: the target write is on the note the editor shows, and it collapses the
            // editor selection — so a later `replaceSelection` would be a no-op (leaving the source text
            // in place, turning the move into a copy). Remove the source FIRST; the write reads the
            // post-removal buffer, so the removal survives. Footnote definitions need no cleanup here:
            // Refs and defs both remain in the same note, so they stay resolved.
            this.replaceSourceSelection();
            await this.insertIntoTargetFile({ contentToInsert: this.selectedText, vaultTransaction });
          } else if (this.isEmptyExtract() && !this.shouldWriteEmptyExtractTemplate()) {
            // Nothing was extracted and no template was named for the note being created, so nothing is
            // written into the target (issue #244). Running the insert anyway would wrap the template around
            // empty content and leave its separators behind — with the shipped `mergeTemplate`
            // (`\n\n{{content}}`) a note asked to be EMPTY would open holding two blank lines. The source
            // still gets its residual, which is the whole point of the flow: the note is created and the
            // link is left at the cursor.
            this.replaceSourceSelection();
          } else {
            // Cross-note (and split/extract): insert first so `fixFootnotes` can extend the editor
            // selection to also cover orphaned footnote definitions, which the single `replaceSelection`
            // then removes from the source along with the extracted text. The target write is a different
            // file, so it does not disturb the source editor selection.
            //
            // A templated empty create (#244) lands here too, with `selectedText` empty: the write is the
            // template itself, and `{{content}}` interpolates to nothing.
            //
            // Every editor write below comes after an await (`Templater` above all, which can be slow), and the
            // editor belongs to a LEAF, not to the note: one the user pointed at another note meanwhile would take
            // the link in that note instead. Hence the re-check before each write.
            await this.insertIntoTargetFile({ contentToInsert: this.selectedText, vaultTransaction });
            if (this.refuseIfSourceEditorLeftSource()) {
              return;
            }
            await this.redirectSourceLinksToExtractedContent();
            if (this.refuseIfSourceEditorLeftSource()) {
              return;
            }
            this.replaceSourceSelection();
          }

          // Reveal the cursor after the re-open. The re-open scrolls the editor to the top, leaving the
          // (correctly positioned) cursor off-screen — revealing its line brings the viewport back to it.
          this.revealCursor();

          await this.relocateExtractedAttachments(attachmentsToRelocate, vaultTransaction);
        },
        injectedVaultTransaction: this.injectedVaultTransaction,
        lockTargets: [
          { mode: 'file', pathOrFile: this.sourceFile },
          { mode: 'file', pathOrFile: this.targetFile },
          ...attachmentsToRelocate.map((attachment): LockTarget => ({ mode: 'file', pathOrFile: attachment.file }))
        ],
        operationName: 'Split note',
        resourceLockComponent: this.resourceLockComponent
      });

      if (this.abortController.signal.aborted) {
        return;
      }

      // Hung off the committed transaction rather than off a timer: by here the target note is written
      // and its links are updated, so the other plugin reads a finished note. Deliberately AFTER the
      // abort check, since a rolled-back split has nothing to collect (issue #246).
      this.collectAttachmentsWithCustomAttachmentLocation();

      // A batch split records nothing: `prepareForSplitFile` resolves each produced note's location from
      // the settings with no picker involved, so there is no target the user CHOSE to remember, and
      // recording every note of a recursive run would bury the list under one operation's output (issue
      // #206). The recursive split records the root folder the user picked, once, itself. A smart cut &
      // paste move is a single operation with a real destination, so it does record.
      if (!this.isMultipleSplit) {
        this.recordTargetFileAsRecent();
      }

      // A batch split reports once for the whole run (the command handler does it), and a smart cut &
      // paste move is reported by `applyMovedContentFeedback` through its own
      // `smartCutAndPasteCompletionFeedback` setting — reporting either here would say it twice.
      if (!this.isMultipleSplit && !this.smartCutAndPasteMoveKind) {
        showOperationCompletionNotice({
          content: await this.buildSplitCompletionContent(),
          pluginNoticeComponent: this.pluginNoticeComponent,
          pluginSettingsComponent: this.pluginSettingsComponent
        });
      }

      const shouldOpenTarget = (this.insertToken !== null && this.shouldOpenTargetAfterMove)
        || this.pluginSettingsComponent.settings.shouldOpenTargetNoteAfterSplit;
      if (!this.isMultipleSplit && shouldOpenTarget) {
        await openFileAfterOperation({ app: this.app, file: this.targetFile });

        // For a smart cut & paste move (mark → move here / at cursor / to top / bottom), land the cursor
        // on the moved content in the freshly opened target note, instead of leaving it wherever the
        // opened note happened to place it (issue #144).
        // Whether to jump is decided by the command handler (a move at the cursor always does; the
        // top/bottom moves each read their own setting), because moving a selection out of the way is a
        // different intent from moving it to work on it. When off, the cursor stays where the selection
        // was cut from — `revealCursor` above already brought it into view.
        if (this.smartCutAndPasteMoveKind && this.shouldJumpToMovedContent) {
          await this.revealMovedContentInTarget();
        }

        // A note created from a template opens with the caret where its `{{content}}` sat (issue #244).
        // Only reachable with `shouldOpenTargetNoteAfterSplit` on, because there is no editor to put a
        // caret in otherwise — leaving that setting off is the ghost-note workflow, where the point is that
        // the cursor never moves at all.
        if (this.shouldWriteEmptyExtractTemplate()) {
          await this.placeCaretAtTemplateContent();
        }
      }
    } catch (error) {
      if (this.abortController.signal.aborted) {
        // The operation was cancelled (user or external change); the transaction has rolled back.
        return;
      }
      throw error;
    } finally {
      disposeOperationProgressNotice(progressNotice);
    }
  }

  /**
   * Moves the extracted heading's block metadata into the new note's properties (discussion #319).
   *
   * Only for a split that CREATES its note: merged into an existing note the heading stays a heading there, and
   * its block still describes it. A smart cut & paste move is a move, not a new note, and is left alone too.
   *
   * @param content - The content to insert, frontmatter included.
   * @returns The content, converted or as it was.
   */
  // eslint-disable-next-line @typescript-eslint/require-await -- Abstract base class requires Promise return type.
  protected override async convertBlockMetadataToFrontmatter(content: string): Promise<string> {
    if (!this.isNewTargetFile || this.smartCutAndPasteMoveKind !== undefined || this.sourceFile === this.targetFile) {
      return content;
    }

    const shouldConvert = this.shouldConvertBlockMetadataToFrontmatter
      ?? this.pluginSettingsComponent.settings.shouldConvertBlockMetadataToFrontmatterByDefault;
    // Without `Advanced Metadata Cache` reading it the code block is not metadata at all, just text.
    if (!shouldConvert || !checkIsBlockMetadataAvailable(this.app)) {
      return content;
    }

    const result = convertOpeningBlockMetadataToFrontmatter(content);
    if (result.kind === BlockMetadataConversionKind.Converted) {
      return result.content;
    }

    if (result.kind === BlockMetadataConversionKind.Invalid) {
      this.pluginNoticeComponent.showNotice(createFragment((f) => {
        f.appendText('The ');
        f.createEl('a', { href: BLOCK_METADATA_DOCS_URL, text: 'block metadata' });
        f.appendText(' under the extracted heading does not hold a list of properties, so it was kept as it is.');
      }));
    }
    return content;
  }

  // eslint-disable-next-line @typescript-eslint/require-await -- Abstract base class requires Promise return type.
  protected override async getSelections(): Promise<Selection[]> {
    return this.capturedSelections;
  }

  /**
   * Lands the user ON the extracted content when the completion notice's destination link is clicked,
   * instead of at the top of the destination note (issue #232).
   *
   * Reading the pair here rather than inside the closure is safe and deliberate: the completion notice is
   * built only after the transaction has committed, so both are already final.
   *
   * No action is offered when the insert route recorded no content — the frontmatter-only extract merges
   * properties rather than writing a body, so there is no body region to jump to and the link keeps its
   * plain open-the-note behavior.
   *
   * @returns The click action, or `null` when there is nothing to jump to.
   */
  protected override getTargetLinkClickAction(): (() => Promise<void>) | null {
    const insertedContent = this.insertedContent;
    return insertedContent === null ? null : this.buildRevealInsertedContentAction(insertedContent, true);
  }

  protected override getTemplate(): string {
    // An explicit override wins over every setting: the caller is taking templating over entirely (the
    // recursive split defers it — see `applySplitTemplateToNotes`), so it is not padded either.
    // Otherwise padding is applied to whatever the chain resolves, NOT only to the smart cut & paste branch:
    // the reported top-move merge happens with the SHIPPED DEFAULTS, where both smart templates are empty and
    // the chain falls all the way through to `mergeTemplate`. See `padEdgeMoveTemplate`.
    if (this.templateOverride !== undefined) {
      return this.templateOverride;
    }
    const template = this.resolveConfiguredTemplate();
    return this.shouldStartTemplateOnNewLine ? padTemplateStartWithLineBreak(template) : padEdgeMoveTemplate(template, this.smartCutAndPasteMoveKind);
  }

  protected override prepareBacklinkSubpaths(): Set<string> {
    return new Set();
  }

  // eslint-disable-next-line typescript-dev-toolkit/params-options-name-match -- Override must keep the base param type.
  protected override updateEditorSelections(params: ComposerBaseUpdateEditorSelectionsParams): void {
    const { sourceCache, sourceFootnoteIdsToRemove, sourceFootnoteIdsToRestore } = params;
    super.updateEditorSelections(params);

    let editorSelections = this.editor.listSelections();

    /* v8 ignore start -- defensive ?? on sourceCache?.footnotes. */
    for (const sourceFootnote of sourceCache?.footnotes ?? []) {
      /* v8 ignore stop */
      if (sourceFootnoteIdsToRemove.has(sourceFootnote.id)) {
        editorSelections.push({
          anchor: this.editor.offsetToPos(sourceFootnote.position.end.offset),
          head: this.editor.offsetToPos(sourceFootnote.position.start.offset)
        });
      } else if (sourceFootnoteIdsToRestore.has(sourceFootnote.id)) {
        editorSelections = this.removeSelectionRange(editorSelections, sourceFootnote.position);
      }
    }

    this.editor.setSelections(editorSelections);
  }

  /**
   * Reports the finished move on the located range, the way
   * the `smartCutAndPasteCompletionFeedback` setting asks for (issue #176). Every mode scrolls
   * the moved content into view — the cursor follows the move regardless; what differs is whether the
   * moved text is left selected, and whether a notice says the move is done.
   *
   * @param editor - The target note's editor.
   * @param range - Where the moved content sits in that editor.
   */
  private async applyMovedContentFeedback(editor: Editor, range: InsertedContentRange): Promise<void> {
    const feedback = this.pluginSettingsComponent.settings.smartCutAndPasteCompletionFeedback;
    const shouldSelect = feedback !== SmartCutAndPasteCompletionFeedback.Notice;

    if (shouldSelect) {
      // NOTE: do NOT follow this with `setEphemeralState({ line })` — that repositions the caret and
      // collapses the selection.
      editor.setSelection(range.startPos, range.endPos);
    } else {
      // Collapsed caret: the cursor still travels to the moved text, but nothing is highlighted, so it
      // cannot be mistaken for the still-pending marked selection.
      editor.setCursor(range.startPos);
    }
    editor.scrollIntoView({ from: range.startPos, to: range.endPos }, true);

    if (feedback === SmartCutAndPasteCompletionFeedback.SelectMovedContent) {
      return;
    }

    this.pluginNoticeComponent.showNotice(
      await createFragmentAsync(async (f) => {
        f.appendText('Moved the marked selection into ');
        // A completion notice like the ones `buildOperationNoticeContent` builds, so its link reveals the
        // destination in the file explorer the same way (issue #232). It carries the same jump action as
        // the extract's notice (issue #300): the cursor is on the moved content when the notice appears,
        // but a click is a request to get back to it later, and without the action the explorer's reveal
        // took the focus and a click from another note opened the destination at its top.
        f.append(
          await renderOperationNoticeLink({
            app: this.app,
            onClick: this.buildRevealInsertedContentAction(ensureNonNullable(this.insertedContent), shouldSelect),
            pathOrAbstractFile: this.targetFile.path,
            pluginSettingsComponent: this.pluginSettingsComponent
          })
        );
        f.appendText('.');
      })
    );
  }

  /**
   * Builds the action a completion notice's destination link runs on click: land the user ON the inserted
   * content rather than at the top of the destination note (issues #232, #263, #300).
   *
   * Reading the pair here rather than inside the closure is safe and deliberate: a completion notice is
   * built only after the transaction has committed, so both are already final.
   *
   * @param insertedContent - The content the operation wrote, which the action locates.
   * @param shouldSelect - Whether the content is left selected, rather than the caret collapsed onto it.
   * @returns The click action.
   */
  private buildRevealInsertedContentAction(insertedContent: string, shouldSelect: boolean): () => Promise<void> {
    const insertedContentOffset = this.insertedContentOffset;
    return async (): Promise<void> => {
      await revealInsertedContent({
        app: this.app,
        consoleDebugComponent: this.consoleDebugComponent,
        file: this.targetFile,
        insertedContent,
        insertedContentOffset,
        // The link leaves the explorer reveal to this action, so the editor can be put back in front
        // only once that reveal has finished (issue #263).
        shouldRevealInFileExplorer: true,
        shouldSelect,
        // The click hands the open to Obsidian and returns, so this poll has to outlast the open itself,
        // not just the editor load the default budget assumes.
        timeoutInMilliseconds: POLL_TIMEOUT_WHILE_OPENING_IN_MILLISECONDS
      });
    };
  }

  /**
   * The completion notice's wording, which has to name what actually happened rather than the command that
   * was run.
   *
   * A same-note extract has one side, so naming both would read `Split note A into A`; an empty extract
   * (issue #244) moved nothing anywhere, so `Split note A into B` would describe an operation that did not
   * take place — what it did was create B.
   *
   * @returns The notice content.
   */
  private async buildSplitCompletionContent(): Promise<DocumentFragment> {
    if (this.isSameNoteMove()) {
      return await buildOperationNoticeContent({
        app: this.app,
        pluginSettingsComponent: this.pluginSettingsComponent,
        sourcePathOrAbstractFile: this.sourceFile.path,
        verb: 'Moved the extracted content within note'
      });
    }

    if (this.isEmptyExtract()) {
      return await buildOperationNoticeContent({
        app: this.app,
        pluginSettingsComponent: this.pluginSettingsComponent,
        sourcePathOrAbstractFile: this.targetFile.path,
        verb: 'Created empty note'
      });
    }

    return await this.buildCompletionContent('Split', true);
  }

  /**
   * Hands the target note to the `Custom Attachment Location` plugin so it collects that note's
   * attachments (issue #246).
   *
   * {@link relocateExtractedAttachments} above moves only the attachments the extracted range SOLELY
   * referenced; one shared with the text left behind stays put, because where a shared attachment
   * belongs is not a question this plugin can answer. The other plugin can, so it gets asked.
   */
  private collectAttachmentsWithCustomAttachmentLocation(): void {
    if (!this.pluginSettingsComponent.settings.shouldCollectAttachmentsWithCustomAttachmentLocationAfterSplit) {
      return;
    }

    const collectPromise = collectAttachmentsWithCustomAttachmentLocation({
      abstractFiles: [this.targetFile],
      app: this.app
    });
    if (collectPromise === null) {
      this.consoleDebugComponent.consoleDebug(
        'Skipped collecting attachments after the split: the Custom Attachment Location plugin is not available.'
      );
      return;
    }

    // Not awaited: the split has already landed, and the collect may stop to ask the user about a shared
    // attachment, which must not hold the split's own completion notice back.
    invokeAsyncSafely(() => collectPromise);
  }

  private async insertTokenIntoTargetFile(vaultTransaction: VaultTransaction): Promise<boolean> {
    const insertToken = ensureNonNullable(this.insertToken);
    // A pinned `targetCursorOffset` (the paste cursor) is used as-is; otherwise the offset is derived
    // from `insertMode` against the pre-token content (bottom = end of note, top = after frontmatter).
    const startOffset = this.targetCursorOffset
      ?? resolveInsertOffset(await this.app.vault.read(this.targetFile), this.insertMode);
    // The token replaces `[startOffset, endOffset]`; with no selection to replace the range is empty
    // (`endOffset === startOffset`), so it is a plain insertion at the caret.
    const endOffset = this.targetCursorEndOffset ?? startOffset;

    if (this.sourceFile === this.targetFile && this.isRangeOverlappingCapturedSelection({ endOffset, startOffset })) {
      // The insert range overlaps the text being moved, which will be removed — the token (and thus the
      // moved content) would be lost. The caller aborts with a notice.
      return false;
    }

    await vaultTransaction.process(
      this.targetFile,
      (content) => `${content.slice(0, startOffset)}${insertToken}${content.slice(endOffset)}`
    );

    if (this.sourceFile !== this.targetFile) {
      return true;
    }

    // Same-note move: replacing `[startOffset, endOffset]` with the token shifted every offset at or
    // after the range by `delta`. Shift the captured selection offsets so the re-opened source selects
    // the original text. The range is guaranteed not to overlap the selection (checked above), so each
    // selection shifts wholly or not at all.
    const delta = insertToken.length - (endOffset - startOffset);
    this.capturedSelections = this.capturedSelections.map((selection) =>
      endOffset <= selection.startOffset
        ? { endOffset: selection.endOffset + delta, startOffset: selection.startOffset + delta }
        : selection
    );
    return true;
  }

  /**
   * Whether this operation extracts nothing at all — the `Create empty note at cursor...` flow, and any
   * other way of reaching the pipeline with an empty selection (issue #244).
   *
   * The `insertToken` half is not a nicety: a smart cut & paste move has ALREADY written its token into the
   * target, and that token is removed by being replaced with the content. Skipping the insert for one of
   * those would leave the raw token sitting in the note, so a token flow always writes, empty or not.
   *
   * @returns Whether there is nothing to write into the target note.
   */
  private isEmptyExtract(): boolean {
    return this.insertToken === null && this.selectedText === '';
  }

  private isRangeOverlappingCapturedSelection(params: SplitComposerIsRangeOverlappingCapturedSelectionParams): boolean {
    const { endOffset, startOffset } = params;
    return this.capturedSelections.some((selection) => startOffset < selection.endOffset && selection.startOffset < endOffset);
  }

  private isSameNoteMove(): boolean {
    return this.insertToken !== null && this.sourceFile === this.targetFile;
  }

  /**
   * Answers whether the view the source was re-opened in no longer shows it.
   *
   * The editor belongs to that view, not to the note: a leaf the user pointed at another markdown note keeps
   * the view and its editor, now showing that note, and one pointed at another kind of file replaces the view.
   * A split that re-opened nothing (a batch split, which writes through the editor its caller handed over) has
   * no view to check, and keeps the behavior it always had; so does one whose re-open was not seen to land.
   *
   * @returns Whether the source view now shows something else.
   */
  private isSourceEditorShowingAnotherNote(): boolean {
    return this.sourceView !== null && (this.sourceView.leaf.view !== this.sourceView || this.sourceView.file !== this.sourceFile);
  }

  /**
   * Puts the caret where the template's `{{content}}` was, in the note this operation just created
   * (issue #244).
   *
   * The template is read back through {@link SplitComposer.getTemplate} rather than from the override
   * field, so the caret is measured against exactly the string that was written.
   *
   * @returns A {@link Promise} that resolves once the caret has been placed, or the poll has given up.
   */
  private async placeCaretAtTemplateContent(): Promise<void> {
    await placeCaretFromEnd({
      app: this.app,
      consoleDebugComponent: this.consoleDebugComponent,
      file: this.targetFile,
      tail: resolveTemplateTail({
        folderNameTemplate: this.pluginSettingsComponent.settings.reorderedFolderNameTemplate,
        sourceFile: this.sourceFile,
        targetFile: this.targetFile,
        template: this.getTemplate()
      })
    });
  }

  /**
   * Points the links LEFT in the source note at the note that now holds what they link to (issue #291).
   *
   * A same-note `[[#X]]` whose heading (or block) was just extracted would otherwise dangle: `X` is no
   * longer in this note. It is rewritten through the source EDITOR, for the same reason the extraction
   * itself is — the note's content belongs to the editor buffer for the whole operation, so a write to the
   * file on disk would be overwritten by it. The changes are applied as one editor transaction, which maps
   * the live selections through them, so the `replaceSelection` that follows still removes exactly the
   * extracted text. A link inside a selection is left alone: it is the content being moved, and
   * {@link ComposerBase} has already rewritten its copy in the target.
   */
  private async redirectSourceLinksToExtractedContent(): Promise<void> {
    const isExtractedSubpath = await this.buildExtractedSubpathPredicate();
    const selectionRanges = this.editor.listSelections().map((selection) => {
      const anchorOffset = this.editor.posToOffset(selection.anchor);
      const headOffset = this.editor.posToOffset(selection.head);
      return { endOffset: Math.max(anchorOffset, headOffset), startOffset: Math.min(anchorOffset, headOffset) };
    });
    const changes: EditorChange[] = [];

    await editReferencesInContent({
      app: this.app,
      content: this.editor.getValue(),
      referenceConverter: (reference) => {
        // A frontmatter link carries no position in the body, so there is nothing for the editor to replace.
        if (!isReferenceCache(reference)) {
          return;
        }

        const startOffset = reference.position.start.offset;
        const endOffset = reference.position.end.offset;
        if (selectionRanges.some((range) => range.startOffset < endOffset && startOffset < range.endOffset)) {
          return;
        }

        const linkedFile = extractReferenceFile({ app: this.app, reference, sourcePathOrFile: this.sourceFile });
        if (linkedFile !== this.sourceFile || !isExtractedSubpath(splitSubpath(reference.link).subpath)) {
          return;
        }

        changes.push({
          from: this.editor.offsetToPos(startOffset),
          text: updateLink({
            app: this.app,
            newSourcePathOrFile: this.sourceFile,
            newTargetPathOrFile: this.targetFile,
            oldTargetPathOrFile: this.sourceFile,
            reference
          }),
          to: this.editor.offsetToPos(endOffset)
        });
      }
    });

    // The awaits above give the user time to point the leaf at another note; the caller refuses the split then.
    if (changes.length > 0 && !this.isSourceEditorShowingAnotherNote()) {
      this.editor.transaction({ changes });
    }
  }

  /**
   * Refuses the split, with a notice, when the source editor now shows another note.
   *
   * Aborting rolls the transaction back, so the target and the source are left as they were. Re-opening the
   * source instead was not an option: the editor selection was already extended over the footnote definitions
   * the extraction orphans, and a re-open restores only the captured selections.
   *
   * @returns Whether the split was refused.
   */
  private refuseIfSourceEditorLeftSource(): boolean {
    if (!this.isSourceEditorShowingAnotherNote()) {
      return false;
    }

    this.pluginNoticeComponent.showNotice(
      `Cancelled splitting ${this.sourceFile.path}: its tab was no longer showing it when the split was about to edit it, so the note was left as it was.`
    );
    this.abortController.abort();
    return true;
  }

  /**
   * Moves the attachments the extracted range owned into the target note's attachment folder (issue #239),
   * through the same {@link relocateAttachments} pipeline the merges use — so the per-note destination is
   * resolved by `@mnaoumov/obsidian-lib` `getAttachmentFilePath`, the function `Custom Attachment Location`
   * patches, and a recursive split resolves it afresh for each note it creates.
   *
   * **Runs LAST, where {@link MergeComposer.mergeFile} relocates FIRST, and the asymmetry is deliberate.**
   * A merge re-reads its whole source, so it can move the attachments while that source still exists and let
   * the vault's own rename fix the links it is about to copy. A split has no such freedom: it extracts by
   * editor OFFSETS captured before the operation, and a rename that rewrites a link in the source (which the
   * relative- and absolute-path link formats do) shifts every offset after it — the captured selection would
   * then extract the wrong range. So the extraction happens first and the attachments follow it.
   *
   * The {@link getCacheSafe} calls are what make that ordering work rather than merely safe: they flush the
   * source editor's buffer to disk and re-index both notes, so the cache-driven rename sees that the TARGET
   * now holds the links (and rewrites them) and that the SOURCE no longer does (and leaves it alone). Without
   * them the rename works off a stale cache and rewrites the note whose buffer is still dirty.
   *
   * @param attachments - The attachments collected before the transaction opened.
   * @param vaultTransaction - The transaction to route the renames through, so a rollback puts them back.
   */
  private async relocateExtractedAttachments(attachments: readonly AttachmentToRelocate[], vaultTransaction: VaultTransaction): Promise<void> {
    if (attachments.length === 0) {
      return;
    }

    await getCacheSafe(this.app, this.sourceFile);
    await getCacheSafe(this.app, this.targetFile);

    await relocateAttachments({
      app: this.app,
      relocations: attachments.map((attachment) => ({
        attachment: attachment.file,
        newNoteFile: this.targetFile,
        oldNoteFile: attachment.ownerNoteFile
      })),
      vaultTransaction
    });
  }

  /* v8 ignore start -- removeSelectionRange branches are defensive for various selection/range overlap cases. */
  private removeSelectionRange(editorSelections: EditorSelection[], rangeToRemove: Pos): EditorSelection[] {
    const rangeStart = rangeToRemove.start.offset;
    const rangeEnd = rangeToRemove.end.offset;
    const result: EditorSelection[] = [];

    for (const selection of editorSelections) {
      let selectionStart = this.editor.posToOffset(selection.anchor);
      let selectionEnd = this.editor.posToOffset(selection.head);

      if (selectionStart > selectionEnd) {
        [selectionStart, selectionEnd] = [selectionEnd, selectionStart];
      }

      if (selectionEnd < rangeStart || selectionStart > rangeEnd) {
        result.push(selection);
      } else {
        const isBeforeRange = selectionStart < rangeStart;
        const isAfterRange = selectionEnd > rangeEnd;

        if (isBeforeRange) {
          result.push({
            anchor: this.editor.offsetToPos(selectionStart),
            head: this.editor.offsetToPos(rangeStart)
          });
        }

        if (isAfterRange) {
          result.push({
            anchor: this.editor.offsetToPos(rangeEnd),
            head: this.editor.offsetToPos(selectionEnd)
          });
        }
      }
    }

    return result;
  }

  private async reopenSourceFileAndRestoreSelections(): Promise<void> {
    if (this.isMultipleSplit) {
      return;
    }

    await this.app.workspace.getLeaf().openFile(this.sourceFile, { active: true });
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view) {
      return;
    }

    // Only a view the re-open is seen to have landed on is guarded: the guard asks whether it still shows the source.
    this.sourceView = view.file === this.sourceFile ? view : null;
    this.editor = view.editor;
    this.editor.setSelections(this.capturedSelections.map((selection) => ({
      anchor: this.editor.offsetToPos(selection.startOffset),
      head: this.editor.offsetToPos(selection.endOffset)
    })));
  }
  /* v8 ignore stop */

  /**
   * Rewrites the source note's frontmatter YAML with what the extraction left behind, through the same
   * editor-write path {@link replaceSourceSelection} uses (so the reopened editor's buffer, and therefore
   * the transaction's rollback, behave exactly as they do for an ordinary extract).
   *
   * The whole YAML region is replaced rather than the selection itself: deleting only the selected values
   * would leave a dangling `aliases:` behind, and the remainder already accounts for that.
   *
   * @param frontmatterExtraction - The resolved frontmatter extraction.
   */
  private replaceSourceFrontmatter(frontmatterExtraction: FrontmatterSelectionExtraction): void {
    this.editor.setSelection(
      this.editor.offsetToPos(frontmatterExtraction.frontmatterStartOffset),
      this.editor.offsetToPos(frontmatterExtraction.frontmatterEndOffset)
    );
    this.editor.replaceSelection(frontmatterExtraction.remainingYaml);
  }

  /**
   * Replaces the extracted source selection (in the reopened source editor) with the residual dictated
   * by {@link textAfterExtractionMode}: an embed, a link to the target note, or nothing.
   */
  private replaceSourceSelection(): void {
    const markdownLink = this.app.fileManager.generateMarkdownLink(this.targetFile, this.sourceFile.path, this.targetSubpath);

    switch (this.textAfterExtractionMode) {
      case TextAfterExtractionMode.EmbedNewFile: {
        this.editor.replaceSelection(`!${markdownLink}`);
        break;
      }
      case TextAfterExtractionMode.LinkToNewFile: {
        this.editor.replaceSelection(markdownLink);
        break;
      }
      case TextAfterExtractionMode.None: {
        this.editor.replaceSelection('');
        break;
      }
      default: {
        throw new Error(`Invalid text after extraction mode: ${this.textAfterExtractionMode as string}`);
      }
    }
  }

  /**
   * Resolves the configured template, before any padding — the documented fallback chain, unchanged.
   *
   * Split out of {@link SplitComposer.getTemplate} only so the chain stays one readable cascade of early
   * returns while the edge-move padding wraps its result in one place.
   *
   * @returns The template the settings resolve to.
   */
  private resolveConfiguredTemplate(): string {
    // A smart cut & paste move prefers its own template — the override for its direction, then the shared
    // one. When both are empty, fall through to the ordinary split → merge resolution below (the documented
    // fallback chain).
    if (this.smartCutAndPasteMoveKind) {
      const smartCutAndPasteTemplate = resolveSmartCutAndPasteTemplate(this.pluginSettingsComponent.settings, this.smartCutAndPasteMoveKind);
      if (smartCutAndPasteTemplate) {
        return smartCutAndPasteTemplate;
      }
    }

    if (this.isNewTargetFile) {
      return resolveSplitTemplateForNewTargetFile(this.pluginSettingsComponent.settings);
    }

    if (!this.pluginSettingsComponent.settings.splitTemplate) {
      return this.pluginSettingsComponent.settings.mergeTemplate;
    }

    return this.pluginSettingsComponent.settings.splitToExistingFileTemplate === Action.Merge ? this.pluginSettingsComponent.settings.mergeTemplate : this.pluginSettingsComponent.settings.splitTemplate;
  }

  /**
   * Resolves the frontmatter-only extract this operation is, or `null` when it is an ordinary one.
   *
   * A smart cut & paste move never qualifies: it inserts at a token the user placed in the target note's
   * BODY, and honoring the paste cursor and merging into the frontmatter are mutually exclusive — so those
   * moves keep extracting the raw text.
   *
   * @returns The extraction, or `null`.
   */
  private async resolveFrontmatterExtraction(): Promise<FrontmatterSelectionExtraction | null> {
    if (!this.pluginSettingsComponent.settings.shouldExtractFrontmatterSelectionAsProperties || this.smartCutAndPasteMoveKind) {
      return null;
    }

    return extractFrontmatterSelection({
      content: await this.app.vault.read(this.sourceFile),
      selections: this.capturedSelections
    });
  }

  /**
   * Scrolls the active source view to the current cursor line (preserving the cursor), so that after
   * the source note is reopened the user lands where the extraction happened instead of at the top.
   * A no-op for multiple-split (no reopen happens) or when there is no active markdown view.
   */
  private revealCursor(): void {
    if (this.isMultipleSplit) {
      return;
    }
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view) {
      return;
    }
    view.setEphemeralState({ line: this.editor.getCursor().line });
  }

  /**
   * Lands the cursor on the just-moved content in the (freshly re-opened) target note so the cursor
   * follows the move (issue #144), with any template-added leading/trailing whitespace trimmed off, and
   * reports the move the way {@link PluginSettings.smartCutAndPasteCompletionFeedback} asks for
   * (issue #176).
   *
   * The finding half lives in `reveal-inserted-content.ts`, shared with the completion notice's
   * destination link (issue #232); what stays here is the part that is specific to a smart cut & paste —
   * the `smartCutAndPasteCompletionFeedback` setting deciding whether the moved text is left selected and
   * whether a notice says so. A no-op when the target view never shows up or the content cannot be
   * located, which {@link pollForInsertedContent} logs rather than passing over in silence.
   */
  /* v8 ignore start -- polls a live Obsidian workspace; verified via integration. */
  private async revealMovedContentInTarget(): Promise<void> {
    const located = await pollForInsertedContent({
      app: this.app,
      consoleDebugComponent: this.consoleDebugComponent,
      file: this.targetFile,
      insertedContent: ensureNonNullable(this.insertedContent),
      insertedContentOffset: this.insertedContentOffset
    });
    if (!located) {
      return;
    }

    await this.applyMovedContentFeedback(located.editor, located.range);
  }
  /* v8 ignore stop */

  /**
   * Whether this operation writes a TEMPLATE into a note it created out of nothing (issue #244).
   *
   * The question is asked of the OVERRIDE rather than of the resolved template, and that is what keeps the
   * blast radius at the create commands: an ordinary empty extract — `Extract after cursor` with the cursor
   * at the end of a note — resolves the settings chain down to `mergeTemplate` and would start writing two
   * blank lines into a note that is supposed to be empty. Only a caller that NAMED a template gets one
   * written. The recursive split names the identity template, which adds nothing, so it is excluded too.
   *
   * @returns Whether the template should be written despite there being no extracted content.
   */
  private shouldWriteEmptyExtractTemplate(): boolean {
    return this.isEmptyExtract()
      && this.templateOverride !== undefined
      && this.templateOverride !== CONTENT_ONLY_TEMPLATE;
  }
}

export function getSelections(editor: Editor): Selection[] {
  const selections = editor.listSelections().map((editorSelection) => {
    const selection: Selection = {
      endOffset: editor.posToOffset(editorSelection.anchor),
      startOffset: editor.posToOffset(editorSelection.head)
    };

    if (selection.startOffset > selection.endOffset) {
      [selection.startOffset, selection.endOffset] = [selection.endOffset, selection.startOffset];
    }

    return selection;
  });

  return selections.sort((a, b) => a.startOffset - b.startOffset);
}

/**
 * Pads an edge move's template so the moved block lands on lines of its own (issue #179).
 *
 * `resolveInsertOffset` returns a bare offset — `contentStart` for a top move, `content.length` for a
 * bottom one — with no awareness of what sits on the other side of it. A template is ONE string, so it can
 * only pad one side per direction, and whichever side it does not pad is the side the moved block glues
 * itself onto:
 *
 * - With the shipped defaults (`smartCutAndPasteTemplate: ''` → `mergeTemplate: '\n\n{{content}}'`, a
 *   LEADING separator only) the **top** move lands the block right after the frontmatter, abutting the
 *   note's existing first line. So this is not merely a misconfiguration.
 * - With the reporter's own template (`'{{content}}\n'`) it is the mirror image: the **bottom** move
 *   produces `last lineCONTENT`.
 *
 * A missing trailing line break is therefore not the whole story, and padding only that half would leave
 * the reporter's configuration broken in the direction they filed about. Both ends are ensured.
 *
 * **Scoped to the two EDGE moves on purpose.** An at-cursor paste is inserted at a token the user placed
 * mid-line, and forcing a line break onto either end of it would break exactly the case that move exists
 * for. The ordinary merge and split flows are left alone for the same reason — their output is not what
 * was reported, and silently reformatting it would be a far wider change than the defect.
 *
 * Idempotent: a template that already ends (or starts) with a line break is returned with that end
 * untouched, so the shipped default keeps producing exactly the blank line it produces today.
 *
 * @param template - The resolved template.
 * @param kind - Which move this is, or `undefined` when the flow is not a smart cut & paste move.
 * @returns The template, padded when this is an edge move.
 */
export function padEdgeMoveTemplate(template: string, kind: SmartCutAndPasteMoveKind | undefined): string {
  if (kind !== SmartCutAndPasteMoveKind.ToBottom && kind !== SmartCutAndPasteMoveKind.ToTop) {
    return template;
  }

  let padded = padTemplateStartWithLineBreak(template);
  if (!padded.endsWith('\n')) {
    padded += '\n';
  }

  return padded;
}

/**
 * Starts a template with a line break when it does not already start with one, so content inserted at the
 * END of a line lands on a line of its own instead of being glued onto that line.
 *
 * `Move selection under heading...` needs only this half: its insert point is always the end of a line (the
 * heading line, or the last non-blank line of the heading's body), so what follows it already starts with a
 * line break or is the end of the note.
 *
 * @param template - The resolved template.
 * @returns The template, starting with a line break.
 */
export function padTemplateStartWithLineBreak(template: string): string {
  return template.startsWith('\n') ? template : `\n${template}`;
}

/**
 * Resolves the template a smart cut & paste move applies: the override configured for its direction,
 * falling back to the shared `Smart cut & paste template` setting (issue #174). An empty result means
 * nothing is configured for this move, and {@link SplitComposer.getTemplate} falls through to the ordinary
 * split → merge chain. Exported so the resolution can be asserted directly.
 *
 * @param settings - The three template settings the chain reads (structural, so the deep-readonly settings
 * object a `PluginSettingsComponent` exposes is accepted as-is).
 * @param kind - Which move this is.
 * @returns The template to apply, or an empty string when none is configured.
 */
export function resolveSmartCutAndPasteTemplate(settings: SmartCutAndPasteTemplateSettings, kind: SmartCutAndPasteMoveKind): string {
  // A `Record` keyed by the enum rather than a `switch`, so a new member becomes a compile error instead of
  // an unreachable `default` branch the 100 % coverage gate could never reach. `AtCursor` has no override BY
  // CONSTRUCTION — the shared template IS its template — so it maps to the empty string and `||` falls
  // straight through, keeping this a single expression with no special-case branch.
  const overrides: Record<SmartCutAndPasteMoveKind, string> = {
    [SmartCutAndPasteMoveKind.AtCursor]: '',
    [SmartCutAndPasteMoveKind.ToBottom]: settings.smartCutAndPasteToBottomTemplate,
    [SmartCutAndPasteMoveKind.ToTop]: settings.smartCutAndPasteToTopTemplate
  };

  return overrides[kind] || settings.smartCutAndPasteTemplate;
}

/**
 * Resolves the template a split into a BRAND-NEW target file uses: the `Split template` setting, falling
 * back to `Merge template` when it is empty. This is the `isNewTargetFile` branch of
 * {@link SplitComposer.getTemplate}, which calls it — exported so the recursive split's deferred
 * templating (`applySplitTemplateToNotes`) applies exactly what the composer would have applied inline,
 * instead of a second copy of the fallback chain that could drift from it.
 *
 * @param settings - The two template settings the chain reads (structural, so the deep-readonly settings
 * object a `PluginSettingsComponent` exposes is accepted as-is).
 * @returns The template to apply.
 */
export function resolveSplitTemplateForNewTargetFile(settings: SplitTemplateSettings): string {
  return settings.splitTemplate || settings.mergeTemplate;
}
