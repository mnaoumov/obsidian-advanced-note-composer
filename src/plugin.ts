import { OpenBugReportCommandHandler } from '@mnaoumov/obsidian-lib/command-handlers/open-bug-report-command-handler';
import { OpenDemoVaultCommandHandler } from '@mnaoumov/obsidian-lib/command-handlers/open-demo-vault-command-handler';
import { UndoBulkOperationCommandHandler } from '@mnaoumov/obsidian-lib/command-handlers/undo-bulk-operation-command-handler';
import { BulkOperationCommitComponent } from '@mnaoumov/obsidian-lib/components/bulk-operation-commit-component';
import { PluginSettingsTabComponent } from '@mnaoumov/obsidian-lib/components/plugin-settings-tab-component';
import { TemplatesLanguageComponent } from '@mnaoumov/obsidian-lib/components/templates-language-component';
import { PluginDataHandler } from '@mnaoumov/obsidian-lib/data-handler';
import { PluginBase } from '@mnaoumov/obsidian-lib/plugin/plugin';
import { PluginEventSourceImpl } from '@mnaoumov/obsidian-lib/plugin/plugin-event-source';
import { invokeAsyncSafely } from '@mnaoumov/typescript-lib/async';

import type { Level } from './headings/markdown-heading-document.ts';

import { ExtractAttachmentIntoNoteEditorCommandHandler } from './attachments/extract-attachment-into-note-editor-command-handler.ts';
import { InlineAttachmentNoteCommandHandler } from './attachments/inline-attachment-note-command-handler.ts';
import { BulkRenameCommandHandler } from './bulk-rename/bulk-rename-command-handler.ts';
import { selectBulkRenameRequest } from './bulk-rename/bulk-rename-modal.ts';
import { InsertMode } from './composers/insert-mode.ts';
import { NoteComposerReplacementComponent } from './core-replacement/note-composer-replacement-component.ts';
import { CreateEmptyNoteAtCursorEditorCommandHandler } from './create/create-empty-note-at-cursor-editor-command-handler.ts';
import { CreateEmptyNoteInFolderCommandHandler } from './create/create-empty-note-in-folder-command-handler.ts';
import { CreateFolderWithNotesCommandHandler } from './create/folder-with-notes/create-folder-with-notes-command-handler.ts';
import { FlattenFolderCommandHandler } from './folders/flatten/flatten-folder-command-handler.ts';
import { MoveFolderCommandHandler } from './folders/move-folder-command-handler.ts';
import { RenameFolderCommandHandler } from './folders/rename-folder-command-handler.ts';
import { RenameHeadingEditorCommandHandler } from './headings/rename-heading-editor-command-handler.ts';
import { MergeFolderIntoFileCommandHandler } from './merge/folder-into-file/merge-folder-into-file-command-handler.ts';
import { MergeFolderCommandHandler } from './merge/folder/merge-folder-command-handler.ts';
import { MergeLinkedNotesCommandHandler } from './merge/linked-notes/merge-linked-notes-command-handler.ts';
import { MergeFileCommandHandler } from './merge/merge-file-command-handler.ts';
import { MoveMarkedSelectionUnderHeadingEditorCommandHandler } from './move-under-heading/move-marked-selection-under-heading-editor-command-handler.ts';
import { MoveSelectionUnderHeadingEditorCommandHandler } from './move-under-heading/move-selection-under-heading-editor-command-handler.ts';
import {
  clearRecentTargets,
  recordRecentVisit
} from './recency/recent-targets.ts';
import { createReleaseNotesComponent } from './release-notes-component.ts';
import { ReorderHeadingsEditorCommandHandler } from './reorder/headings/reorder-headings-editor-command-handler.ts';
import { ReorderChildFoldersCommandHandler } from './reorder/reorder-child-folders-command-handler.ts';
import { ReorderSiblingFoldersCommandHandler } from './reorder/reorder-sibling-folders-command-handler.ts';
import { CancelSelectionEditorCommandHandler } from './select/anchor/cancel-selection-editor-command-handler.ts';
import { EndSelectionEditorCommandHandler } from './select/anchor/end-selection-editor-command-handler.ts';
import { SelectionAnchorComponent } from './select/anchor/selection-anchor-component.ts';
import { StartSelectionEditorCommandHandler } from './select/anchor/start-selection-editor-command-handler.ts';
import { CopyLinkToThisFileEditorCommandHandler } from './select/copy-link/copy-link-to-this-file-editor-command-handler.ts';
import { CopyLinkToThisHeadingEditorCommandHandler } from './select/copy-link/copy-link-to-this-heading-editor-command-handler.ts';
import { SelectAfterCursorEditorCommandHandler } from './select/select-after-cursor-editor-command-handler.ts';
import { SelectBeforeCursorEditorCommandHandler } from './select/select-before-cursor-editor-command-handler.ts';
import { SelectBetweenHorizontalRulesEditorCommandHandler } from './select/select-between-horizontal-rules-editor-command-handler.ts';
import { SelectThisHeadingContentEditorCommandHandler } from './select/select-this-heading-content-editor-command-handler.ts';
import { SelectThisHeadingEditorCommandHandler } from './select/select-this-heading-editor-command-handler.ts';
import { PluginSettingsComponent } from './settings/plugin-settings-component.ts';
import { PluginSettingsTab } from './settings/plugin-settings-tab.ts';
import { FlattenMode } from './settings/plugin-settings.ts';
import { CancelMoveCommandHandler } from './smart-cut/cancel-move-command-handler.ts';
import { MarkHeadingToMoveEditorCommandHandler } from './smart-cut/mark/mark-heading-to-move-editor-command-handler.ts';
import { MarkSelectionToMoveEditorCommandHandler } from './smart-cut/mark/mark-selection-to-move-editor-command-handler.ts';
import { MoveSelectionBuffer } from './smart-cut/mark/move-selection-buffer.ts';
import { SelectionHighlightComponent } from './smart-cut/mark/selection-highlight-component.ts';
import { MoveNoticeComponent } from './smart-cut/move-notice-component.ts';
import { MoveMarkedSelectionHereEditorCommandHandler } from './smart-cut/move/move-marked-selection-here-editor-command-handler.ts';
import { MoveMarkedSelectionToEdgeEditorCommandHandler } from './smart-cut/move/move-marked-selection-to-edge-editor-command-handler.ts';
import { OpenSplitModalCommandHandler } from './smart-cut/open-split-modal-command-handler.ts';
import { SwapMarkedSelectionEditorCommandHandler } from './smart-cut/swap-marked-selection-editor-command-handler.ts';
import { ExtractAfterCursorEditorCommandHandler } from './split/extract/extract-after-cursor-editor-command-handler.ts';
import { ExtractBeforeCursorEditorCommandHandler } from './split/extract/extract-before-cursor-editor-command-handler.ts';
import { ExtractBetweenHorizontalRulesEditorCommandHandler } from './split/extract/extract-between-horizontal-rules-editor-command-handler.ts';
import { ExtractCurrentSelectionEditorCommandHandler } from './split/extract/extract-current-selection-editor-command-handler.ts';
import { ExtractThisHeadingEditorCommandHandler } from './split/extract/extract-this-heading-editor-command-handler.ts';
import { SplitNoteByHorizontalRulesEditorCommandHandler } from './split/extract/split-note-by-horizontal-rules-editor-command-handler.ts';
import { SplitHeadingRecursivelyEditorCommandHandler } from './split/recursive/split-heading-recursively-editor-command-handler.ts';
import { SplitNoteByHeadingsContentEditorCommandHandler } from './split/recursive/split-note-by-headings-content-editor-command-handler.ts';
import { SplitNoteByHeadingsEditorCommandHandler } from './split/recursive/split-note-by-headings-editor-command-handler.ts';
import { SplitNoteByHeadingsRecursivelyEditorCommandHandler } from './split/recursive/split-note-by-headings-recursively-editor-command-handler.ts';
import { MarkSelectionToSwapEditorCommandHandler } from './swap/mark-selection-to-swap-editor-command-handler.ts';
import { SwapFileCommandHandler } from './swap/swap-file-command-handler.ts';
import { SwapFolderCommandHandler } from './swap/swap-folder-command-handler.ts';
import { SwapSelectionBuffer } from './swap/swap-selection-buffer.ts';
import { SwapWithMarkedSelectionEditorCommandHandler } from './swap/swap-with-marked-selection-editor-command-handler.ts';
import {
  clearPendingTemplaterCursors,
  jumpToPendingTemplaterCursor
} from './templates/templater/templater-cursor.ts';
import { TOKENIZED_STRING_LANGUAGE } from './templates/tokenized-string-language.ts';

/**
 * Every flatten variant, each of which is registered as its own command (issue #177). Spelled out rather
 * than derived from `Object.values`, so adding a {@link FlattenMode} member is a compile error here as well
 * as in the command definitions, instead of silently registering a command with no identity.
 */
const FLATTEN_MODES: readonly FlattenMode[] = [
  FlattenMode.AllChildren,
  FlattenMode.ChildFoldersOnly,
  FlattenMode.AllFoldersRecursively
];

export class Plugin extends PluginBase {
  protected override async onloadImpl(): Promise<void> {
    const pluginSettingsComponent = this.addChild(
      new PluginSettingsComponent({
        dataHandler: new PluginDataHandler(this),
        pluginEventSource: new PluginEventSourceImpl(this)
      })
    );
    this.pluginSettingsComponent = pluginSettingsComponent;

    const noteComposerReplacementComponent = this.addChild(
      new NoteComposerReplacementComponent({
        app: this.app,
        pluginId: this.manifest.id,
        pluginName: this.manifest.name,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent
      })
    );

    this.addChild(
      new PluginSettingsTabComponent({
        // Gives the tab obsidian-lib's `Commands and menus` section (issue #317): the submenu switch, `Hide all` /
        // `Reset`, and one show/hide row per context-menu command, stored in `data.json` → `__obsidianLib`.
        commandHandlerComponent: this.commandHandlerComponent,
        gitHubRepo: 'mnaoumov/obsidian-advanced-note-composer',
        plugin: this,
        pluginSettingsTab: new PluginSettingsTab({
          noteComposerReplacementComponent,
          plugin: this,
          pluginId: this.manifest.id,
          pluginSettingsComponent
        })
      })
    );

    // What a completed operation targeted (issue #206) and every note opened since (issue #256) share ONE
    // time-ordered log, which is what lets the pickers head with whichever happened last. It is
    // deliberately session-only, so it is dropped on unload — a reload starts from Obsidian's own recency,
    // never from the previous session's operations.
    this.register(clearRecentTargets);
    // `file-open` rather than `active-leaf-change`: the question is which NOTE the user went to, and a
    // leaf change carrying the same file (splitting, focusing another pane on it) is not a move to
    // anywhere new. It fires with `null` when the last note is closed, which records nothing.
    this.registerEvent(this.app.workspace.on('file-open', (file) => {
      if (!file) {
        return;
      }
      recordRecentVisit(file);
      // Issue #301: a note `Templater` rendered while it was not on screen still holds its
      // `tp.file.cursor()` marker, and this is the moment `Templater` would have jumped to it.
      invokeAsyncSafely(() => jumpToPendingTemplaterCursor(this.app, file));
    }));
    this.register(clearPendingTemplaterCursors);

    // Records each folder-wide command and recursive split as git commits when the setting is on, so one
    // `git revert` undoes one command. Read on every operation, so toggling the setting applies to the next.
    function isBulkOperationCommitEnabled(): boolean {
      return pluginSettingsComponent.settings.shouldCommitBulkOperations;
    }
    const bulkOperationCommitComponent = this.addChild(
      new BulkOperationCommitComponent({
        app: this.app,
        isEnabled: isBulkOperationCommitEnabled,
        pluginId: this.manifest.id,
        pluginNoticeComponent: this.pluginNoticeComponent
      })
    );
    // eslint-disable-next-line no-magic-numbers -- Self-descriptive magic numbers.
    const HEADING_LEVELS: Level[] = [1, 2, 3, 4, 5, 6];
    const resourceLockComponent = this.resourceLockComponent;

    const moveSelectionBuffer = new MoveSelectionBuffer();
    // Release any held source-note lock when the plugin unloads so a mark never leaks a lock.
    this.register(() => {
      moveSelectionBuffer.clear();
    });

    // Holds the first side of a pending selection swap (no lock is held while marked). Clear it on
    // unload so a stale mark never survives a reload.
    const swapSelectionBuffer = new SwapSelectionBuffer();
    this.register(() => {
      swapSelectionBuffer.clear();
    });

    // Persistently highlights the captured selection of a pending smart-cut mark or split/extract setup
    // in its source note. The editor extension must be registered for the field to exist in every editor.
    const selectionHighlightComponent = this.addChild(new SelectionHighlightComponent({ app: this.app }));
    this.registerEditorExtension(selectionHighlightComponent.getEditorExtension());

    // Holds the pending `Selection anchor: Start selection` point and renders its marker (issue #266).
    // A separate component from the highlight above, and not a reuse of it, because an anchor is a POINT:
    // A mark decoration over a zero-length range draws nothing, so this one needs a widget.
    const selectionAnchorComponent = this.addChild(new SelectionAnchorComponent({ app: this.app }));
    this.registerEditorExtension(selectionAnchorComponent.getEditorExtension());

    // The three move commands are created up front so the marked-selection notice can offer them as
    // buttons (and reflect their availability) — see MoveNoticeComponent.
    // Every handler that both backs a notice button AND is registered as a command is built through a
    // builder rather than shared. A command handler instance cannot be
    // registered twice, and the factory below runs once per menu surface, so handing it the same instance
    // throws and the whole plugin fails to load. The notice keeps its own unregistered instance: it calls
    // the handler directly (canExecuteInActiveEditor / executeInActiveEditor / cancelMove), which reads
    // constructor state only, exactly like the already-unregistered swapMarkedSelectionHandler below.
    const buildMoveAtCursorHandler = (isAdvanced: boolean): MoveMarkedSelectionHereEditorCommandHandler =>
      new MoveMarkedSelectionHereEditorCommandHandler({
        app: this.app,
        consoleDebugComponent: this.consoleDebugComponent,
        isAdvanced,
        moveSelectionBuffer,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent
      });
    const buildMoveToEdgeHandler = (insertMode: InsertMode): MoveMarkedSelectionToEdgeEditorCommandHandler =>
      new MoveMarkedSelectionToEdgeEditorCommandHandler({
        app: this.app,
        consoleDebugComponent: this.consoleDebugComponent,
        insertMode,
        moveSelectionBuffer,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent
      });
    const buildCancelMoveCommandHandler = (): CancelMoveCommandHandler =>
      new CancelMoveCommandHandler({
        moveSelectionBuffer,
        pluginNoticeComponent: this.pluginNoticeComponent
      });
    // The two heading-only notice buttons drive these EXISTING commands (issues #228/#229) rather than
    // reimplementing them, so they are built the same way: one unregistered instance for the notice, and a
    // separate registered one below.
    const buildSplitHeadingRecursivelyEditorCommandHandler = (): SplitHeadingRecursivelyEditorCommandHandler =>
      new SplitHeadingRecursivelyEditorCommandHandler({
        app: this.app,
        bulkOperationRunner: bulkOperationCommitComponent,
        consoleDebugComponent: this.consoleDebugComponent,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent
      });
    const buildReorderHeadingsEditorCommandHandler = (): ReorderHeadingsEditorCommandHandler =>
      new ReorderHeadingsEditorCommandHandler({
        app: this.app,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent
      });

    const moveAtCursorHandler = buildMoveAtCursorHandler(false);
    const moveToTopHandler = buildMoveToEdgeHandler(InsertMode.Prepend);
    const moveToBottomHandler = buildMoveToEdgeHandler(InsertMode.Append);
    const cancelMoveCommandHandler = buildCancelMoveCommandHandler();

    // Backs the notice's `Swap with selection` button only (not registered as a command, so no hotkey
    // and no main-editor key interception).
    const swapMarkedSelectionHandler = new SwapMarkedSelectionEditorCommandHandler({
      app: this.app,
      moveSelectionBuffer,
      pluginNoticeComponent: this.pluginNoticeComponent,
      pluginSettingsComponent,
      resourceLockComponent
    });

    const moveNoticeComponent = this.addChild(
      new MoveNoticeComponent({
        app: this.app,
        cancelMoveCommandHandler,
        moveAtCursorHandler,
        moveSelectionBuffer,
        moveToBottomHandler,
        moveToTopHandler,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        reorderHeadingsHandler: buildReorderHeadingsEditorCommandHandler(),
        splitHeadingRecursivelyHandler: buildSplitHeadingRecursivelyEditorCommandHandler(),
        swapMarkedSelectionHandler
      })
    );

    const buildExtractCurrentSelectionEditorCommandHandler = (): ExtractCurrentSelectionEditorCommandHandler =>
      new ExtractCurrentSelectionEditorCommandHandler({
        app: this.app,
        consoleDebugComponent: this.consoleDebugComponent,
        moveNoticeComponent,
        moveSelectionBuffer,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent,
        selectionHighlightComponent
      });
    const buildOpenSplitModalCommandHandler = (): OpenSplitModalCommandHandler =>
      new OpenSplitModalCommandHandler({
        app: this.app,
        extractCurrentSelectionEditorCommandHandler: buildExtractCurrentSelectionEditorCommandHandler(),
        moveSelectionBuffer,
        pluginNoticeComponent: this.pluginNoticeComponent
      });

    moveNoticeComponent.setOpenSplitModalCommandHandler(buildOpenSplitModalCommandHandler());

    await this.commandHandlerComponent.registerCommandHandlers(() => [
      new MergeFileCommandHandler({
        app: this.app,
        consoleDebugComponent: this.consoleDebugComponent,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent
      }),
      new MergeLinkedNotesCommandHandler({
        app: this.app,
        consoleDebugComponent: this.consoleDebugComponent,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent
      }),
      buildExtractCurrentSelectionEditorCommandHandler(),
      new MoveSelectionUnderHeadingEditorCommandHandler({
        app: this.app,
        consoleDebugComponent: this.consoleDebugComponent,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent
      }),
      new ExtractThisHeadingEditorCommandHandler({
        app: this.app,
        consoleDebugComponent: this.consoleDebugComponent,
        moveNoticeComponent,
        moveSelectionBuffer,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent,
        selectionHighlightComponent
      }),
      // The heading's body alone, its `#` line left in the note with the link under it (discussion #310).
      new ExtractThisHeadingEditorCommandHandler({
        app: this.app,
        consoleDebugComponent: this.consoleDebugComponent,
        isContentOnly: true,
        moveNoticeComponent,
        moveSelectionBuffer,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent,
        selectionHighlightComponent
      }),
      new ExtractBeforeCursorEditorCommandHandler({
        app: this.app,
        consoleDebugComponent: this.consoleDebugComponent,
        moveNoticeComponent,
        moveSelectionBuffer,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent,
        selectionHighlightComponent
      }),
      new ExtractAfterCursorEditorCommandHandler({
        app: this.app,
        consoleDebugComponent: this.consoleDebugComponent,
        moveNoticeComponent,
        moveSelectionBuffer,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent,
        selectionHighlightComponent
      }),
      new CreateEmptyNoteAtCursorEditorCommandHandler({
        app: this.app,
        consoleDebugComponent: this.consoleDebugComponent,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent
      }),
      new CreateEmptyNoteInFolderCommandHandler({
        app: this.app,
        consoleDebugComponent: this.consoleDebugComponent,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent
      }),
      new ExtractBetweenHorizontalRulesEditorCommandHandler({
        app: this.app,
        consoleDebugComponent: this.consoleDebugComponent,
        moveNoticeComponent,
        moveSelectionBuffer,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent,
        selectionHighlightComponent
      }),
      new SplitNoteByHorizontalRulesEditorCommandHandler({
        app: this.app,
        consoleDebugComponent: this.consoleDebugComponent,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent
      }),
      new ExtractAttachmentIntoNoteEditorCommandHandler({
        app: this.app,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent
      }),
      new InlineAttachmentNoteCommandHandler({
        app: this.app,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent
      }),
      // The selection-only commands (issue #266): the same ranges the extracts above compute, set on the
      // editor and nothing more. They exist because touch selection on Android fails the reporter roughly
      // four times in five, which makes every selection-first feature — smart cut & paste above all —
      // unreachable there; his workaround was to run an extract and CANCEL its modal to keep the
      // selection it had made.
      new SelectThisHeadingEditorCommandHandler({
        app: this.app,
        pluginSettingsComponent
      }),
      new SelectThisHeadingContentEditorCommandHandler({
        app: this.app,
        pluginSettingsComponent
      }),
      // A link to a heading of the note it sits in, which every split and merge now carries along with the
      // heading (issue #291).
      new CopyLinkToThisHeadingEditorCommandHandler({
        app: this.app,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent
      }),
      // A link to the note itself, for a section that will be split out later (issue #308).
      new CopyLinkToThisFileEditorCommandHandler({
        app: this.app,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent
      }),
      new SelectBeforeCursorEditorCommandHandler({
        app: this.app,
        pluginSettingsComponent
      }),
      new SelectAfterCursorEditorCommandHandler({
        app: this.app,
        pluginSettingsComponent
      }),
      new SelectBetweenHorizontalRulesEditorCommandHandler({
        app: this.app,
        pluginSettingsComponent
      }),
      // The anchor trio covers the ARBITRARY range the five above cannot: mark one end, move the caret,
      // mark the other. Tapping to place a caret is the gesture that still works on his phone.
      new StartSelectionEditorCommandHandler({
        app: this.app,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        selectionAnchorComponent
      }),
      new EndSelectionEditorCommandHandler({
        app: this.app,
        pluginSettingsComponent,
        selectionAnchorComponent
      }),
      new CancelSelectionEditorCommandHandler({
        app: this.app,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        selectionAnchorComponent
      }),
      new MarkSelectionToMoveEditorCommandHandler({
        app: this.app,
        moveNoticeComponent,
        moveSelectionBuffer,
        pluginSettingsComponent,
        resourceLockComponent,
        selectionHighlightComponent
      }),
      // The same mark, scoped to the heading the cursor is in — heading line, body and everything nested
      // under it (issue #229).
      new MarkHeadingToMoveEditorCommandHandler({
        app: this.app,
        moveNoticeComponent,
        moveSelectionBuffer,
        pluginSettingsComponent,
        resourceLockComponent,
        selectionHighlightComponent
      }),
      buildMoveAtCursorHandler(false),
      buildMoveAtCursorHandler(true),
      buildMoveToEdgeHandler(InsertMode.Prepend),
      buildMoveToEdgeHandler(InsertMode.Append),
      new MoveMarkedSelectionUnderHeadingEditorCommandHandler({
        app: this.app,
        consoleDebugComponent: this.consoleDebugComponent,
        moveSelectionBuffer,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent
      }),
      buildCancelMoveCommandHandler(),
      buildOpenSplitModalCommandHandler(),
      new MergeFolderCommandHandler({
        app: this.app,
        bulkOperationRunner: bulkOperationCommitComponent,
        consoleDebugComponent: this.consoleDebugComponent,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent
      }),
      new MergeFolderIntoFileCommandHandler({
        app: this.app,
        bulkOperationRunner: bulkOperationCommitComponent,
        consoleDebugComponent: this.consoleDebugComponent,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent
      }),
      new SwapFileCommandHandler({
        app: this.app,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent
      }),
      new SwapFolderCommandHandler({
        app: this.app,
        bulkOperationRunner: bulkOperationCommitComponent,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent
      }),
      new MarkSelectionToSwapEditorCommandHandler({
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        swapSelectionBuffer
      }),
      new SwapWithMarkedSelectionEditorCommandHandler({
        app: this.app,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent,
        swapSelectionBuffer
      }),
      // One command per flatten variant, so the variant is chosen at invocation time from the folder menu
      // rather than pre-committed in settings (issue #177). `AllChildren` keeps the original
      // `flatten-folder` id so existing hotkeys survive.
      ...FLATTEN_MODES.map((flattenMode) =>
        new FlattenFolderCommandHandler({
          app: this.app,
          bulkOperationRunner: bulkOperationCommitComponent,
          flattenMode,
          pluginNoticeComponent: this.pluginNoticeComponent,
          pluginSettingsComponent,
          resourceLockComponent
        })
      ),
      new MoveFolderCommandHandler({
        app: this.app,
        bulkOperationRunner: bulkOperationCommitComponent,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent
      }),
      new CreateFolderWithNotesCommandHandler({
        app: this.app,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent
      }),
      new RenameFolderCommandHandler({
        app: this.app,
        bulkOperationRunner: bulkOperationCommitComponent,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent
      }),
      new BulkRenameCommandHandler({
        app: this.app,
        bulkOperationRunner: bulkOperationCommitComponent,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent,
        selectBulkRenameRequest
      }),
      new RenameHeadingEditorCommandHandler({
        app: this.app,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent
      }),
      buildReorderHeadingsEditorCommandHandler(),
      new ReorderSiblingFoldersCommandHandler({
        app: this.app,
        bulkOperationRunner: bulkOperationCommitComponent,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent
      }),
      new ReorderChildFoldersCommandHandler({
        app: this.app,
        bulkOperationRunner: bulkOperationCommitComponent,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent
      }),
      new UndoBulkOperationCommandHandler({
        bulkOperationCommitComponent,
        isEnabled: isBulkOperationCommitEnabled
      }),
      new OpenBugReportCommandHandler({
        app: this.app,
        gitHubRepo: 'mnaoumov/obsidian-advanced-note-composer',
        pluginId: this.manifest.id
      }),
      new OpenDemoVaultCommandHandler({
        app: this.app,
        pluginId: this.manifest.id,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginVersion: this.manifest.version
      }),
      new SplitNoteByHeadingsRecursivelyEditorCommandHandler({
        app: this.app,
        bulkOperationRunner: bulkOperationCommitComponent,
        consoleDebugComponent: this.consoleDebugComponent,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent
      }),
      // The same recursion scoped to the heading the cursor is in, leaving the note's other headings
      // intact (issue #228).
      buildSplitHeadingRecursivelyEditorCommandHandler(),
      ...HEADING_LEVELS.flatMap((headingLevel) => [
        new SplitNoteByHeadingsEditorCommandHandler({
          app: this.app,
          consoleDebugComponent: this.consoleDebugComponent,
          headingLevel,
          pluginNoticeComponent: this.pluginNoticeComponent,
          pluginSettingsComponent,
          resourceLockComponent
        }),
        new SplitNoteByHeadingsContentEditorCommandHandler({
          app: this.app,
          consoleDebugComponent: this.consoleDebugComponent,
          headingLevel,
          pluginNoticeComponent: this.pluginNoticeComponent,
          pluginSettingsComponent,
          resourceLockComponent
        })
      ])
    ]);

    // The token half admits a comma-separated argument list (`{{prev,2}}`), which core's own word-character
    // default does not; the format half admits the hyphens a date format carries.
    this.addChild(
      new TemplatesLanguageComponent({
        formatSource: /[a-zA-Z0-9_,-]+/,
        language: TOKENIZED_STRING_LANGUAGE,
        tokenPattern: /^[a-zA-Z0-9_,]+/
      })
    );
    this.addChild(
      createReleaseNotesComponent({
        app: this.app,
        pluginName: this.manifest.name,
        pluginSettingsComponent
      })
    );
  }
}
