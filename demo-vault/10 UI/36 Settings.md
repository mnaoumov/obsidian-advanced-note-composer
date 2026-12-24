# Settings

Every setting the plugin has, listed by the key it is stored under in `data.json` and grouped by the page it lives on in `Settings -> Advanced Note Composer`. The notes elsewhere in this vault show these in action; this one is the reference you scan when you know roughly what you want and need the name of the thing that does it. To find a setting by its display name instead, see [35 Finding a setting](<./35 Finding a setting.md>).

## Merge

The `Merge` page groups its settings by **which command reads them**, and so does this list. The two folder merges are separate operations, so a setting almost always belongs to exactly one of them.

### All merges

- `mergeTemplate`
  - wraps merged content. `{{content}}` is required — see [31 Templates](<../09 Titles, links and frontmatter/31 Templates.md>).
- `shouldAskBeforeMerging`
  - show a confirmation dialog before a merge runs.
- `shouldAlwaysMergeExcludedItems`
  - merge notes on ignored paths too, instead of skipping and reporting them. About what a merge picks up, and nothing else.
- `shouldOfferExcludedPathsAsMergeDestinations`
  - offer a note or folder on an ignored path as a merge destination, and let the merge land there. Off by default; the two exclusion settings are set independently.
- `shouldAddMergedNoteNameToAliases`
  - add the merged-away note's name to the destination's `aliases`, so searching by the old name still finds it. Off by default; the merge picker's `Add the merged note name to aliases` checkbox (`Alt+7`) changes it for one file merge.
- `attachmentExtensions`
  - markdown files that are really attachments (default `.excalidraw.md`), never merged as text. Splitting and flattening classify them the same way. It blocks nothing: to keep a path out of merges, use `Merge exclude paths`, which takes a path, a glob or a `/regular expression/flags`.

### Merge file

- `shouldOpenNoteAfterMerge`
  - open the target note once a file merge lands. Neither folder merge opens what it merges.
- `shouldMoveAttachmentsWhenMergingFile`
  - carry a merged note's own attachments with it.
- `shouldMergeAtSourceLinkByDefault`
  - put the merged note in place of the one link the target has to it, the one an extract left — see [01 Merge file](<../01 Merge/01 Merge file.md>). The picker's `Merge at the link to the source` checkbox (`Alt+6`) changes it for one merge.
- `shouldConvertSourceFrontmatterToBlockMetadataByDefault`
  - write the merged note's properties as an `Advanced Metadata Cache` block metadata code block under its heading instead of into the target's properties — see [01 Merge file](<../01 Merge/01 Merge file.md>). Available only while that plugin's `Block metadata` module is on. The picker's `Convert source properties to block metadata` checkbox (`Alt+8`) changes it for one merge.

### Merge folder contents into a single file

- `mergeFolderIntoFileNoteNameTemplate`
  - names the note the merge produces. Empty means name it after the folder.
- `mergeFolderIntoFileLocation`
  - where that note is placed.
- `shouldConvertFoldersToHeadingsWhenMergingFolder`
  - mirror the folder hierarchy as headings in the merged note.
- `shouldMoveAttachmentsWhenMergingFolder`
  - carry the merged notes' attachments into the merged note's attachment folder.
- `emptyFolderBehaviorAfterMergingFolder`
  - what happens to folders the merge empties: delete, delete sub-folders only, delete with empty parents, or keep.
- `shouldOpenNoteAfterMergingFolderIntoFile`
  - open the merged note at the very end.

### Merge current folder with another folder

- `shouldIncludeChildFoldersWhenMergingByDefault`
  - offer the merged folder's own subfolders as destinations in the picker.
- `shouldIncludeParentFoldersWhenMergingByDefault`
  - offer the merged folder's own parent folders as destinations in the picker.
- `shouldOpenFirstNoteAfterMergingFolder`
  - open the destination folder's first note once the merge lands.

### Read by merging, but living on another page

- `shouldMergeHeadingsByDefault`
  - merge under a matching heading in the target instead of appending, by default. In the `Common` group at the top of the settings, because splitting reads it too.
- `shouldUseSourceTitleWhenTargetHasNoTitle`
  - give the merged note the source's title when the target has none of its own. On the `Frontmatter` page, in its `Title` section with the rest of the title handling.

## Split and extract

- `splitTemplate`
  - wraps content split or extracted into a new note. Falls back to `mergeTemplate`. Its `Templater` commands run under `shouldRunTemplaterOnDestinationFile`, recursive splits and `Create empty note in folder...` included.
- `splitToExistingFileTemplate`
  - which action's template applies when the target already exists, so a split into an existing note can be formatted as a merge.
- `defaultSplitTargetMode`
  - whether the picker opens in `Create` or `Merge` — see [10 Create or merge when splitting](<../03 Split/10 Create or merge when splitting.md>). The picker writes the mode you chose back here, so it reopens where you left it.
- `shouldAskBeforeSplitting`
  - show a confirmation dialog before a split runs.
- `shouldOfferCurrentNoteWhenSplitting`
  - offer the note you are in as a target, for a same-note extraction.
- `shouldAskForTargetFolderWhenSplitting`
  - once a new note is named, ask which folder to create it in — see [15 Name first, then the folder](<../03 Split/15 Name first, then the folder.md>).
- `shouldChooseFolderBeforeNameWhenSplitting`
  - ask for the folder first and the name second, in two plain prompts, instead of opening the target picker — see [15 Name first, then the folder](<../03 Split/15 Name first, then the folder.md>).
- `shouldAllowSplitIntoUnresolvedPathByDefault`
  - offer unresolved links as split targets.
- `shouldAllowOnlyCurrentFolderByDefault`
  - restrict the target picker to the current folder. In the `Common` group at the top of the settings, because every picker reads it.
- `shouldIncludeFrontmatterWhenSplittingByDefault`
  - carry the source's properties into the new note.
- `shouldConvertBlockMetadataToFrontmatterByDefault`
  - make the `Advanced Metadata Cache` block metadata right under the extracted heading the new note's properties — see [06 Extract heading](<../02 Extract/06 Extract heading.md>). Available only while that plugin's `Block metadata` module is on. The split picker's `Convert block metadata to properties` checkbox (`Alt+8`) changes it for one split.
- `shouldFixFootnotesByDefault`
  - renumber and move footnotes that travel with the extracted text. In the `Common` group at the top of the settings, because merging and every smart cut & paste move read it too.
- `shouldKeepHeadingsWhenSplittingContent`
  - keep each heading line in the note it produced, rather than dropping it.
- `textAfterExtractionMode`
  - what is left in place of extracted text: a link, an embed, or nothing.
- `shouldApplyTextAfterExtractionToSameFile`
  - apply that to same-note moves too, where a self-link would otherwise be meaningless.
- `shouldExtractFrontmatterSelectionAsProperties`
  - merge a selection made inside the properties block into the target's properties.
- `shouldSplitIntoFolder`
  - put every newly created note in a folder of its own.
- `splitIntoFolderNoteNameTemplate`
  - names the note inside that folder. Empty means name it after the folder.
- `splitNoteFolderPath`
  - the folder every new note from a split or extract goes in, created if missing. Empty means Obsidian's own `Default location for new notes`. A folder chosen for one split and `shouldAllowOnlyCurrentFolderByDefault` win over it.
- `numberedSplitFolderNameTemplate` / `numberedSplitNoteNameTemplate`
  - continue the numbering the destination already carries — on the folder when the split makes one, on the note otherwise. Empty means no numbering.
- `shouldSplitHeadingsAutomatically`
  - run heading splits with no picker and no confirmation.
- `shouldSplitRecursivelyIntoDefaultNewNoteFolder`
  - root a recursive split's folder tree in Obsidian's own default new-note folder.
- `shouldMoveAttachmentsWhenSplitting`
  - carry the attachments the extracted text references into the new note's attachment folder. One the text left behind still references stays put.
- `shouldCollectAttachmentsWithCustomAttachmentLocationAfterSplit`
  - hand the destination note to `Custom Attachment Location` once the extract lands, so it collects that note's attachments (`Custom Attachment Location` 13.0.0 or later). Covers the shared ones the setting above deliberately leaves behind.
- `shouldOpenTargetNoteAfterSplit`
  - open the note a split produced.

## Swap

- `shouldAskBeforeSwapping`
  - show a confirmation dialog before a swap runs.
- `shouldSwapEntireFolderStructureByDefault`
  - swap folders with everything inside them, rather than their direct contents only.
- `shouldIncludeChildFoldersWhenSwappingByDefault`
  - include subfolders in a folder swap.
- `shouldIncludeParentFoldersWhenSwappingByDefault`
  - mirror parent folders when swapping.

## Smart cut and paste

- `smartCutAndPasteTemplate`
  - wraps text moved at the cursor, and is the fallback for both edge moves.
- `smartCutAndPasteToTopTemplate` / `smartCutAndPasteToBottomTemplate`
  - per-direction overrides. Empty means use the one above.
- `smartCutAndPasteCompletionFeedback`
  - how a finished move shows where the text landed: select it, show a notice, or both.
- `shouldLockAllNotesWhenMarkingSelection`
  - lock every note while a mark is held, not just the source.
- `shouldJumpToMovedContentToTop` / `shouldJumpToMovedContentToBottom`
  - whether the cursor follows text moved to the top or the bottom of the note.
- `shouldShowSmartCutNotice`
  - show the persistent notice while something is marked.
- `shouldShowMoveAtCursorButton` / `shouldShowMoveToTopButton` / `shouldShowMoveToBottomButton`
  - show each of the three move buttons on that notice. `Cancel move` is always shown.
- `shouldShowSplitHeadingRecursivelyButton` / `shouldShowReorderHeadingsButton`
  - show the two extra buttons a *heading* mark adds.

## Properties

One page, two sections: `Title` covers the name you type and everything that preserves it when a file name cannot hold it, `Property block` what happens to the property block itself.

### Title

- `nameTransformTemplate`
  - your own mapping, applied before anything else — see [28 Invalid titles](<../09 Titles, links and frontmatter/28 Invalid titles.md>).
- `shouldReplaceInvalidTitleCharacters`
  - replace characters a file name cannot hold, instead of refusing the operation.
- `replacement`
  - the string each such character becomes.
- `shouldTreatTitleAsPathByDefault`
  - turn a title containing `/` into a real folder path.
- `frontmatterTitleMode`
  - when to write the original title into a `title` property.
- `shouldAddInvalidTitleToNoteAlias`
  - keep the original title reachable as an alias.

### Property block

- `defaultFrontmatterMergeStrategy`
  - how two notes' properties are reconciled — see [30 Properties merge strategy](<../09 Titles, links and frontmatter/30 Properties merge strategy.md>).

## Include and exclude

Every one of these is per command category, and there is no pair covering every command at once — see [26 Block commands on excluded paths](<../08 Include and exclude/26 Block commands on excluded paths.md>). Both boxes empty means that category is neither restricted nor blocked anywhere.

- `mergeCommandIncludePaths` / `mergeCommandExcludePaths`
  - where the merge commands are offered.
- `splitCommandIncludePaths` / `splitCommandExcludePaths`
  - where the extract and split commands are offered.
- `selectCommandIncludePaths` / `selectCommandExcludePaths`
  - where the five `Select ...` commands and the three `Selection anchor` commands are offered. Their own pair rather than a share of the split/extract one: they only move the caret, so hiding every extract on a path is no reason to lose them too.
- `createCommandIncludePaths` / `createCommandExcludePaths`
  - where the two create-empty-note commands and `Create folder with notes...` are offered.
- `smartCutAndPasteCommandIncludePaths` / `smartCutAndPasteCommandExcludePaths`
  - where marking a selection to move, and the three moves that paste it, are offered.
- `swapCommandIncludePaths` / `swapCommandExcludePaths`
  - where the swap commands are offered.
- `moveAndFlattenCommandIncludePaths` / `moveAndFlattenCommandExcludePaths`
  - where `Move folder...` and the three flatten commands are offered.
- `renameCommandIncludePaths` / `renameCommandExcludePaths`
  - where `Rename folder...` and `Rename heading` are offered.
- `reorderCommandIncludePaths` / `reorderCommandExcludePaths`
  - where the three reorder commands are offered.

Every category except `Select` and `Rename` also has a pair for the *first* filter — what those commands may pick, target, or sweep up. That is how a folder stays out of one command's dialogs while every other command still uses it. It never stops a command running *on* the listed note or folder itself; only the command pairs above do that. `Select` has none because a select writes nothing: it moves the caret and stops, so there is nothing for a content filter to allow or refuse. `Rename` has none because a rename has no picker and sweeps nothing up — its only subject is what it was run on, so hiding it there is the whole job, and that is `renameCommandExcludePaths`.

- `mergeIncludePaths` / `mergeExcludePaths`
  - what the merge commands may merge, and merge into.
- `splitIncludePaths` / `splitExcludePaths`
  - what the extract and split commands may split, and split into.
- `createIncludePaths` / `createExcludePaths`
  - where the two create-empty-note commands and `Create folder with notes...` may create.
- `smartCutAndPasteIncludePaths` / `smartCutAndPasteExcludePaths`
  - what the marked selection may be moved out of, and pasted into.
- `swapIncludePaths` / `swapExcludePaths`
  - what the swap commands may swap.
- `moveAndFlattenIncludePaths` / `moveAndFlattenExcludePaths`
  - what `Move folder...` and the three flatten commands may move.
- `reorderIncludePaths` / `reorderExcludePaths`
  - what the three reorder commands may list and reorder — this is the pair that keeps a templates folder out of the reorder modal.

## Command menu placement

Obsidian has two context menus over an open note, and they never both answer one right-click: the editor menu on the text, and the smaller `Readable line length` / `Line numbers` / `Inline title` menu on the empty margin beside it — and on the line-number gutter. Every command that reaches an editor menu picks which of the two it appears in, on its own settings row with a toggle each. The rows are on the page of each command's own category, in a `<Category> command menus` section next to its include/exclude paths. Both off still leaves the command in the command palette and on its hotkey, which is what separates it from the exclude paths above.

`Merge` and `Move/flatten` have no rows here: every command in them is a file- or folder-menu command, so there is no editor menu for them to be placed in.

- `commandMenuPlacements`
  - one entry per command you have moved, keyed by command id — see [38 Command menu placement](<./38 Command menu placement.md>). A command you have not moved has no entry, and appears in the editor menu.

## Move and flatten folders

- `numberedMovedFolderNameTemplate` / `numberedMovedNoteNameTemplate`
  - continue the numbering the DESTINATION already carries when a move or a flatten relocates a folder or a note — see [41 Auto-number moves](<../06 Folder operations/41 Auto-number moves.md>). Empty means no numbering.
- `shouldAskBeforeFlattening`
  - show a confirmation dialog listing everything a flatten would move.
- `shouldAskBeforeMovingFolder`
  - show a confirmation dialog before a folder move.

## Create folder with notes

- `newFolderNameTemplate`
  - names the created folder. The default numbers it after its siblings.
- `newFolderContentTemplate`
  - declares the notes inside it. Empty means one empty note named after the folder.
- `shouldAskBeforeCreatingFolder`
  - show the confirmation dialog that previews the folder and its notes.
- `shouldShowRenameButtonForCreatedFolder` / `shouldShowRenameButtonForCreatedNotes`
  - show the `Rename` buttons in that dialog.
- `shouldTitleCaseCreatedFolderName`
  - capitalize the folder name you typed, leaving all-caps words alone.
- `shouldTitleCaseCreatedNoteName`
  - capitalize the note name typed into `Create empty note at cursor...` / `Create empty note in folder...` the same way. Off by default; the spacing is always cleaned.
- `shouldOpenNoteAfterCreatingFolder`
  - open the first declared note once the folder is created.
- `shouldRunTemplaterOnDestinationFile`
  - hand each created note to `Templater`, with the plugin's own tokens already substituted. In the `Common` group at the top of the settings, because merges, splits and `Create empty note in folder...` read it too.

## Reorder

- `reorderedFolderNameTemplate` / `reorderedFileNameTemplate`
  - the numbering scheme a reorder writes, and reads existing numbers back through.
- `reorderedFileTitleTemplate`
  - the `title` a reorder writes into a renumbered note. Empty leaves it alone.
- `shouldIncludeFilesWhenReorderingByDefault`
  - tick `Include files` in the reorder dialog by default.
- `headingNumberTemplate`
  - the text `Reorder headings...` gives a numbered heading: `{{index}}` is its position among its siblings, `{{outlineIndex}}` the chain such as `1.2.3`.
- `shouldNumberHeadingsWhenReorderingByDefault`
  - tick `Number headings` in the reorder dialog for a note that is not numbered yet. A numbered note always opens ticked.

## Folder note

- `folderNoteLocation`
  - which note describes a folder: read it from the Folder notes plugin, say it yourself, or turn the idea off — see [24 Rename folder](<../06 Folder operations/24 Rename folder.md>).
- `folderNoteNameTemplate`
  - names the folder note when you chose the location yourself.
- `folderNoteTitleTemplate` / `folderNoteAliasesTemplate`
  - the `title` and the alias a reorder or rename writes into it. Either empty leaves that property alone. Both may hold `Templater` commands, with the folder note as `tp.file`.

## UI

- `shouldShowOperationNotices`
  - show the running and finished notices — see [33 Operation notices](<./33 Operation notices.md>).
- `shouldBlockVaultDuringOperations`
  - report progress in a dialog that blocks the vault instead of in a notice, and keep it up until the link updates the operation queued have drained — see [33 Operation notices](<./33 Operation notices.md>).
- `shouldShowModalInstructions`
  - show the controls that override a setting for one operation: the keyboard-hint line at the bottom of the pickers and the reorder dialog's `Include files` checkbox. Turn it off and this settings page is the only place those choices are made. The split picker's `Create` / `Merge` switch is **not** one of them and is always shown — it says what the picker is about to do, and with it hidden there was no way to see the mode, let alone change it.
- `pickerRecencyOrder`
  - which recency a picker offers first when you have typed nothing: your recent activity — the destinations of completed operations and the notes you have opened, whichever happened last — or the folder you are currently in.
- `shouldHideFolderNoteNameInPickers`
  - show a folder note in the note pickers by its folder's path — `Projects/Alpha` rather than `Projects/Alpha/Alpha` — and search it by that path too. Which note is a folder note is the `Folder note` settings' answer, so a folder note kept beside its folder shows as it always did: its path already is the folder's.
- `shouldReplaceNoteComposer`
  - hand the core `Note composer` commands to this plugin: their hotkeys open this plugin's merge and extract commands, the command palette leaves the core duplicates out, and the core plugin's menu items are hidden. Off by default — see [48 Replace the built-in Note composer](<./48 Replace the built-in Note composer.md>).

Whether the commands are grouped under one submenu entry, and which of them the context menus and the command palette offer at all, is the `Commands and menus` section at the end of the settings tab. It is the plugin's shared library's, stored under `__obsidianLib` in `data.json` rather than as a key of this plugin, and [38 Command menu placement](<./38 Command menu placement.md>) explains it.

`Should show console debug messages` lives on this page too. It has no `data.json` key: the choice is stored by the debug controller the plugin shares with its library, which is why it is not in this list.

## Bulk operation commits

- `shouldCommitBulkOperations`
  - record each folder-wide command (merge, move, rename, flatten, swap and reorder folders) and each recursive split as `git` commits: `chore: before OP<n>` holds whatever was pending, then `OP<n>: <summary>` holds what the command changed, so one `git revert` undoes one command. The `Undo a bulk operation...` command lists those commits and reverts the one you pick. Desktop only, for a vault inside a `git` repository; anywhere else the commands run as they always do. Off by default.

## Internal

- `releaseNotesShown`
  - the versions whose release notes you have already been shown. Bookkeeping, not something to set.
