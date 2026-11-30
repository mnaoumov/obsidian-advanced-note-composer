# Extract heading

Extract a heading **and everything under it** into its own note, named after the heading.

## Try it

1. Click **anywhere inside the body** of the `## Ideas worth their own note` section below - for example, in the middle of the paragraph. You do **not** have to put the cursor on the `##` heading line itself (issue #143): anywhere within the section works.
2. Run `Extract this heading...`.
3. Confirm - a new note named `Ideas worth their own note` is created with that section's content, and a link is left here.

The first button below does steps 1 and 2 — it puts the cursor in the middle of that section's body, not on its heading, and runs the command — so the picker is waiting with the heading's name already typed. The second puts the section back and deletes the note it became.

```code-button
---
caption: Extract the heading the cursor is in
---
await require('/demoSetup.ts').runCommand(app, { commandId: 'extract-this-heading', cursorBefore: 'Put your cursor right here', notePath: '02 Extract/06 Extract heading.md' });
```

```code-button
---
caption: Put the section back
---
await require('/demoSetup.ts').resetDemo(app, ['02 Extract/06 Extract heading.md', 'Ideas worth their own note.md']);
```

## Keep the heading, extract its content

`Extract this heading's content...` does the same from anywhere in the section, but leaves the heading line here and extracts only what is under it (discussion #310). The new note is still named after the heading, and the link goes right under the heading. Merging that note back with `Merge current file with another file...` puts the content under the heading again.

The first button below runs it with the cursor in the `## A heading that stays` section further down. The second puts the section back and deletes the note.

```code-button
---
caption: Extract the content of the heading the cursor is in
---
await require('/demoSetup.ts').runCommand(app, { commandId: 'extract-this-heading-content', cursorBefore: 'Only this body moves', notePath: '02 Extract/06 Extract heading.md' });
```

```code-button
---
caption: Put the content back
---
await require('/demoSetup.ts').resetDemo(app, ['02 Extract/06 Extract heading.md', 'A heading that stays.md']);
```

## Right-click with a selection

Select some text first and right-click it: `Extract this heading...` is **not** in the menu (issue #188). A selection is a question about the selection, so `Extract current selection...` is what you get. Click once to drop the selection and the heading command is back — still from anywhere inside the section.

The same rule governs the other two whole-note commands, so with a selection active the editor menu offers only what acts on a selection. Three commands step aside:

- `Extract this heading...`
- [`Split heading recursively...`](<../03 Split/14 Split heading recursively.md>)
- [`Split note by headings recursively...`](<../03 Split/13 Split headings recursively.md>)

This affects the **editor's right-click menu only**. All three stay in the command palette and on any hotkey you assigned, selection or not — nothing you can do today stops working.

Two related rules are unchanged: `Split note by headings - H<n>` (and its `content` variant) is offered whenever the cursor or selection sits anywhere inside a heading of that level, and `Extract this heading...` — with nothing selected — works from anywhere inside a heading's section rather than only from the heading line. `Split heading recursively...` resolves its heading the same way.

## Turn the heading's block metadata into properties

With [Advanced Metadata Cache](https://github.com/mnaoumov/obsidian-advanced-metadata-cache) installed and its `Block metadata` module on, a heading can carry its own properties in a [block metadata](https://mnaoumov.dev/obsidian-advanced-metadata-cache/guides/block-metadata/) code block right under it. Once that heading becomes a note of its own, the note is what the block described, so the picker's `Convert block metadata to properties` checkbox (`Alt+8`) makes the block the new note's properties instead of keeping it under the heading:

<!-- obsidian-dev-toolkit-disable demo-vault-validation/no-wikilinks -- the link sits in a code sample, but the fence scan reads the nested fence as the end of the outer one -->
````markdown
## Example
```advanced-metadata-cache
status: done
related: "[[Other note]]"
```

Text...
````
<!-- obsidian-dev-toolkit-enable demo-vault-validation/no-wikilinks -->

becomes a note whose properties are `status: done` and a `related` link to `Other note`, with the heading and its text below them. Only the block right under the extracted heading moves (with only blank lines between). A block under a sub-heading, or after a paragraph, still describes something that stays a block of the new note, so it stays. `Extract this heading's content...` converts the block its content starts with, since that content is what the heading described.

The block moves only when the split creates its note. A split into an existing note keeps it, because the heading stays a heading there. A block whose YAML does not hold a list of properties is kept as it is, and a notice says so. The properties go through the same frontmatter merge as anything else the split brings, so a quoted link stays a link.

**Should convert block metadata to properties by default** (under `Frontmatter`, `Frontmatter properties`, off by default) sets the checkbox, and is what the splits that skip the picker use: `Should split headings automatically`, `Split note by headings - H<n>` and the recursive splits, where each note created takes its own heading's block. Without `Advanced Metadata Cache`, or with its module off, both are disabled. This is the reverse of the merge picker's `Convert source properties to block metadata` (see [01 Merge file](<../01 Merge/01 Merge file.md>)).

## Ideas worth their own note

This whole section - heading and body - becomes a separate note. Put your cursor right here, on this body line, and the extraction still grabs the entire section. The heading text becomes the new note's title, so invalid characters and slashes matter here (see [28 Invalid titles](<../09 Titles, links and frontmatter/28 Invalid titles.md>) and [29 Treat title as path](<../09 Titles, links and frontmatter/29 Treat title as path.md>)).

## A heading that stays

Only this body moves when you run `Extract this heading's content...` here. The heading line above stays in this note, with a link to the new note under it.

## Another section

This section stays behind, because only the heading the cursor is in gets extracted.
