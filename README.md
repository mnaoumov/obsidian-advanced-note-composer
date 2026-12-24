# Advanced Note Composer

[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-ffdd00?logo=buy-me-a-coffee&logoColor=black)](https://www.buymeacoffee.com/mnaoumov) [![GitHub release](https://img.shields.io/github/v/release/mnaoumov/obsidian-advanced-note-composer)](https://github.com/mnaoumov/obsidian-advanced-note-composer/releases) [![Obsidian downloads](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fobsidianmd%2Fobsidian-releases%2Fmaster%2Fcommunity-plugin-stats.json&query=%24%5B%27advanced-note-composer%27%5D.downloads&label=Obsidian%20downloads)](https://community.obsidian.md/plugins/advanced-note-composer) [![Minimum Obsidian version](https://img.shields.io/github/manifest-json/minAppVersion/mnaoumov/obsidian-advanced-note-composer?label=Obsidian)](https://github.com/mnaoumov/obsidian-advanced-note-composer/blob/main/manifest.json) [![Coverage: 100%](https://img.shields.io/badge/coverage-100%25-brightgreen)](https://github.com/mnaoumov/obsidian-advanced-note-composer)

Merges, splits and extracts notes, folders and selections without breaking a single link, as the core `Note composer` does not.

<!-- markdownlint-disable MD033 -->

<a href="https://github.com/mnaoumov/obsidian-advanced-note-composer/blob/HEAD/images/films/split-recursively.mp4"><picture><source media="(prefers-reduced-motion: reduce)" srcset="https://raw.githubusercontent.com/mnaoumov/obsidian-advanced-note-composer/HEAD/images/films/split-recursively.png"><img src="images/films/split-recursively.gif" alt="One command turns a note's heading hierarchy into a tree of folders and notes" width="600"></picture></a>

<!-- markdownlint-enable MD033 -->

- Merge a note, several notes or a whole folder tree into one, with properties reconciled and attachments carried along.
- Extract a selection, a heading or a range into its own note, or split a note by headings into a nested folder tree.
- Mark text in one note and paste it at an exact spot in another, with links, footnotes and block references kept working.
- Flatten, move, reorder, renumber and bulk rename folders and notes, each operation undone whole if it fails.

## Quick start

1. Install the plugin from [the official Community Plugins repository](https://community.obsidian.md/plugins/advanced-note-composer) and enable it.
2. Put the cursor in a heading's section and run `Extract this heading...`: the section becomes its own note, with a link left in its place.

The documentation is an interactive demo vault, with buttons that set each setting and run each command for you. You can open it by:

1. [Browsing it online](https://mnaoumov.dev/obsidian-advanced-note-composer/), with nothing installed.
2. Running the `Advanced Note Composer: Open demo vault` command, on desktop.
3. Downloading `advanced-note-composer-demo-vault.zip` from the [Releases](https://github.com/mnaoumov/obsidian-advanced-note-composer/releases).

## Feature tour

### Merge

Merge a note into another, a folder into a folder, several notes at once, or a folder tree into one file with its sub-folders turned into headings. Properties are merged by the strategy you choose, attachments move with their notes, and every link to the merged note is pointed at the result.

<!-- markdownlint-disable MD033 -->

<a href="https://github.com/mnaoumov/obsidian-advanced-note-composer/blob/HEAD/images/screenshots/screenshot-desktop-5.png"><img src="images/screenshots/screenshot-desktop-5.png" alt="Merge this note into another" width="600"></a>

<!-- markdownlint-enable MD033 -->

More: [Merge file](https://mnaoumov.dev/obsidian-advanced-note-composer/vault/merge/merge-file/), [Merge folder into single file](https://mnaoumov.dev/obsidian-advanced-note-composer/vault/merge/merge-folder-into-single-file/)

### Extract and split

Extract a selection, a heading, the text between horizontal rules, or everything before or after the cursor, and leave a link, an embed or nothing behind. Split a note by a heading level, or its whole heading hierarchy into a folder tree, as the film above shows. Heading and block links follow the text they point at.

<!-- markdownlint-disable MD033 -->

<a href="https://github.com/mnaoumov/obsidian-advanced-note-composer/blob/HEAD/images/screenshots/screenshot-desktop-2.png"><img src="images/screenshots/screenshot-desktop-2.png" alt="Extract a heading into its own note, linked in place" width="600"></a>

<!-- markdownlint-enable MD033 -->

More: [Extract heading](https://mnaoumov.dev/obsidian-advanced-note-composer/vault/extract/extract-heading/), [Split headings recursively](https://mnaoumov.dev/obsidian-advanced-note-composer/vault/split/split-headings-recursively/)

### Headings

Reorder a note's sections by dragging whole subtrees, re-nest them, sort them by name or time, and number them. Rename a heading and every link to it follows.

<!-- markdownlint-disable MD033 -->

<a href="https://github.com/mnaoumov/obsidian-advanced-note-composer/blob/HEAD/images/screenshots/screenshot-desktop-3.png"><img src="images/screenshots/screenshot-desktop-3.png" alt="Reorder a note by moving whole sections" width="600"></a>

<!-- markdownlint-enable MD033 -->

More: [Reorder headings](https://mnaoumov.dev/obsidian-advanced-note-composer/vault/headings/reorder-headings/), [Rename heading](https://mnaoumov.dev/obsidian-advanced-note-composer/vault/headings/rename-heading/)

### Smart cut and paste

Mark a selection or a heading in one note, then move it to the top, the bottom, the cursor or under a picked heading of any note. The source note stays locked until the move is done or cancelled, so the marked text cannot change under it.

More: [Smart cut and paste](https://mnaoumov.dev/obsidian-advanced-note-composer/vault/smart-cut-and-paste/smart-cut-and-paste/)

### Folders, swaps and bulk renames

Flatten, move, reorder and renumber folders, rename a folder with its folder note, swap two files, folders or selections, and bulk rename a selection with find and replace, case changes and numbering. On desktop, each folder-wide operation can be recorded as its own `git` commit, so it can be reverted.

More: [Flatten folder](https://mnaoumov.dev/obsidian-advanced-note-composer/vault/folder-operations/flatten-folder/), [Bulk rename](https://mnaoumov.dev/obsidian-advanced-note-composer/vault/folder-operations/bulk-rename/), [Swap file](https://mnaoumov.dev/obsidian-advanced-note-composer/vault/swap/swap-file/)

## Documentation

- [Documentation](https://mnaoumov.dev/obsidian-advanced-note-composer/): the demo vault as a website, one guide per command.
- [Settings](https://mnaoumov.dev/obsidian-advanced-note-composer/vault/ui/settings/): every setting, and where to find it.
- [Replace the built-in Note composer](https://mnaoumov.dev/obsidian-advanced-note-composer/vault/ui/settings/): an opt-in setting on the `UI` page that makes the core `Note composer` commands, their hotkeys and their menu items hand over to this plugin.
- [Include and exclude paths](https://mnaoumov.dev/obsidian-advanced-note-composer/vault/include-and-exclude/block-commands-on-excluded-paths/): what each command category may touch, and where its commands are offered.
- [Titles, links and properties](https://mnaoumov.dev/obsidian-advanced-note-composer/vault/titles-links-and-frontmatter/relative-links/): how links, invalid titles, templates and properties are handled.
- [Debugging](https://mnaoumov.dev/obsidian-lib/guides/debugging/): debug messages for this plugin (id: `advanced-note-composer`) are hidden by default.
- [Changelog](https://github.com/mnaoumov/obsidian-advanced-note-composer/blob/HEAD/CHANGELOG.md)
- [Contributing](https://github.com/mnaoumov/obsidian-advanced-note-composer/blob/HEAD/CONTRIBUTING.md)
- [Beta versions](https://github.com/mnaoumov/obsidian-advanced-note-composer/releases): install the latest beta with [BRAT](https://community.obsidian.md/plugins/obsidian42-brat), by clicking [Install via BRAT](https://intradeus.github.io/http-protocol-redirector?r=obsidian://brat?plugin=https://github.com/mnaoumov/obsidian-advanced-note-composer).

## See also

[My other Obsidian resources](https://mnaoumov.dev/obsidian/)

| Plugin | Features | How `Advanced Note Composer` differs |
| --- | --- | --- |
| [`Advanced Merger`](https://community.obsidian.md/plugins/advanced-merger) | Merges a folder into one export document | Overlaps on folder merging; subfolders become headings; the result stays a vault note |
| [`Dualyze Structure`](https://community.obsidian.md/plugins/dualyze-structure) | Splits each `##` section into a note; `parent` property; index note; `Mermaid` knowledge map | Overlaps on splitting by heading; any heading level or the whole hierarchy; no map |
| [`Index Note Splitter`](https://community.obsidian.md/plugins/index-note-splitter) | Linked section notes; source becomes an index | Overlaps on splitting; link, embed or nothing in place of each part |
| [`Link Maintainer`](https://community.obsidian.md/plugins/link-maintainer) | Updates block references after text is moved to another note | Covers part of it: heading and block links follow every split, extract and merge automatically |
| [`Merge And Open Target`](https://community.obsidian.md/plugins/merge-open-target) | Merges a note or a selection into another and opens it; AI target suggestions | Overlaps on merging; also folders and property merge strategies; no AI suggestions |
| [`Merge as Alias`](https://github.com/Quietbyday/obsidian-merge-as-alias) | Merges a note and adds its name to the target's aliases; links keep the old name as text | Overlaps on merging; links keep the old name as text too; does not add an alias |
| [`Merge Notes`](https://community.obsidian.md/plugins/merge-notes) | Merges selected notes | Broader merge scope: folders, property merge strategies and attachments |
| [`Note Refactor`](https://community.obsidian.md/plugins/note-refactor-obsidian) | Extracts selections; splits notes | Broader editing scope: also merges, swaps and moves notes, folders and selections |
| [`Note Refactor Next`](https://community.obsidian.md/plugins/note-refactor-next) | Maintained `Note Refactor` continuation; extraction and splitting | Broader editing scope: also merges, swaps and moves |
| [`Note Refactor Plus`](https://community.obsidian.md/plugins/note-refactor-plus) | Named extraction profiles; per-profile templates, folders, names and link styles | Overlaps on extraction; one extraction configuration; also merges, swaps and moves |
| [`Note Splitter`](https://community.obsidian.md/plugins/note-splitter) | Splits notes at a delimiter | Alternative splitting: headings; optional recursive folder tree |
| [`Notes Merger`](https://community.obsidian.md/plugins/notes-merger) | Merges notes listed in an index | Alternative merge inputs: notes, folders and selections |
| [`Power Merge Notes`](https://community.obsidian.md/plugins/power-merge-notes) | Heading-wise merge; properties and `Dataview`; duplicate cleanup | Overlaps on merging; also extracts, splits and swaps |
| [`SimpleMerge`](https://community.obsidian.md/plugins/simple-merge) | Compiles the notes an index links into one document; live re-sync | Alternative merge inputs: notes, folders and selections; the merge moves content rather than compiling a copy |
| [`Split by Heading`](https://community.obsidian.md/plugins/split-by-heading) | One note per heading of a chosen level; merges linked notes back | Overlaps on splitting by heading; also a recursive folder tree; merges back one note at a time |
| [`Splitsmith`](https://community.obsidian.md/plugins/splitsmith) | Splits by heading, delimiter, cursor or selection; AI cut suggestions; checks the split rebuilds the original | Overlaps on splitting and extraction; also merges, swaps and moves; no AI |
| [`Text Mover`](https://community.obsidian.md/plugins/text-mover) | Moves text under a heading of this or another note, or into a daily note | Overlaps on moving text under a picked heading, which `Move selection under heading...` ports; no daily-note destination |
| [`Text Transporter`](https://community.obsidian.md/plugins/obsidian42-text-transporter) | Copies, moves and links text, lines and blocks | Overlaps on text moves; also handles whole notes, headings and folders |

Last searched for similar plugins on 2026-11-21.

## Support

<!-- markdownlint-disable MD033 -->

<a href="https://www.buymeacoffee.com/mnaoumov" target="_blank"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy Me A Coffee" height="60" width="217"></a>

<!-- markdownlint-enable MD033 -->

### Filing an issue (for AI agents and humans)

Open issues through the [issue forms](https://github.com/mnaoumov/obsidian-advanced-note-composer/issues/new/choose), not as blank issues.

To report a bug from inside Obsidian, run the `Advanced Note Composer: Report a bug` command. It opens the bug form with the plugin version, the Obsidian version and your operating system already filled in. `Advanced Note Composer: Request a feature` opens the feature request form with the plugin version filled in, and `Advanced Note Composer: Start a discussion` opens a new question in the repository's Discussions.

Filing from the CLI or the API (`gh issue create --body`, or an AI agent filing for you) skips the form, and `gh issue create --template` cannot load an issue form. In that case, open the matching form in [`.github/ISSUE_TEMPLATE/`](https://github.com/mnaoumov/obsidian-advanced-note-composer/tree/HEAD/.github/ISSUE_TEMPLATE), copy every field as a `### <label>` heading in the form's order, and fill in each one. Always state the plugin version, the Obsidian version and your operating system.

## License

© [Michael Naumov](https://github.com/mnaoumov/)
