import type { PluginNoticeComponent } from '@mnaoumov/obsidian-lib/components/plugin-notice-component';
import type { ResourceLockComponent } from '@mnaoumov/obsidian-lib/resource-lock';
import type {
  CachedMetadata,
  EditorPosition,
  Pos
} from 'obsidian';

import { appendCodeBlock } from '@mnaoumov/obsidian-lib/html-element';
import {
  convertLink,
  editReferences,
  editReferencesInContent,
  extractReferenceFile,
  splitSubpath,
  updateLink
} from '@mnaoumov/obsidian-lib/link';
import { renderInternalLink } from '@mnaoumov/obsidian-lib/markdown';
import {
  getBacklinksForFileSafe,
  getCacheSafe,
  getFrontmatterSafe
} from '@mnaoumov/obsidian-lib/metadata-cache';
import { isPositionInOffsetRange } from '@mnaoumov/obsidian-lib/position';
import { resolveTemplaterPluginApi } from '@mnaoumov/obsidian-lib/templater';
import { VaultTransaction } from '@mnaoumov/obsidian-lib/vault-transaction';
import { noop } from '@mnaoumov/typescript-lib/function';
import { createFragmentAsync } from '@mnaoumov/typescript-lib/html-element';
import {
  extractDefaultExportInterop,
  normalizeOptionalProperties
} from '@mnaoumov/typescript-lib/object-utils';
import {
  App,
  Editor,
  getFrontMatterInfo,
  moment as moment_,
  parseLinktext,
  stringifyYaml,
  TFile
} from 'obsidian';

import type { PluginSettingsComponent } from '../settings/plugin-settings-component.ts';
import type { BuildOperationNoticeContentParams } from '../ui/operation-notices.ts';
import type {
  ExtractFrontmatterResult,
  Frontmatter
} from './frontmatter-merge.ts';

import { parseMarkdownHeadingDocument } from '../headings/markdown-heading-document.ts';
import { demoteHeadings } from '../merge/folder-into-file/folder-headings.ts';
import { recordRecentTarget } from '../recency/recent-targets.ts';
import {
  Action,
  CommandCategory,
  FrontmatterMergeStrategy
} from '../settings/plugin-settings.ts';
import { buildExtractedSubpathPredicate } from '../split/extracted-link-targets.ts';
import { resolveTemplateTokens } from '../templates/template-tokens.ts';
import { recordPendingTemplaterCursor } from '../templates/templater/templater-cursor.ts';
import { buildOperationNoticeContent } from '../ui/operation-notices.ts';
import {
  getFootnoteIds,
  renameFootnoteIds
} from './footnote-ids.ts';
import {
  extractFrontmatter,
  mergeRecursively
} from './frontmatter-merge.ts';
import { InsertMode } from './insert-mode.ts';

export function getInsertModeFromEvent($event: KeyboardEvent | MouseEvent): InsertMode {
  return $event.shiftKey ? InsertMode.Prepend : InsertMode.Append;
}

/**
 * Resolves the offset at which {@link InsertMode} inserts content into the given note content: the end
 * of the note for {@link InsertMode.Append} (bottom), or just after any frontmatter for
 * {@link InsertMode.Prepend} (top).
 *
 * @param content - The note content to resolve the offset in.
 * @param insertMode - Whether to insert at the top (prepend) or bottom (append).
 * @returns The insert offset.
 */
export function resolveInsertOffset(content: string, insertMode: InsertMode): number {
  return insertMode === InsertMode.Prepend ? getFrontMatterInfo(content).contentStart : content.length;
}

const moment = extractDefaultExportInterop(moment_);

export interface ComposerBaseConstructorParamsBase {
  readonly app: App;
  readonly frontmatterMergeStrategy?: FrontmatterMergeStrategy;

  /**
   * How many levels to demote the inserted note's own headings by, so they nest under whatever the
   * caller wrote above them. Set by the folder merge to the note's folder depth, so a note pulled out of
   * `Docs/api/v2` lands under the `## v2` heading that folder became (issue #160). Defaults to `0` (no
   * demotion), which is every other flow.
   */
  readonly headingLevelShift?: number;

  readonly insertMode?: InsertMode;

  /**
   * When set, the content is inserted by replacing this unique token in the target note (placed at the
   * paste cursor) instead of being appended/prepended. Used by the move (mark → move here) flow.
   */
  readonly insertToken?: string | undefined;
  readonly isNewTargetFile: boolean;
  readonly pluginNoticeComponent: PluginNoticeComponent;

  readonly pluginSettingsComponent: PluginSettingsComponent;
  readonly resourceLockComponent: ResourceLockComponent;
  readonly shouldFixFootnotes?: boolean;
  readonly shouldMergeHeadings?: boolean;

  /**
   * When `true`, the operation proceeds even if the target path is excluded/ignored in the plugin
   * settings (the {@link ComposerBase.checkTargetFileIgnored} guard is skipped). Set by the folder-merge
   * flow when the `Should always merge excluded items` setting is on, so an excluded item is fully merged
   * rather than left as an empty moved file. Defaults to `false`.
   */
  readonly shouldMergeIgnoredTarget?: boolean;
  readonly shouldShowNotice?: boolean;
  readonly sourceFile: TFile;
  readonly targetFile: TFile;

  /**
   * An outer transaction to run this operation's mutations against (e.g. a folder merge spanning many
   * files). When provided, {@link runLockedTransaction} reuses it and does NOT lock,
   * commit, or roll back — the outer owner does. When omitted, the operation owns its own transaction.
   */
  readonly vaultTransaction?: VaultTransaction;
}

export interface ComposerBaseFixBacklinksParams {
  readonly backlinksToFix: Map<string, string[]>;
  readonly updatedFilePaths: Set<string>;
  readonly updatedLinks: Set<string>;
}

export interface ComposerBaseUpdateEditorSelectionsParams {
  // eslint-disable-next-line typescript-dev-toolkit/no-unused-params-members -- Shared hook params type; the overriding subclass reads these members, the base no-op does not.
  readonly sourceCache: CachedMetadata | null;
  // eslint-disable-next-line typescript-dev-toolkit/no-unused-params-members -- Shared hook params type; the overriding subclass reads these members, the base no-op does not.
  readonly sourceFootnoteIdsToRemove: Set<string>;
  // eslint-disable-next-line typescript-dev-toolkit/no-unused-params-members -- Shared hook params type; the overriding subclass reads these members, the base no-op does not.
  readonly sourceFootnoteIdsToRestore: Set<string>;
}

/**
 * A heading's section as a range of editor positions, with the heading's text.
 *
 * Obsidian's own `HeadingInfo` holds character offsets instead, so it does not fit here.
 */
export interface HeadingSelection {
  readonly end: EditorPosition;
  readonly heading: string;
  readonly start: EditorPosition;
}

export interface Selection {
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Selection offsets are adjusted as the source content is rewritten.
  endOffset: number;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Selection offsets are adjusted as the source content is rewritten.
  startOffset: number;
}

interface ComposerBaseConstructorParams extends ComposerBaseConstructorParamsBase {
  readonly shouldIncludeFrontmatter: boolean;
}

interface ComposerBaseInsertContentParams {
  readonly contentToInsert: string;
  readonly existingContent: string;
}

interface ComposerBaseInsertIntoTargetFileParams {
  readonly contentToInsert: string;

  /**
   * Whether the content is a frontmatter block and nothing else — a selection taken entirely from the
   * source note's own frontmatter (issue #183). Then there is no body to write: the template is not applied
   * (`{{content}}` would resolve to nothing, leaving only the template's own padding behind) and
   * {@link ComposerBase.insertIntoTargetFileImpl} is skipped, so only the frontmatter merge runs.
   *
   * @default `false`
   */
  readonly isFrontmatterOnlyExtract?: boolean;

  /**
   * Properties written by an integration before composition, which every merge strategy must retain.
   * Applied in the same frontmatter write so listeners never observe the transferred keys removed.
   */
  readonly preservedFrontmatter?: Frontmatter;
  readonly vaultTransaction: VaultTransaction;
}

interface ComposerBaseMergeFrontmatterParams {
  readonly newFrontmatter: Frontmatter;
  readonly originalFrontmatter: Frontmatter;
}

interface ComposerBaseUpdateTargetFootnoteIdRenameMapParams {
  readonly existingTargetIds: Set<string>;
  readonly sourceFootnoteId: string;
  readonly targetFootnoteIdRenameMap: Map<string, string>;
}

interface FileMtimes {
  readonly sourceMtime: number;
  readonly targetMtime: number;
}

interface GetEnclosingHeadingLineParams {
  readonly app: App;
  readonly cursorLine: number;
  readonly file: TFile;
}

interface GetSelectionUnderHeadingParams {
  readonly app: App;
  readonly editor: Editor;
  readonly file: TFile;
  readonly lineNumber: number;
}

export abstract class ComposerBase {
  protected readonly abortController = new AbortController();
  protected readonly app: App;
  /**
   * The outer transaction injected by a spanning operation (e.g. a folder merge), or `null` when this
   * operation owns its own transaction via {@link runLockedTransaction}.
   */
  protected readonly injectedVaultTransaction: null | VaultTransaction;

  /**
   * The exact content string this operation wrote into the target note, captured by
   * {@link insertContent} so the target can afterwards be scrolled to the inserted region rather than to
   * its top — the cursor a move flow leaves behind (issue #144), and where the completion notice's
   * destination link lands (issue #232).
   *
   * Recorded on BOTH insert paths: the token replacement of a move, and the ordinary append/prepend of an
   * extract/merge. It used to be the token path only, back when the move flow was the only thing that
   * needed to find its own output.
   *
   * Stays `null` only when nothing was inserted yet.
   */
  protected insertedContent: null | string = null;

  /**
   * Where {@link insertedContent} starts in the target note's content, captured by {@link insertContent}.
   *
   * Searching the target for `insertedContent` finds its FIRST occurrence, which is the inserted text only
   * when nothing identical precedes it — so moving `test` to the BOTTOM of a note that already said
   * `This is a test` landed the cursor on that earlier copy, while the same move to the top looked
   * correct (issue #175). The offset pins the region exactly: the token is unique, and the append/prepend
   * path knows the offset it spliced at.
   *
   * Stays `null` when the content was written by a route that cannot name one offset — the heading-aware
   * merge, which interleaves the inserted note under matching headings. Then only the string search
   * applies.
   */
  protected insertedContentOffset: null | number = null;

  protected readonly insertMode: InsertMode;

  /**
   * When set, {@link insertContent} inserts by replacing this token in the target note (see
   * {@link ComposerBaseConstructorParamsBase.insertToken}); `null` for the append/prepend flow. Not
   * `readonly`: {@link MergeComposer} places a token only once it is inside its transaction, where it replaces
   * the source's residual link in the target (merge at the link).
   */
  protected insertToken: null | string;
  protected readonly isNewTargetFile: boolean;

  protected readonly pluginNoticeComponent: PluginNoticeComponent;
  protected readonly pluginSettingsComponent: PluginSettingsComponent;
  protected readonly resourceLockComponent: ResourceLockComponent;

  /**
   * Whether a brand-new (empty) target file should keep the merged-in source `title`. A merge relocates
   * the entire source note, so a fresh note created to receive it should keep the source's title; a split
   * carves a fragment into a new file whose title is governed by `frontmatterTitleMode`, so it must not
   * inherit. Defaults to the drop behavior; {@link MergeComposer} overrides it.
   */
  protected readonly shouldKeepSourceTitleForNewTargetFile: boolean = false;
  protected readonly shouldMergeHeadings: boolean;
  protected readonly shouldShowNotice: boolean;

  /**
   * Whether line breaks around content inserted at {@link insertToken} are dropped. A merge at the source's
   * link puts the note on the link's own line, which already separates it from what surrounds it, so the
   * blank lines a `Merge template` pads the content with would only add gaps.
   */
  protected shouldTrimLineBreaksAtInsertToken = false;
  protected readonly sourceFile: TFile;
  protected readonly targetFile: TFile;

  private frontmatterMergeStrategy: FrontmatterMergeStrategy;

  private readonly headingLevelShift: number;

  private readonly shouldFixFootnotes: boolean;
  private readonly shouldIncludeFrontmatter: boolean;

  private readonly shouldMergeIgnoredTarget: boolean;

  public constructor(params: ComposerBaseConstructorParams) {
    this.app = params.app;
    this.resourceLockComponent = params.resourceLockComponent;
    this.pluginNoticeComponent = params.pluginNoticeComponent;
    this.pluginSettingsComponent = params.pluginSettingsComponent;
    this.injectedVaultTransaction = params.vaultTransaction ?? null;

    this.headingLevelShift = params.headingLevelShift ?? 0;
    this.insertMode = params.insertMode ?? InsertMode.Append;
    this.insertToken = params.insertToken ?? null;
    this.sourceFile = params.sourceFile;
    this.shouldIncludeFrontmatter = params.shouldIncludeFrontmatter;
    this.shouldFixFootnotes = params.shouldFixFootnotes ?? params.pluginSettingsComponent.settings.shouldFixFootnotesByDefault;
    this.shouldMergeHeadings = params.shouldMergeHeadings ?? params.pluginSettingsComponent.settings.shouldMergeHeadingsByDefault;
    this.frontmatterMergeStrategy = params.frontmatterMergeStrategy ?? params.pluginSettingsComponent.settings.defaultFrontmatterMergeStrategy;
    this.shouldShowNotice = params.shouldShowNotice ?? true;
    this.shouldMergeIgnoredTarget = params.shouldMergeIgnoredTarget ?? false;
    this.targetFile = params.targetFile;
    this.isNewTargetFile = params.isNewTargetFile;
  }

  /**
   * Builds the content of the notice reporting the finished operation (issue #182) — the same shape as
   * {@link buildProgressContent} in the past tense, closed by a period instead of the loading indicator.
   *
   * @param verb - The past-tense verb describing the operation, e.g. `Split` or `Merged`.
   * @param shouldLinkSource - Whether the source note still exists and can be linked. A merge trashes it,
   * and an unresolved note link CREATES the note when clicked.
   * @returns A {@link Promise} resolving to the notice content fragment.
   */
  protected buildCompletionContent(verb: string, shouldLinkSource: boolean): Promise<DocumentFragment> {
    return buildOperationNoticeContent(normalizeOptionalProperties<BuildOperationNoticeContentParams>({
      app: this.app,
      onTargetLinkClick: this.getTargetLinkClickAction() ?? undefined,
      pluginSettingsComponent: this.pluginSettingsComponent,
      shouldLinkSource,
      sourcePathOrAbstractFile: this.sourceFile.path,
      targetPathOrAbstractFile: this.targetFile.path,
      verb: `${verb} note`
    }));
  }

  /**
   * Builds the predicate answering whether a link to a subpath of the source note follows the content this
   * operation moves (issue #291). Read off the source note's cache as it stands BEFORE the operation, which
   * is what the captured selections describe.
   *
   * @returns The predicate.
   */
  protected async buildExtractedSubpathPredicate(): Promise<(subpath: string) => boolean> {
    return buildExtractedSubpathPredicate({
      cache: this.app.metadataCache.getFileCache(this.sourceFile),
      isWholeNoteMoved: this.prepareBacklinkSubpaths().has(''),
      ranges: await this.getSelections()
    });
  }

  /**
   * Builds the progress notice content describing the operation from the source note to the target
   * note, with clickable links to both and a loading indicator. Passed to
   * {@link PluginNoticeComponent.showNoticeAfterDelay}, which keeps the links clickable without
   * dismissing the notice.
   *
   * @param verb - The progressive verb describing the operation, e.g. `Splitting` or `Merging`.
   * @returns A {@link Promise} resolving to the notice content fragment.
   */
  protected buildProgressContent(verb: string): Promise<DocumentFragment> {
    return buildOperationNoticeContent({
      app: this.app,
      isLoading: true,
      pluginSettingsComponent: this.pluginSettingsComponent,
      sourcePathOrAbstractFile: this.sourceFile.path,
      targetPathOrAbstractFile: this.targetFile.path,
      verb: `${verb} note`
    });
  }

  /**
   * Captures the current modification times of the source and target notes so a later
   * {@link checkFilesUnchanged} call can detect external edits made during the operation.
   *
   * @returns The captured modification times.
   */
  protected captureFileMtimes(): FileMtimes {
    return {
      sourceMtime: this.sourceFile.stat.mtime,
      targetMtime: this.targetFile.stat.mtime
    };
  }

  /**
   * Checks whether the source and target notes are still unchanged since {@link captureFileMtimes}.
   * If either was modified (e.g. externally, or by sync) the operation is refused and a notice is
   * shown, guarding against clobbering external edits.
   *
   * @param mtimes - The modification times captured at the start of the operation.
   * @returns `true` if both notes are unchanged, `false` if the operation should be aborted.
   */
  protected async checkFilesUnchanged(mtimes: FileMtimes): Promise<boolean> {
    if (this.sourceFile.stat.mtime === mtimes.sourceMtime && this.targetFile.stat.mtime === mtimes.targetMtime) {
      return true;
    }

    this.pluginNoticeComponent.showNotice(
      await createFragmentAsync(async (f) => {
        f.appendText('Aborted because ');
        f.append(await renderInternalLink({ app: this.app, pathOrAbstractFile: this.sourceFile.path }));
        f.appendText(' or ');
        f.append(await renderInternalLink({ app: this.app, pathOrAbstractFile: this.targetFile.path }));
        f.appendText(' was modified during the operation.');
      })
    );
    return false;
  }

  protected async checkTargetFileIgnored(action: Action): Promise<boolean> {
    if (!this.shouldMergeIgnoredTarget && this.isPathIgnored(this.targetFile.path, action)) {
      this.pluginNoticeComponent.showNotice(
        await createFragmentAsync(async (f) => {
          f.appendText(`You cannot ${action} into `);
          f.append(await renderInternalLink({ app: this.app, pathOrAbstractFile: this.targetFile.path }));
          f.appendText(' because this path is not allowed in the plugin settings.');
        })
      );
      return false;
    }
    return true;
  }

  /**
   * Moves the block metadata that describes the extracted content into the content's frontmatter (discussion
   * #319). Only {@link SplitComposer} does, and only when asked to.
   *
   * @param content - The content to insert, frontmatter included.
   * @returns The content, converted or as it was.
   */
  // eslint-disable-next-line @typescript-eslint/require-await -- The override in SplitComposer reads the plugin registry.
  protected async convertBlockMetadataToFrontmatter(content: string): Promise<string> {
    return content;
  }

  /**
   * Moves the source's properties out of the content's frontmatter into a block metadata code block in its body
   * (discussion #318). Only {@link MergeComposer} does, and only when asked to.
   *
   * @param _content - The content to insert, links already fixed for the target, frontmatter included.
   * @returns The content with the properties in a code block and no frontmatter, or `null` to merge the
   *   properties as frontmatter as usual.
   */
  // eslint-disable-next-line @typescript-eslint/require-await -- The override in MergeComposer reads the vault.
  protected async convertSourceFrontmatterToBlockMetadata(_content: string): Promise<null | string> {
    return null;
  }

  /* v8 ignore start -- fixBacklinks contains defensive ?? on Map.get() results. */
  protected async fixBacklinks(params: ComposerBaseFixBacklinksParams): Promise<void> {
    const { backlinksToFix, updatedFilePaths, updatedLinks } = params;
    for (const backlinkPath of backlinksToFix.keys()) {
      // A folder merge relocates each merged note through the transaction staging folder, and the metadata
      // cache can still report such a note as a backlink source after it is gone. Editing links in a file
      // that no longer exists throws and aborts (and rolls back) the whole merge, so skip vanished sources.
      // The source note's links to itself are not backlinks to fix on disk either: its content is being
      // rewritten through the editor in the same operation, which would overwrite a write made here
      // (issue #291).
      if (!this.app.vault.getFileByPath(backlinkPath) || backlinkPath === this.sourceFile.path) {
        continue;
      }

      const linkJsons = backlinksToFix.get(backlinkPath) ?? [];
      let linkIndex = 0;
      await editReferences({
        abortSignal: this.abortController.signal,
        app: this.app,
        pathOrFile: backlinkPath,
        pluginNoticeComponent: this.pluginNoticeComponent,
        referenceConverter: (reference) => {
          linkIndex++;
          if (!linkJsons.includes(JSON.stringify(reference))) {
            return;
          }

          updatedFilePaths.add(backlinkPath);
          updatedLinks.add(`${backlinkPath}//${String(linkIndex)}`);

          return updateLink({
            app: this.app,
            newSourcePathOrFile: backlinkPath,
            newTargetPathOrFile: this.targetFile,
            oldTargetPathOrFile: this.sourceFile,
            reference,
            shouldUpdateFileNameAlias: true
          });
        },
        resourceLockComponent: this.resourceLockComponent
      });
    }
  }

  protected abstract getSelections(): Promise<Selection[]>;

  /**
   * What clicking the DESTINATION link of this operation's completion notice should do on top of opening
   * the note (issue #232).
   *
   * `undefined` — the base answer — leaves the link behaving exactly as it always has: Obsidian opens the
   * destination, and {@link buildOperationNoticeContent} reveals it in the file explorer. {@link SplitComposer}
   * overrides it to additionally land the user on the content that was just extracted, which is the whole
   * point of the issue; a merge relocates the source note WHOLE, so "where did it go" is answered by opening
   * the note and there is nothing narrower to jump to.
   *
   * @returns The extra click action, or `null` for none.
   */
  protected getTargetLinkClickAction(): (() => Promise<void>) | null {
    return null;
  }

  protected abstract getTemplate(): string;

  protected async insertIntoTargetFile(params: ComposerBaseInsertIntoTargetFileParams): Promise<void> {
    const { vaultTransaction } = params;
    const isFrontmatterOnlyExtract = params.isFrontmatterOnlyExtract ?? false;
    let targetContentToInsert = await this.includeFrontmatter(params.contentToInsert);
    // Before the links are fixed, so a link in a block metadata property is rewritten for the target once it is a
    // frontmatter property, which the link rewriting reaches while a code block is not (discussion #319).
    targetContentToInsert = await this.convertBlockMetadataToFrontmatter(targetContentToInsert);
    targetContentToInsert = await this.fixFootnotes(targetContentToInsert);
    targetContentToInsert = await this.fixLinks(targetContentToInsert);
    // After the links are fixed, so a link in a property is already rewritten for the target when it moves into
    // a block metadata code block, where the link rewriting no longer reaches it (discussion #318).
    const convertedContent = await this.convertSourceFrontmatterToBlockMetadata(targetContentToInsert);
    const isSourceFrontmatterConverted = convertedContent !== null;
    if (isSourceFrontmatterConverted) {
      targetContentToInsert = convertedContent;
    }
    const backlinksToFix = await this.prepareBacklinksToFix();

    const originalFrontmatter = await getFrontmatterSafe<Frontmatter>(this.app, this.targetFile);

    if (this.isNewTargetFile) {
      this.frontmatterMergeStrategy = FrontmatterMergeStrategy.MergeAndPreferNewValues;
    }

    const { content: newContent, frontmatter: newFrontmatter } = this.extractFrontmatter(targetContentToInsert);
    let templateFrontmatter: Frontmatter = {};

    if (isFrontmatterOnlyExtract) {
      // The properties below are written by `processFrontMatter`, which the transaction does not see. The body
      // write is what records the target's restore point everywhere else, so an identity write records it here,
      // or a rolled-back frontmatter-only extract would keep the merged properties.
      await vaultTransaction.process(this.targetFile, (content) => content);
    } else {
      // Demote BEFORE the template is applied, so only the note's own outline moves: any heading the
      // template itself contributes was written at the level the user wanted it at.
      targetContentToInsert = this.applyTemplate(demoteHeadings(newContent, this.headingLevelShift));
      const templateExtraction = this.extractFrontmatter(targetContentToInsert);
      templateFrontmatter = templateExtraction.frontmatter;

      await this.insertIntoTargetFileImpl(templateExtraction.content, vaultTransaction);
    }

    if (this.frontmatterMergeStrategy !== FrontmatterMergeStrategy.KeepOriginalFrontmatter) {
      const originalTitle = originalFrontmatter.title;
      // Converted source properties went into the body, so the strategy has nothing of the source's to merge, and
      // must not run on an empty set either: `Replace with new properties` would empty the target's.
      let mergedFrontmatter = isSourceFrontmatterConverted
        ? { ...originalFrontmatter }
        : this.mergeFrontmatter({ newFrontmatter, originalFrontmatter });
      if (Object.keys(templateFrontmatter).length > 0) {
        mergedFrontmatter = this.mergeFrontmatter({ newFrontmatter: templateFrontmatter, originalFrontmatter: mergedFrontmatter });
      }
      if (originalTitle === undefined) {
        // The target note has no `title`. For a brand-new (empty) target file, the operation decides via
        // `shouldKeepSourceTitleForNewTargetFile` (a merge relocates the whole source note, so it keeps
        // the source title; a split's new-file title is governed by `frontmatterTitleMode` instead). For
        // an existing target that has no title, the `shouldUseSourceTitleWhenTargetHasNoTitle` governs.
        // Otherwise the merged-in source title is discarded.
        // A frontmatter-only extract always keeps it: the rule above exists because a merge/split carries
        // the whole source frontmatter INCIDENTALLY, while here the user pointed at that very property, so
        // dropping it would silently lose exactly what was asked for.
        const shouldKeepSourceTitle = isFrontmatterOnlyExtract || (this.isNewTargetFile
          ? this.shouldKeepSourceTitleForNewTargetFile
          : this.pluginSettingsComponent.settings.shouldUseSourceTitleWhenTargetHasNoTitle);
        if (!shouldKeepSourceTitle) {
          delete mergedFrontmatter.title;
        }
      } else {
        mergedFrontmatter.title = originalTitle;
      }
      // Issue #276: the rule above is about a title carried in INCIDENTALLY from the source. A `title` the
      // template writes was put there on purpose for the note being created, so on a brand-new target it
      // beats both the source's and the `frontmatterTitleMode` one the plugin itself just wrote. An existing
      // target keeps its own, or a merge template carrying a title would rename every note merged into.
      if (this.isNewTargetFile && templateFrontmatter.title !== undefined) {
        mergedFrontmatter.title = templateFrontmatter.title;
      }
      Object.assign(mergedFrontmatter, params.preservedFrontmatter);
      await this.app.fileManager.processFrontMatter(this.targetFile, (frontmatter: Frontmatter) => {
        for (const key of Object.keys(frontmatter)) {
          // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- We need to empty the object.
          delete frontmatter[key];
        }
        Object.assign(frontmatter, mergedFrontmatter);
      });
    }

    const updatedFilePaths = new Set<string>();
    const updatedLinks = new Set<string>();
    await this.fixBacklinks({ backlinksToFix, updatedFilePaths, updatedLinks });
    if (updatedLinks.size > 0) {
      this.pluginNoticeComponent.showNotice(`Updated ${String(updatedLinks.size)} links in ${String(updatedFilePaths.size)} files.`);
    }

    if (!this.pluginSettingsComponent.settings.shouldRunTemplaterOnDestinationFile) {
      return;
    }

    const templaterPlugin = resolveTemplaterPluginApi(this.app);
    if (!templaterPlugin) {
      if (this.shouldShowNotice) {
        this.pluginNoticeComponent.showNotice(createFragment((f) => {
          f.appendText('You have enabled setting ');
          appendCodeBlock(f, 'Should run templater on destination file');
          f.appendText(', but ');
          appendCodeBlock(f, 'Templater');
          f.appendText(' plugin is not installed.');
        }));
      }
      return;
    }
    const isActiveFile = this.app.workspace.getActiveFile() === this.targetFile;
    await templaterPlugin.templater.overwrite_file_commands(this.targetFile, isActiveFile);
    // Issue #301: `Templater` consumes a `tp.file.cursor()` marker only in the active note, and this one is
    // usually not open yet, so the marker would stay behind as raw text. It is consumed when the note opens.
    await recordPendingTemplaterCursor(this.app, this.targetFile);
  }

  /* v8 ignore stop */

  protected abstract prepareBacklinkSubpaths(): Set<string>;

  /**
   * Records the target note as a recently used target once the operation has actually landed, so the next
   * picker offers it — and its folder — first (issue #206).
   *
   * A composer running inside an INJECTED transaction records nothing: it is one step of a batch (a folder
   * merge, a merge into a single file, a recursive split) whose outer transaction can still roll back, and
   * recording a target the batch then undoes is exactly the "cancelled operations must not count" case. The
   * batch's own runner records once for the whole run instead.
   */
  protected recordTargetFileAsRecent(): void {
    if (this.injectedVaultTransaction) {
      return;
    }
    recordRecentTarget(this.targetFile);
  }

  protected updateEditorSelections(_params: ComposerBaseUpdateEditorSelectionsParams): void {
    noop();
  }

  private applyTemplate(targetContentToInsert: string): string {
    return resolveTemplateTokens({
      content: targetContentToInsert,
      // What `{{safeFolderName}}` / `{{index}}` read the target's folder number back through (issue #227).
      // The target note is where it is going to stay by now, so its own parent is the folder those tokens
      // name and no override is needed.
      folderNameTemplate: this.pluginSettingsComponent.settings.reorderedFolderNameTemplate,
      sourceFile: this.sourceFile,
      targetFile: this.targetFile,
      template: this.getTemplate()
    });
  }

  /* v8 ignore start -- canIncludeFrontmatter contains defensive ?? on cache/frontmatter reads. */

  private async canIncludeFrontmatter(): Promise<boolean> {
    const sourceCache = await getCacheSafe(this.app, this.sourceFile);

    if (!sourceCache?.frontmatterPosition) {
      return false;
    }

    const selections = await this.getSelections();

    const [firstSelection] = selections;
    return firstSelection !== undefined && firstSelection.startOffset >= sourceCache.frontmatterPosition.end.offset;
  }

  private extractFrontmatter($string: string): ExtractFrontmatterResult {
    if (this.frontmatterMergeStrategy === FrontmatterMergeStrategy.KeepOriginalFrontmatter) {
      return {
        content: $string,
        frontmatter: {}
      };
    }

    return extractFrontmatter($string);
  }

  /* v8 ignore stop */

  /* v8 ignore start -- fixFootnotes contains many defensive ?? and ?. on regex groups and cache properties. */
  private async fixFootnotes(targetContentToInsert: string): Promise<string> {
    if (!this.shouldFixFootnotes) {
      return targetContentToInsert;
    }

    const sourceCache = await getCacheSafe(this.app, this.sourceFile);
    const sourceContent = await this.app.vault.cachedRead(this.sourceFile);
    // Only the target's real footnotes count as taken: a `[^1]` in its code is text and claims no id.
    const existingTargetIds = getFootnoteIds(await getCacheSafe(this.app, this.targetFile));

    const selections = await this.getSelections();

    const sourceFootnoteIdsToCopy = new Set<string>();
    const sourceFootnoteIdsToKeep = new Set<string>();
    const sourceFootnoteIdsToRestore = new Set<string>();
    const sourceFootnoteIdsToRemove = new Set<string>();
    const targetFootnoteIdRenameMap = new Map<string, string>();

    for (const sourceFootnoteRef of sourceCache?.footnoteRefs ?? []) {
      if (this.isSelected(sourceFootnoteRef.position, selections)) {
        this.updateTargetFootnoteIdRenameMap({ existingTargetIds, sourceFootnoteId: sourceFootnoteRef.id, targetFootnoteIdRenameMap });
        sourceFootnoteIdsToCopy.add(sourceFootnoteRef.id);
      } else {
        sourceFootnoteIdsToKeep.add(sourceFootnoteRef.id);
      }
    }

    for (const sourceFootnote of sourceCache?.footnotes ?? []) {
      const sourceFootnoteContent = `\n${sourceContent.slice(sourceFootnote.position.start.offset, sourceFootnote.position.end.offset)}`;

      if (this.isSelected(sourceFootnote.position, selections)) {
        this.updateTargetFootnoteIdRenameMap({ existingTargetIds, sourceFootnoteId: sourceFootnote.id, targetFootnoteIdRenameMap });
        if (sourceFootnoteIdsToKeep.has(sourceFootnote.id)) {
          sourceFootnoteIdsToRestore.add(sourceFootnote.id);
        }
      } else if (sourceFootnoteIdsToCopy.has(sourceFootnote.id)) {
        targetContentToInsert += sourceFootnoteContent;
      }

      if (sourceFootnoteIdsToCopy.has(sourceFootnote.id) && !sourceFootnoteIdsToKeep.has(sourceFootnote.id)) {
        sourceFootnoteIdsToRemove.add(sourceFootnote.id);
      }
    }

    // Renamed at the offsets the parser reports, so a `[^id]` in code, math or a comment keeps its text.
    targetContentToInsert = await renameFootnoteIds({ app: this.app, content: targetContentToInsert, renameMap: targetFootnoteIdRenameMap });

    this.updateEditorSelections({ sourceCache, sourceFootnoteIdsToRemove, sourceFootnoteIdsToRestore });

    return targetContentToInsert;
  }

  /**
   * Rewrites the links in the content being moved so they keep resolving from the target note.
   *
   * A link to a heading or block of the source note that is moved ALONG WITH it travels with it (issue
   * #291): a same-note `[[#X]]` is left exactly as written, since `X` lands in the same note it does, and a
   * link naming the source note is pointed at the target. Resolving it against the source instead — what
   * every other link gets — would aim it at the note `X` is leaving, which is how a recursive split used to
   * leave every heading-to-heading link of a note dangling.
   *
   * @param targetContentToInsert - The content being moved.
   * @returns The content with its links rewritten.
   */
  private async fixLinks(targetContentToInsert: string): Promise<string> {
    const isExtractedSubpath = await this.buildExtractedSubpathPredicate();
    return await editReferencesInContent({
      app: this.app,
      content: targetContentToInsert,
      referenceConverter: (reference) => {
        const { linkPath, subpath } = splitSubpath(reference.link);
        const linkedFile = extractReferenceFile({ app: this.app, reference, sourcePathOrFile: this.sourceFile });
        if (linkedFile === this.sourceFile && isExtractedSubpath(subpath)) {
          if (linkPath === '') {
            return;
          }

          return updateLink({
            app: this.app,
            newSourcePathOrFile: this.targetFile,
            newTargetPathOrFile: this.targetFile,
            oldSourcePathOrFile: this.sourceFile,
            oldTargetPathOrFile: this.sourceFile,
            reference
          });
        }

        return convertLink({
          app: this.app,
          newSourcePathOrFile: this.targetFile,
          oldSourcePathOrFile: this.sourceFile,
          reference
        });
      }
    });
  }

  /* v8 ignore stop */

  private async includeFrontmatter(targetContentToInsert: string): Promise<string> {
    if (!this.shouldIncludeFrontmatter || !await this.canIncludeFrontmatter()) {
      return targetContentToInsert;
    }

    const sourceCache = await getCacheSafe(this.app, this.sourceFile);
    /* v8 ignore start -- defensive ?? on sourceCache?.frontmatter. */
    return `---\n${stringifyYaml(sourceCache?.frontmatter ?? {})}---\n${targetContentToInsert}`;
    /* v8 ignore stop */
  }

  /**
   * Replicates `FileManager.insertIntoFile`'s frontmatter-aware positioning so the insert can be routed
   * through a {@link VaultTransaction} (which must own the write to reverse it). Append adds the content
   * at the end; prepend inserts it right after any frontmatter.
   *
   * @param params - The parameters.
   * @returns The resulting content.
   */
  private insertContent(params: ComposerBaseInsertContentParams): string {
    const { existingContent } = params;
    let { contentToInsert } = params;
    if (this.insertToken !== null) {
      if (this.shouldTrimLineBreaksAtInsertToken) {
        contentToInsert = contentToInsert.replace(/^(?:\r?\n)+/, '').replace(/(?:\r?\n)+$/, '');
      }
      // Move (mark → move here) flow: drop the content at the token placed at the paste cursor.
      // Remember the inserted string AND the offset it lands at, so the move flow can select exactly
      // the moved region afterwards rather than the first string that happens to look like it
      // (issue #175). The replacement is a function so a `$&`/`$'` sequence inside the moved text is
      // inserted literally instead of being expanded as a replacement pattern.
      this.insertedContent = contentToInsert;
      this.insertedContentOffset = existingContent.indexOf(this.insertToken);
      return existingContent.replace(this.insertToken, () => contentToInsert);
    }
    const offset = resolveInsertOffset(existingContent, this.insertMode);
    // The ordinary extract/merge append (or prepend) knows its own splice point exactly, so it records the
    // same pair the move flow does — that is what lets the completion notice's destination link land on
    // the extracted content instead of at the top of the note (issue #232).
    this.insertedContent = contentToInsert;
    this.insertedContentOffset = offset;
    return `${existingContent.slice(0, offset)}${contentToInsert}${existingContent.slice(offset)}`;
  }

  private async insertIntoTargetFileImpl(targetContentToInsert: string, vaultTransaction: VaultTransaction): Promise<void> {
    if (targetContentToInsert.startsWith('---\n')) {
      targetContentToInsert = `\n${targetContentToInsert}`;
    }
    if (!this.shouldMergeHeadings || this.insertToken !== null) {
      // Route the write through the transaction (which captures the old content and registers the
      // restore) so a merge/split can be rolled back. This replicates FileManager.insertIntoFile's
      // frontmatter-aware positioning in insertContent rather than calling it directly, because the
      // transaction must own the write to be able to reverse it. The move (insertToken) flow always
      // takes this path — it is a positional insert at the token, not a heading merge.
      await vaultTransaction.process(this.targetFile, (targetFileContent) => this.insertContent({ contentToInsert: targetContentToInsert, existingContent: targetFileContent }));
      return;
    }

    // The heading-aware merge interleaves the inserted note under whichever headings the target already
    // has, so there is no single splice offset to record — only the string, which the locator falls back
    // to searching for. The exact string will NOT be found (`wrapText` below trims each section and
    // re-applies the template around it), but its TRIMMED form still is whenever the note stayed one
    // block — which is the locator's documented last-resort fallback. A merge that really did split the
    // content across headings matches nothing and leaves the destination link opening the note at its
    // top, exactly as it did before issue #232.
    this.insertedContent = targetContentToInsert;
    this.insertedContentOffset = null;

    // VaultTransaction.process takes a synchronous content provider, but building the heading-merged
    // content is async (parseMarkdownHeadingDocument), so compute it first and apply it via modify,
    // which captures the old content for rollback exactly as process does.
    const targetFileContent = await this.app.vault.read(this.targetFile);
    const targetFileDocument = await parseMarkdownHeadingDocument(this.app, targetFileContent);
    const targetContentDocumentToInsert = await parseMarkdownHeadingDocument(this.app, targetContentToInsert);
    await targetContentDocumentToInsert.wrapText(this.wrapText.bind(this));
    const mergedDocument = targetFileDocument.mergeWith(targetContentDocumentToInsert, this.insertMode);
    await vaultTransaction.modify(this.targetFile, mergedDocument.toString());
  }

  /**
   * Whether a path is off-limits to the operation being run (issue #270).
   *
   * The per-category content filter needs to know WHICH command is asking, and the {@link Action} the
   * caller already passes answers it: this base class runs both halves, so the category is derived here
   * rather than plumbed through the constructor and every subclass that builds its params.
   *
   * @param path - The path to check.
   * @param action - The operation being run.
   * @returns Whether the path is ignored for that operation.
   */
  private isPathIgnored(path: string, action: Action): boolean {
    const commandCategory = action === Action.Merge ? CommandCategory.Merge : CommandCategory.SplitAndExtract;
    return this.pluginSettingsComponent.settings.isPathIgnored(path, commandCategory);
  }

  private isSelected(position: Pos, selections: Selection[]): boolean {
    return selections.some((selection) => isPositionInOffsetRange(position, selection));
  }

  private mergeFrontmatter(params: ComposerBaseMergeFrontmatterParams): Frontmatter {
    const { newFrontmatter, originalFrontmatter } = params;
    /* v8 ignore start -- KeepOriginalFrontmatter and default cases are unreachable from insertIntoTargetFile. */
    switch (this.frontmatterMergeStrategy) {
      case FrontmatterMergeStrategy.KeepOriginalFrontmatter: {
        return originalFrontmatter;
      }
      /* v8 ignore stop */
      case FrontmatterMergeStrategy.MergeAndPreferNewValues: {
        return mergeRecursively({ newObject: newFrontmatter, oldObject: originalFrontmatter });
      }
      case FrontmatterMergeStrategy.MergeAndPreferOriginalValues: {
        // Issue #187: the original frontmatter has to stay the object being merged INTO, otherwise the
        // destination note's property order is replaced by the incoming note's. Value preference is expressed
        // by the flag rather than by swapping the arguments.
        return mergeRecursively({ newObject: newFrontmatter, oldObject: originalFrontmatter, shouldPreferOldValues: true });
      }
      case FrontmatterMergeStrategy.PreserveBothOriginalAndNewFrontmatter: {
        let suffix = 0;
        let mergeKey: string;
        let fromKey: string;
        let mergeDateKey: string;
        const oldKeys = Object.keys(originalFrontmatter);
        const newKeys = Object.keys(newFrontmatter);
        do {
          const suffixString = suffix > 0 ? String(suffix) : '';
          mergeKey = `__merged${suffixString}`;
          fromKey = `__from${suffixString}`;
          mergeDateKey = `__mergeDate${suffixString}`;
          suffix++;
        } while (oldKeys.includes(mergeKey) || newKeys.includes(fromKey) || newKeys.includes(mergeDateKey));

        return {
          ...originalFrontmatter,
          [mergeKey]: {
            [fromKey]: this.sourceFile.path,
            [mergeDateKey]: moment().format(),
            ...newFrontmatter
          }
        };
      }
      case FrontmatterMergeStrategy.ReplaceWithNewFrontmatter: {
        return newFrontmatter;
      }
      /* v8 ignore start -- all valid enum values are handled above. */
      default: {
        throw new Error(`Invalid frontmatter merge strategy: ${this.frontmatterMergeStrategy as string}`);
      }
        /* v8 ignore stop */
    }
  }

  /* v8 ignore start -- prepareBacklinksToFix contains defensive ?? on Map.get() and cache properties. */
  private async prepareBacklinksToFix(): Promise<Map<string, string[]>> {
    const isExtractedSubpath = await this.buildExtractedSubpathPredicate();
    const backlinks = await getBacklinksForFileSafe({ app: this.app, pathOrFile: this.sourceFile });
    const backlinksToFix = new Map<string, string[]>();

    for (const backlinkPath of backlinks.keys()) {
      const links = backlinks.get(backlinkPath) ?? [];
      for (const link of links) {
        const { subpath } = parseLinktext(link.link);
        if (!isExtractedSubpath(subpath)) {
          continue;
        }

        let referenceJsons = backlinksToFix.get(backlinkPath);

        if (!referenceJsons) {
          referenceJsons = [];
          backlinksToFix.set(backlinkPath, referenceJsons);
        }

        referenceJsons.push(JSON.stringify(link));
      }
    }

    return backlinksToFix;
  }

  /* v8 ignore stop */

  private updateTargetFootnoteIdRenameMap(params: ComposerBaseUpdateTargetFootnoteIdRenameMapParams): void {
    const { existingTargetIds, sourceFootnoteId, targetFootnoteIdRenameMap } = params;
    if (targetFootnoteIdRenameMap.has(sourceFootnoteId)) {
      return;
    }

    if (!existingTargetIds.has(sourceFootnoteId)) {
      existingTargetIds.add(sourceFootnoteId);
      return;
    }

    let suffixNumber = 1;
    let newTargetFootnoteId = sourceFootnoteId;
    while (existingTargetIds.has(newTargetFootnoteId)) {
      newTargetFootnoteId = `${sourceFootnoteId}-${String(suffixNumber)}`;
      suffixNumber++;
    }

    targetFootnoteIdRenameMap.set(sourceFootnoteId, newTargetFootnoteId);
    existingTargetIds.add(newTargetFootnoteId);
  }

  /* v8 ignore start -- wrapText branches for empty/newline trimming are defensive. */
  private wrapText(text: string): string {
    const trimmedText = text.trim();
    if (!trimmedText) {
      // An empty section keeps its own line breaks, so a blank line between a heading and the
      // sub-heading under it survives the heading-aware merge (issue #311). Only the line breaks: other
      // whitespace on a blank line means nothing.
      return text.replaceAll(/[^\n]/g, '');
    }
    text = trimmedText;
    let wrappedText = this.applyTemplate(text);
    const frontmatterInfo = getFrontMatterInfo(wrappedText);
    wrappedText = wrappedText.slice(frontmatterInfo.contentStart);

    if (!wrappedText) {
      return '';
    }

    if (!wrappedText.endsWith('\n')) {
      wrappedText += '\n';
    }

    if (!wrappedText.startsWith('\n')) {
      wrappedText = `\n${wrappedText}`;
    }

    return wrappedText;
  }
  /* v8 ignore stop */
}

/**
 * Resolves the line number of the heading whose section contains the cursor.
 *
 * Returns the start line of the last heading at or above `cursorLine` (i.e. the nearest heading the
 * cursor is under), or `null` when the cursor is before the first heading / the note has none. This
 * lets `Extract this heading` work from anywhere inside a heading's body, not only on the heading line
 * itself (issue #143).
 */
export function getEnclosingHeadingLine(params: GetEnclosingHeadingLineParams): null | number {
  const { app, cursorLine, file } = params;
  const cache = app.metadataCache.getFileCache(file);
  if (!cache) {
    return null;
  }

  let enclosingHeadingLine: null | number = null;
  for (const heading of cache.headings ?? []) {
    if (heading.position.start.line > cursorLine) {
      break;
    }

    enclosingHeadingLine = heading.position.start.line;
  }

  return enclosingHeadingLine;
}

export function getSelectionUnderHeading(params: GetSelectionUnderHeadingParams): HeadingSelection | null {
  const { app, editor, file, lineNumber } = params;
  const cache = app.metadataCache.getFileCache(file);
  if (!cache) {
    return null;
  }

  let headingAtLineNumber = null;
  let headingLevelAtLineNumber = 0;
  let nextHeading = null;
  for (const heading of cache.headings ?? []) {
    if (headingAtLineNumber && heading.level <= headingLevelAtLineNumber) {
      nextHeading = heading;
      break;
    }

    if (headingAtLineNumber || heading.position.start.line !== lineNumber) {
      continue;
    }

    headingLevelAtLineNumber = heading.level;
    headingAtLineNumber = heading;
  }

  if (!headingAtLineNumber) {
    return null;
  }

  let headingEndLineNumber: number;
  if (nextHeading) {
    headingEndLineNumber = nextHeading.position.start.line - 1;
    while (!editor.getLine(headingEndLineNumber).trim() && headingEndLineNumber > lineNumber) {
      headingEndLineNumber--;
    }
  } else {
    headingEndLineNumber = editor.lineCount() - 1;
  }

  return {
    end: {
      ch: editor.getLine(headingEndLineNumber).length,
      line: headingEndLineNumber
    },
    heading: headingAtLineNumber.heading.trim(),
    start: {
      ch: 0,
      line: lineNumber
    }
  };
}
