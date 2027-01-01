# AGENTS.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Filing an issue (for AI agents and humans)

Open issues through the [issue forms](https://github.com/mnaoumov/obsidian-advanced-note-composer/issues/new/choose), not as blank issues.

Filing from the CLI or the API (`gh issue create --body`, or an AI agent filing for you) skips the form, and `gh issue create --template` cannot load an issue form. In that case, open the matching form in [`.github/ISSUE_TEMPLATE/`](https://github.com/mnaoumov/obsidian-advanced-note-composer/tree/HEAD/.github/ISSUE_TEMPLATE), copy every field as a `### <label>` heading in the form's order, and fill in each one. Always state the plugin version, the Obsidian version and your operating system.

## Topic Files: Read One Before the Work It Names

This file holds only what every edit here needs. The rest is in `docs/agents/`, which the documentation site does not include. When a line below matches your work, read its file before you start. A change that touches two subjects needs both files.

### Settings

1. **A setting: its row, page, section or order in the tab**: [settings-tab.md](docs/agents/settings-tab.md)
2. **An include or exclude list, `isPathIgnored`, `shouldBlockCommandOnPath`, or a command that refuses a path**: [path-filters.md](docs/agents/path-filters.md)
3. **A new command, which menu a command appears in, its show or hide switch, or `shouldAddToEditorMenu`**: [command-menus.md](docs/agents/command-menus.md)
4. **`src/release-notes-component.ts`, a note that tells users about a change, or code that reads a setting once the layout is ready**: [release-notes.md](docs/agents/release-notes.md)
5. **`src/core-replacement/`**: [core-replacement.md](docs/agents/core-replacement.md)

### Split and extract

1. **`src/split/picker/`: the `Create` / `Merge` switch, the name box, the folder prompt**: [split-picker.md](docs/agents/split-picker.md)
2. **`src/split/split-item-selector.ts`, `src/folders/move-into-own-folder.ts`, or the folder and name of the note a split creates**: [split-target.md](docs/agents/split-target.md)
3. **`src/split/extract/`, except `frontmatter-selection.ts`: the range an extract takes, or a split by horizontal rules**: [extract-ranges.md](docs/agents/extract-ranges.md)
4. **`src/split/recursive/`, or the `Split template` in a recursive split**: [recursive-split.md](docs/agents/recursive-split.md)
5. **`src/split/block-metadata-to-frontmatter.ts` or `src/merge/block-metadata.ts`**: [block-metadata.md](docs/agents/block-metadata.md)

### Merge

1. **`src/merge/folder/`, `src/merge/folder-into-file/`, `src/merge/merge-into-single-file-runner.ts`, `src/attachments/attachment-unit-folders.ts`, `src/composers/open-after-operation.ts` or `src/natural-sort.ts`**: [folder-merge.md](docs/agents/folder-merge.md)
2. **`src/merge/residual-source-link.ts` or `src/merge/linked-notes/`**: [merge-at-link.md](docs/agents/merge-at-link.md)

### Both engines

1. **`src/composers/composer-base.ts`, `src/merge/merge-composer.ts` or `src/split/split-composer.ts`: the insert, properties, a `title`, footnotes, the heading-aware merge (`src/headings/markdown-heading-document.ts`), `frontmatter-selection.ts`**: [composers.md](docs/agents/composers.md)
2. **`src/split/extracted-link-targets.ts`, a link that must follow moved text, or `src/select/copy-link/`**: [links.md](docs/agents/links.md)
3. **`src/composers/locked-transaction.ts`, a lock, a cancel, a rollback, or `src/ui/operation-progress-modal.ts`**: [locking.md](docs/agents/locking.md)
4. **`src/attachments/`, or attachments that move with a note**: [attachments.md](docs/agents/attachments.md)
5. **`src/templates/`, except `name-transform.ts`: a `{{token}}`, or `Templater`**: [templates.md](docs/agents/templates.md)
6. **`src/templates/name-transform.ts`, `src/composers/filename-validation.ts`, `src/folders/available-folder-path.ts`, or any name a user types**: [names.md](docs/agents/names.md)
7. **`src/bulk-operations/`, or a new command that changes a whole folder**: [bulk-operations.md](docs/agents/bulk-operations.md)
8. **`src/integrations/`, or any call to another plugin**: [plugin-integrations.md](docs/agents/plugin-integrations.md)

### Move, select and create

1. **`src/smart-cut/`, the marked-selection notice, or `src/swap/swap-selection-runner.ts`**: [smart-cut.md](docs/agents/smart-cut.md)
2. **`src/move-under-heading/`**: [move-under-heading.md](docs/agents/move-under-heading.md)
3. **`src/select/`, except `copy-link/`**: [select-commands.md](docs/agents/select-commands.md)
4. **`src/create/create-empty-note-*.ts`, `create-note.ts` or `create-note-template.ts`**: [create-empty-note.md](docs/agents/create-empty-note.md)
5. **`src/create/folder-with-notes/`, `src/templates/templater/templater-prelude.ts`, `src/templates/templater/templater-run-properties.ts`, or `Templater` code that reads `TOKENS`**: [create-folder-with-notes.md](docs/agents/create-folder-with-notes.md)

### Folders and order

1. **`src/folders/folder-note.ts`**: [folder-note.md](docs/agents/folder-note.md)
2. **`src/folders/rename-folder-command-handler.ts`, `folder-note-aliases.ts`, the title and aliases templates of a folder note, or any text setting whose empty value means something**: [rename-folder.md](docs/agents/rename-folder.md)
3. **`src/folders/flatten/`**: [flatten.md](docs/agents/flatten.md)
4. **`src/bulk-rename/`**: [bulk-rename.md](docs/agents/bulk-rename.md)
5. **`src/reorder/`, except `headings/` (for `reorder-modal.ts` read the next file too)**: [reorder-folders.md](docs/agents/reorder-folders.md)
6. **`src/reorder/headings/`, `src/headings/heading-sections.ts` or `src/headings/rename-heading.ts`**: [reorder-headings.md](docs/agents/reorder-headings.md)
7. **`src/numbering/`, or the number in the name a split, a move or a flatten gives**: [numbering.md](docs/agents/numbering.md). For `numbered-name.ts` or `next-sibling-index.ts`, which every numbering shares, also [reorder-folders.md](docs/agents/reorder-folders.md) and [create-folder-with-notes.md](docs/agents/create-folder-with-notes.md)

### User interface

1. **`src/ui/confirm-dialog-modal.ts`, `open-minimizable-modal.ts`, `select-folder-modal.ts`, `src/smart-cut/move/paste-options-modal.ts`, `Change target`, or any new modal**: [modals.md](docs/agents/modals.md)
2. **`src/recency/`, `src/ui/suggest-modal-base.ts`, any new picker, or a new operation with a target (`recordRecentTarget`)**: [pickers.md](docs/agents/pickers.md)
3. **`src/ui/operation-notices.ts`, `src/composers/reveal-inserted-content.ts`, or any notice of an operation**: [operation-notices.md](docs/agents/operation-notices.md)

### Tests and docs

1. **An integration test, or one that fails only in the whole run**: [integration-tests.md](docs/agents/integration-tests.md)
2. **A unit test that needs attachment paths, link settings or a stand-in for `Custom Attachment Location`**: [unit-tests.md](docs/agents/unit-tests.md)
3. **`src/screenshots.*-capture.integration.test.ts`, or a store screenshot**: [screenshots.md](docs/agents/screenshots.md)
4. **`demo-vault/`, a `Try it` button, `00 Start.md`, or the documentation site**: [demo-vault.md](docs/agents/demo-vault.md)

**New text goes into a topic file, never here.** A new topic gets a line above in the same commit. AI coding tools load this whole file into every session, so it stays under 40000 characters.

## Overview

`Advanced Note Composer` is an Obsidian plugin that enhances the built-in Note Composer core plugin, adding richer merge, split, extract, and swap operations for notes (with frontmatter merge strategies, footnote/backlink fixing, heading-aware merging, and templating). It is built on `@mnaoumov/obsidian-lib`, with tooling from `@mnaoumov/obsidian-dev-toolkit` and `@mnaoumov/typescript-dev-toolkit`.

## Commands

| Task              | Command                    |
|-------------------|----------------------------|
| TypeScript check  | `npm run build:compile`    |
| Build             | `npm run build`            |
| Dev (watch)       | `npm run dev`              |
| Lint              | `npm run lint`             |
| Lint (fix)        | `npm run lint:fix`         |
| Format            | `npm run format`           |
| Format (check)    | `npm run format:check`     |
| Spellcheck        | `npm run spellcheck`       |
| Markdown lint     | `npm run lint:md`          |
| Markdown lint fix | `npm run lint:md:fix`      |
| Unit tests        | `npm test`                 |
| Coverage          | `npm run test:coverage`    |
| Integration tests | `npm run test:integration` |
| Branch gate       | `npm run gate`             |
| Commit (wizard)   | `npm run commit`           |

## Architecture

- **Root config files** are thin re-exports — actual logic lives in `scripts/` (`eslint.config.mts` → `scripts/eslint-config.ts`, etc.).
- **`src/`** — plugin source:
  - **Folder layout: one folder per feature, each holding its commands, modals, helpers and tests together.** `src/` itself keeps only the entry point, `plugin.ts`, release notes, `natural-sort.ts`, `active-editor-command-handler-base.ts` and the demo-vault / screenshot suites. The features: `merge/` (`folder/`, `folder-into-file/`), `split/` (`extract/`, `picker/`, `recursive/`), `smart-cut/` (`mark/`, `move/`), `swap/`, `select/` (`anchor/`, `copy-link/`), `create/` (`folder-with-notes/`), `folders/` (move, rename, folder notes; `flatten/`), `reorder/` (`headings/`), `numbering/`, `headings/`, `templates/` (`templater/`), `attachments/`, `recency/`, `settings/` (`command-visibility/`), `composers/` (the engine both merge and split share), `ui/` (the shared dialogs, notices and pickers) and `integrations/` (the verbatim provider API copies and their consumers). A new file goes into the folder of the feature it serves; keep each folder under about 20 files, splitting by sub-feature rather than by kind.
  - `main.ts` — Obsidian entry point (default export of `Plugin`); imports the global `SCSS`.
  - `plugin.ts` — `Plugin` class (extends `@mnaoumov/obsidian-lib` `PluginBase`); `onloadImpl` wires up settings, settings tab, all command handlers, the tokenized-string language component, and release notes. `getGitHubRepo()` is what makes `PluginBase` register `Report a bug`, `Request a feature` and `Start a discussion`; a lint rule refuses a hand-registered handler for them.
  - `plugin-settings.ts` — `PluginSettings` class plus the `Action`, `CommandCategory`, `CommandMenuPlacement`, `EmptyFolderBehaviorAfterMergingFolder`, `FlattenMode`, `FrontmatterMergeStrategy`, `FrontmatterTitleMode`, and `TextAfterExtractionMode` enums; wraps `PathSettings` for include/exclude path filtering.
  - `plugin-settings-component.ts` — `PluginSettingsComponent` (settings load/save, value validators, legacy-settings converters).
  - `swapper.ts` — `swap` logic for exchanging two files or two folders (with optional full folder-structure swap).
  - `headings.ts` — helpers to extract a heading from editor selection/line.
  - `insert-mode.ts` — `InsertMode` enum (append/prepend).
  - **Command handlers** — one class per command, each in the feature folder of its command (`merge/`, `split/extract/`, `swap/`, `smart-cut/move/`, …) rather than a shared `command-handlers/` folder (that folder and `modals/` / `item-selectors/` were dissolved when `src` was regrouped by feature); one class per command (merge file/folder, swap file/folder, extract before/after cursor/current selection/this heading/between horizontal rules, split-by-headings, split-by-headings-recursively), each extending an `@mnaoumov/obsidian-lib` command-handler base.
  - `styles/` — `main.scss` plus the `SCSS` module type declaration.
- **`main` field** points to `src/main.ts` (Obsidian plugin source entry; built artifact is `dist/build/main.js`, not published to `npm`).

Another file whose workings are not obvious is described in the topic file of its subject, or in the comment at its top.

## Rules that hold in every edit

The reasons are in the topic file each rule links.

1. A command changes existing notes and folders inside `runLockedTransaction`, through its `vaultTransaction`, so that a cancel or an error rolls the whole operation back. `processFrontMatter` writes outside the transaction ([locking.md](docs/agents/locking.md)).
2. A command names its `CommandCategory` wherever it asks `isPathIgnored`, `isEditorCommandBlocked` or `isFileOrFolderCommandBlocked`. The content lists filter picker entries, destinations and the contents a folder operation sweeps up. They never refuse the note or folder a command is run on, except a folder that is itself the destination (`Create empty note in folder...`, `Create folder with notes...`) ([path-filters.md](docs/agents/path-filters.md)).
3. A setting whose default keeps the old behavior needs no migration. A key that is renamed, split or retired gets one in `registerLegacySettingsConverters` of `src/settings/plugin-settings-component.ts`.
4. Every `ConfirmDialogModal` opens through `openConfirmDialogModal`, never `openModal` ([modals.md](docs/agents/modals.md)).
5. In a dialog or a notice, a note is a link (`renderInternalLink`) only while it exists, because a click on a link to a missing note creates it. A path that does not exist yet is shown as code ([modals.md](docs/agents/modals.md), [operation-notices.md](docs/agents/operation-notices.md)).
6. `Templater` is reached only through `resolveTemplaterPluginApi`, never through `app.plugins` ([templates.md](docs/agents/templates.md)).
7. A new sort of names or paths uses `compareNatural`, not a plain `localeCompare` ([folder-merge.md](docs/agents/folder-merge.md)).
8. The `*-api/` folders under `src/integrations/` are copies from other plugins' repositories. Refresh them from there and never edit them here ([plugin-integrations.md](docs/agents/plugin-integrations.md)).
9. Text a user reads says "properties", never "frontmatter" ([demo-vault.md](docs/agents/demo-vault.md)).
10. A plugin's name in a notice or a settings description is shown as code through `appendCodeBlock`, never left inside a string ([templates.md](docs/agents/templates.md)).
11. All `*.desktop.integration.test.ts` suites share one Obsidian and one vault. A suite sets vault config through `lib.useVaultConfig`, and restores every plugin setting it changes ([integration-tests.md](docs/agents/integration-tests.md)).
