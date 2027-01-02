# Change target

**Every** confirmation dialog this plugin opens carries a **Change target** button (or press `Alt+C`), so you can redirect an operation without cancelling it and triggering it again from the start.

Where the operation already asked you to pick a target, the button reopens that picker — preselected with your previous choice for the split and merge-file pickers. Where the target was decided *for* you, the button opens a folder picker and the dialog re-renders around your choice.

## Try it

1. Open [Note to redirect](<../Materials/34 Change target/Note to redirect.md>) and run `Merge current file with another file...`.
2. Pick [First choice](<../Materials/34 Change target/First choice.md>) and let the confirmation dialog appear.
3. Click **Change target** (or press `Alt+C`) — the picker comes back with your previous choice already selected.
4. Pick [Second choice](<../Materials/34 Change target/Second choice.md>) and confirm. The merge lands in the note you chose second.

The first button below does step 1. The second puts all three notes back after the merge.

```codescript-toolkit-button
---
caption: Merge Note to redirect into another note
---
await require('/demoSetup.ts').runCommand(app, { commandId: 'merge-file', notePath: 'Materials/34 Change target/Note to redirect.md' });
```

```codescript-toolkit-button
---
caption: Put Note to redirect back
---
await require('/demoSetup.ts').resetDemo(app, ['Materials/34 Change target']);
```

Dismissing the picker means "never mind": you go back to the same confirmation dialog with the target unchanged, rather than losing the operation.

## What it picks, per operation

| Operation | What **Change target** picks |
| --- | --- |
| Split / extract, merge file, merge folder, swap file, swap folder, move folder | the original target picker, reopened |
| `Extract this heading...`, `Split note by headings` | the split target picker, which these normally skip — seeded with the heading |
| `Flatten folder` (all variants) | the folder the children are promoted into, instead of the folder's own parent |
| `Create folder with notes...` | the folder the new folder is created in; the name, numbering and note previews are all recomputed for it |
| `Merge folder into single file` | the folder the merged note lands in, overriding **Merge folder into file location** for this run only |
| `Split note by headings recursively`, `Split heading recursively` | the folder the produced tree is rooted in |

The notes for those operations are [20 Flatten folder](<../06 Folder operations/20 Flatten folder.md>), [03 Merge folder into single file](<../01 Merge/03 Merge folder into single file.md>), [13 Split headings recursively](<../03 Split/13 Split headings recursively.md>), [22 Create folder with notes](<../06 Folder operations/22 Create folder with notes.md>) and [14 Split heading recursively](<../03 Split/14 Split heading recursively.md>).

A dialog you have parked can be brought back the same way — see [32 Minimizing dialogs](<../10 UI/32 Minimizing dialogs.md>).
