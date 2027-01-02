# Create or merge when splitting

Every split or extract does one of two things with the target you pick: it **creates** a new note, or it **merges** the extracted content into a note that already exists. The switch at the top of the picker says which — before, you had to infer it from what you happened to type.

## Try it

There is a note next door called [Split merge target](<../Materials/10 Create or merge when splitting/Split merge target.md>). It already exists, which is what makes the two modes tell different stories about the same typed name.

1. Select the line below the horizontal rule.
2. Run `Extract current selection...`.
3. The switch reads `Create`. Type `Split merge target` and press `Enter` — you get a **second**, numbered note beside the existing one. Undo it (`Ctrl+Z`) and come back.
4. Run the command again, flip the switch to `Merge` (or press `Alt+M`), type `Split merge target`, pick it from the list and press `Enter`. This time the text lands **inside** the existing note.

The first two buttons do steps 1 and 2, each opening the picker with the switch already where that step wants it — they set **Default split target mode**, which is what the picker opens in. The third puts this note and **Split merge target** back, deletes a note the `Create` run made, and sets the picker back to opening in `Create`.

```codescript-toolkit-button
---
caption: Extract the line with the switch on Create
---
const demo = require('/demoSetup.ts');
await demo.changeSettings(app, { defaultSplitTargetMode: 'Create' });
await demo.runCommand(app, { commandId: 'extract-current-selection', notePath: '03 Split/10 Create or merge when splitting.md', selection: 'Extract me twice — once in each mode — and watch the same name mean two different things.' });
```

```codescript-toolkit-button
---
caption: Extract the line with the switch on Merge
---
const demo = require('/demoSetup.ts');
await demo.changeSettings(app, { defaultSplitTargetMode: 'Merge' });
await demo.runCommand(app, { commandId: 'extract-current-selection', notePath: '03 Split/10 Create or merge when splitting.md', selection: 'Extract me twice — once in each mode — and watch the same name mean two different things.' });
```

```codescript-toolkit-button
---
caption: Put the line and Split merge target back
---
const demo = require('/demoSetup.ts');
await demo.changeSettings(app, { defaultSplitTargetMode: 'Create' });
await demo.resetDemo(app, ['03 Split/10 Create or merge when splitting.md', 'Materials/10 Create or merge when splitting', 'Split merge target.md']);
```

---

Extract me twice — once in each mode — and watch the same name mean two different things.

## What each mode offers

| | `Create` | `Merge` |
| --- | --- | --- |
| The list | your notes, as path autocomplete — `Tab` completes a folder, `Enter` always creates | only notes that exist; nothing that would create one |
| `Enter to create` row | yes | no |
| Unresolved links | offered, per `Allow split into unresolved path` | never (they are notes that do not exist yet) |
| The current note | not offered | offered, per `Should offer the current note when splitting` |

That last row is worth knowing: extracting into the note you are already in — the `Enter` / `Shift+Enter` same-note move of [05 Extract selection](<../02 Extract/05 Extract selection.md>) — is a merge into an existing note, so it lives in `Merge`.

## Keys and defaults

- `Alt+M` flips the switch without reaching for the mouse.
- `Mod+Enter` still forces a creation from whatever you typed — and moves the switch to `Create` as it does so, so the switch is never telling you one thing while the picker does another.
- **Default split target mode** (under `Split/extract` in the settings) decides which mode the picker opens in. It defaults to `Create`.
- The picker **remembers** where you left it: choose a target in `Merge` and the next extract opens in `Merge`, because choosing writes the mode back into **Default split target mode**. The two flows that show no switch — a heading-driven split that never opens the picker, and `Create empty note at cursor...`, which has nothing to merge — save nothing, so neither can reset your mode from a screen you never saw.
- `Treat title as path` (`Alt+2`) and `Allow split into unresolved path` (`Alt+6`) only mean something while a note is being created, so `Merge` greys them out and gives your choices back on the way out.
- The box has the cursor the moment the picker opens, however you got there — including the `Switch to extract` button on the smart cut & paste notice.
- Flipping the switch leaves the cursor in the box, whether you clicked it or pressed `Alt+M`, so you can keep typing straight away. The box holds what that mode last had in it, and the cursor goes to the end of it.
- **[Should show per-operation option overrides](<../10 UI/36 Settings.md>)** does not touch this switch. It hides the other per-operation controls, but the switch says what the picker is about to do rather than overriding a default — and with it hidden there was no way to see the mode you were in, which made every row in the picker look broken.

## The box is remembered per mode

The two modes ask for different things — a name to invent, or a note to find — so each keeps its own text.

- Extracting a heading seeds the box with the heading name. That name belongs to `Create`: flip to `Merge` and the box is **empty**, ready for you to search, instead of holding a name you have to erase first.
- Flip back and the heading name is there again — and so is anything you typed over it, because each mode gives back what **you** last left in it rather than re-seeding on top of your own typing.
- `Mod+Enter` is the exception, and deliberately so: it says "what I just typed is a new note's name", so that text travels with the switch into `Create` instead of being swapped out.
- If your `Default split target mode` is `Merge`, the picker opens empty for the same reason.

## Spell check follows the same split

Because `Create` is a name you are **writing** and `Merge` is a note you are **finding**, the box is spell-checked in `Create` and not in `Merge`. It switches over with `Alt+M`, along with everything else.

In `Create` it follows your own `Editor > Spellcheck` setting, exactly like the name prompts in [22 Create folder with notes](<../06 Folder operations/22 Create folder with notes.md>) and like Obsidian's own inline title and file-explorer rename. With it on, a misspelled name gets the red squiggle and right-clicking offers the usual suggestions and `Add to Dictionary`; with it off, nothing is checked anywhere. `Merge` stays unchecked either way, so half-typed search fragments never get squiggles.

One thing to know if you use `Treat title as path`: the whole path is checked, folder names included, because the box holds one string and there is no way to spell-check only its last segment.
