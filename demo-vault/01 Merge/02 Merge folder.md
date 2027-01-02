# Merge folder

Merge **every note in a folder** into a single target note, in order.

## Try it

1. Open any note inside the `Merge folder` folder - for example [Chapter 1](<../Materials/02 Merge folder/Merge folder/Chapter 1.md>).
2. Run `Merge current folder with another folder...`.
3. Pick a target folder (or a new one) and confirm.

The first button below does steps 1 and 2: it opens **Chapter 1** and runs the command, so the folder picker is waiting for you.

```codescript-toolkit-button
---
caption: Merge the chapters' folder into another folder
---
await require('/demoSetup.ts').runCommand(app, { commandId: 'merge-folder', notePath: 'Materials/02 Merge folder/Merge folder/Chapter 1.md' });
```

The chapters - [Chapter 1](<../Materials/02 Merge folder/Merge folder/Chapter 1.md>), [Chapter 2](<../Materials/02 Merge folder/Merge folder/Chapter 2.md>), and [Chapter 3](<../Materials/02 Merge folder/Merge folder/Chapter 3.md>) - are combined into [Book](<../Materials/02 Merge folder/Merge folder/Book.md>). Watch the `chapter` tags collapse according to your properties merge strategy, and the footnote in Chapter 3 stay intact.

The button below brings the `Merge folder` folder back the way it shipped. What the merge wrote into the folder you picked stays there.

```codescript-toolkit-button
---
caption: Put the chapters back
---
await require('/demoSetup.ts').resetDemo(app, ['Materials/02 Merge folder']);
```

## Options

The confirmation step lets you include child folders and parent folders. Toggle **Should include child folders when merging folders** and **Should include parent folders when merging folders** in **Settings → `Advanced Note Composer`** to change the defaults.

## Land in the merged folder

Turn on **Should open the first note after merging folders** and the merge finishes by opening the first note of the destination folder, so you end up where everything went instead of on a note that no longer exists.

"First" is what the file explorer shows first: the destination folder's own notes, ordered naturally (`5.` before `30.`), and only if it holds none, the first note of its first sub-folder. Notes that were already in the destination count too - the point is where the folder starts, not which note the merge happened to process first. A destination holding no note at all opens nothing.

Exactly one note is opened, once the whole merge has landed. The merged notes are never opened on the way there, whatever **Should open note after merge** says - that would flicker the active tab through every one of them.

```codescript-toolkit-button
---
caption: Open the first note after merging folders
---
await require('/demoSetup.ts').changeSettings(app, { shouldOpenFirstNoteAfterMergingFolder: true });
```

```codescript-toolkit-button
---
caption: Stop opening a note after merging folders
---
await require('/demoSetup.ts').changeSettings(app, { shouldOpenFirstNoteAfterMergingFolder: false });
```

A markdown file that is really an attachment — an `Excalidraw` drawing stored as `sketch.excalidraw.md`, per **Attachment extensions** — is moved into the destination like any other attachment rather than merged into a note. See [03 Merge folder into single file](<../01 Merge/03 Merge folder into single file.md>).

## Excluded items

By default, folder merge **skips** items whose path is excluded/ignored in the plugin settings and reports them in a notice, so no stray empty target is left behind. Turn on **Should always merge excluded items** to move and merge those items too (no "ignored" notice). Manual equivalent: toggle **Should always merge excluded items** in **Settings → `Advanced Note Composer`**.

The **destination** is a separate question: an excluded folder is offered in the picker only while **Should offer excluded paths as merge destinations** is on, whatever the setting above is set to. See [26 Block commands on excluded paths](<../08 Include and exclude/26 Block commands on excluded paths.md>).

```codescript-toolkit-button
---
caption: Always merge excluded items
---
await require('/demoSetup.ts').changeSettings(app, { shouldAlwaysMergeExcludedItems: true });
```

```codescript-toolkit-button
---
caption: Skip excluded items again
---
await require('/demoSetup.ts').changeSettings(app, { shouldAlwaysMergeExcludedItems: false });
```

## Keeping folders separate

Some folders are not meant to be poured together, however alike their names. List a folder name under **Folder names to keep separate** and a merge will never combine it with a folder of the same name in the destination - the incoming one arrives numbered instead, bringing everything under it along.

With `B` listed, merging `A` (holding `A/B/C`) into an `E` that already holds `E/B/F` leaves you `E/B 1/C` beside the untouched `E/B/F`. Without it, the two `B` folders become one.

Each entry is a folder name on its own line, or a `/regular expression/` matched against the name - not the path, so it applies at every depth. A regular expression is unanchored, so `/^Archive$/` is the form that matches that one name and nothing else.

Nothing is skipped here: every listed folder is still merged, only under another name. Which notes and folders a merge may touch at all is **Merge include paths** / **Merge exclude paths** instead.

```codescript-toolkit-button
---
caption: Keep folders named B separate
---
await require('/demoSetup.ts').changeSettings(app, { keepSeparateFolderNames: ['B'] });
```

To scope the rule to a place rather than a name, use **Folder paths to keep separate** (`keepSeparateFolderPaths`) instead. Its entries take the same forms as the include/exclude path lists, and ignore letter case: a plain path or a glob covers the folders it names and everything under them, and a `/regular expression/flags` is tested against the full path. A folder is kept separate when either list matches it.

Each path is checked at both ends of the merge. With `E` listed, nothing merged into `E` is ever combined with a same-named folder anywhere under it. With `A` listed, nothing coming out of `A` is, wherever `A` is merged. `/^E\/[^/]+$/` narrows it to the folders directly inside `E`.

```codescript-toolkit-button
---
caption: Keep folders inside E separate
---
await require('/demoSetup.ts').changeSettings(app, { keepSeparateFolderPaths: ['E'] });
```

The block below empties both lists again, so same-named folders combine as they do by default.

```codescript-toolkit-button
---
caption: Clear both keep-separate lists
---
await require('/demoSetup.ts').changeSettings(app, { keepSeparateFolderNames: [], keepSeparateFolderPaths: [] });
```
