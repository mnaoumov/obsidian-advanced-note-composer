# Templates

Merged and split content can be wrapped in a **template**. Templates support tokens that are filled in at merge/split time.

## Tokens

- `{{content}}`
  - the extracted or merged text (**required** in every non-empty template).
- `{{fromTitle}}` / `{{fromPath}}`
  - the source note's title / path.
- `{{newTitle}}` / `{{newPath}}`
  - the destination note's title / path.
- `{{fromParentFolder}}` / `{{newParentFolder}}`
  - the source / destination note's parent folder name. `{{parentFolder}}` is an alias for `{{newParentFolder}}`.
- `{{date:FORMAT}}` / `{{time:FORMAT}}`
  - the current date / time, formatted with a [moment.js](https://momentjs.com/docs/#/displaying/format/) format string.

### Folder tokens

The tokens of `Create folder with notes...` work here too, naming **the folder the new note ends up in** - which with **Should split into folder** on is the folder the split just created:

- `{{folderName}}` / `{{folderPath}}`
  - that folder's name / full path.
- `{{safeFolderName}}`
  - its name without its number.
- `{{index}}`
  - the number itself (empty when it has none; `{{index:000}}` zero-pads).
- `{{parentFolderPath}}`
  - the same folder's path, so `{{parentFolder}}` / `{{parentFolderPath}}` name the same folder.

`{{safeFolderName}}` and `{{index}}` both read the number back through **Reordered folder name template**, so however you write your numbering, every command agrees.

`{{rawFolderName}}` and `{{file}}` are **not** available here: a split has no folder-name prompt, and it writes one note rather than several. See [22 Create folder with notes](<../06 Folder operations/22 Create folder with notes.md>) for the command those two belong to, and [11 Split into folder](<../03 Split/11 Split into folder.md>) for the setting that gives a split a folder of its own.

There are three base template settings: **Merge template**, **Split template**, and **Smart cut & paste template**. Empty templates fall back up the chain: smart cut and paste falls back to split, which falls back to merge.

### Properties in a template

A template may start with its own properties block. Those properties are merged into the destination note, with the tokens filled in, so `index: {{index}}` or `aliases: [{{safeFolderName}}]` work like any other token.

A `title` written there wins on a note the operation **creates**. It replaces the title **Title property mode** gave the note, and any `title` carried over from the source. A note that already existed keeps its own `title`, so a merge template cannot rename every note you merge into.

### `{{content}}` in a note created from nothing

**Split template** also fills the notes the two create commands make — see [37 Create empty note](<../02 Extract/37 Create empty note.md>). Nothing was extracted there, so `{{content}}` interpolates to nothing and instead marks **where the cursor goes** in the created note. Two differences from the chain above: an empty **Split template** does *not* fall back to **Merge template** (the note is simply left empty), and for `Create empty note in folder...` the `{{fromTitle}}` / `{{fromPath}}` / `{{fromParentFolder}}` tokens come out empty, because that note was not split out of any note.

### Templater commands

With [Templater](https://silentvoid13.github.io/Templater/) installed and **Should run templater on destination file** on, a template may also hold `Templater` commands such as `<% tp.date.now("YYYY-MM-DD") %>`. They run once the note holds the template, in every split — including `Split note by headings recursively...`, `Split heading recursively...` and `Create empty note in folder...`, which fill the template in after the notes exist.

`<% tp.file.cursor() %>` works too. The note is usually not open while `Templater` fills it, so the marker stays in the note until you open it; then the caret jumps there and the marker goes, just as when `Templater` creates a note itself. `Templater`'s own **Automatic jump to cursor** setting has to be on for that, as it does for `Templater`'s own notes.

Smart cut and paste can also be templated **per direction** - see [25 Smart cut and paste](<../07 Smart cut and paste/25 Smart cut and paste.md>).

## Try it

The button below sets a **Merge template** that stamps a heading and date onto merged content. Manual equivalent: paste the same template into **Merge template** in **Settings → `Advanced Note Composer`**. Then run `Merge current file with another file...` from any note and inspect the result.

```codescript-toolkit-button
---
caption: Set a dated merge template
---
await require('/demoSetup.ts').changeSettings(app, { mergeTemplate: '\n\n## Merged from {{fromTitle}} ({{date:YYYY-MM-DD}})\n\n{{content}}' });
```

To restore the default, set the template back to `\n\n{{content}}`.

```codescript-toolkit-button
---
caption: Restore the default merge template
---
await require('/demoSetup.ts').changeSettings(app, { mergeTemplate: '\n\n{{content}}' });
```
