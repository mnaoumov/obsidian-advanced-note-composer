# Extract between horizontal rules

Extract the block of content **between the horizontal rules closest to the cursor** into its own note - no manual selection needed, which is especially handy on mobile. The bounding rules stay put.

The rules can be written as `---`, `***`, `___`, or their spaced/longer variants (`- - -`). Obsidian's own parser is used to find them, so `---` inside a code block and the `---` lines around the properties are never mistaken for a rule.

## Try it

1. Put the cursor anywhere inside the **middle** section below ("Section to extract").
2. Run `Extract between horizontal rules...`.
3. Confirm - a new note is created with just that section's content, a link is left in its place, and the `---` rules stay exactly where they were.

The note's start and end act as boundaries too: with the cursor in the closing section below the last rule, everything from that rule to the end of the note is extracted. (With the cursor above the *first* rule, everything from the top of the note - including this heading - down to that rule would be taken, so the middle section is the tidiest one to try first.)

The first button below does steps 1 and 2: it puts the cursor in the middle section's body and runs the command, so the picker is waiting for a name. The second puts the section back here; the note you created keeps its copy.

```codescript-toolkit-button
---
caption: Extract the block between the rules
---
await require('/demoSetup.ts').runCommand(app, { commandId: 'extract-between-horizontal-rules', cursorBefore: 'moves to the new note when the cursor is here', notePath: '02 Extract/08 Extract between horizontal rules.md' });
```

```codescript-toolkit-button
---
caption: Put the extracted block back
---
await require('/demoSetup.ts').resetDemo(app, ['02 Extract/08 Extract between horizontal rules.md']);
```

---

## Section to extract

This section - and only this section, everything between the two rules - moves to the new note when the cursor is here. The rules above and below it remain behind.

---

Closing paragraph below the last rule. With the cursor here, everything from the last rule to the end of the note is extracted.

## Good to know

- The bounding rules themselves stay in place
  - only the content between them moves.
- With the cursor **on** a rule line
  - the block *below* that rule is extracted.
- In a note with no horizontal rules
  - the command is not offered at all.

It runs the same extraction workflow as every other `Extract ...` command — the target picker, relative-link fixing, footnotes, properties, templating, and the residual left behind by [07 Text after extraction](<../02 Extract/07 Text after extraction.md>).
