# Replace the built-in Note composer

Obsidian's own `Note composer` core plugin has three commands: `Merge current file with another file...`, `Extract current selection...` and `Extract this heading...`. This plugin has commands that do the same and more, so with both enabled the command palette lists each twice, and a hotkey you set on a core command keeps opening the core one.

`Replace the built-in Note composer`, on the `UI` page of the plugin settings, hands those three over to this plugin:

| Core command | Opens instead |
| --- | --- |
| `Note composer: Merge current file with another file...` | `Merge current file with another file...` |
| `Note composer: Extract current selection...` | `Extract current selection...` |
| `Note composer: Extract this heading...` | `Extract this heading...` |

While it is on:

1. Every hotkey on a core command opens this plugin's command, so the keys you already know keep working.
2. The command palette lists only this plugin's three, not the core duplicates.
3. The core plugin's own menu items are hidden: `Merge file with...` in the file explorer menu, its merge entry for several selected notes, and its `Extract current selection...` and `Extract this heading...` in the editor menu.

It is **off** by default, because turning it on moves your hotkeys. Instead, the first time the plugin loads with the core plugin enabled, a notice offers three choices: replace the core commands (recommended), disable the core plugin, or keep both. The answer is remembered, so the notice is shown once.

Your hotkeys stay where you set them: `Settings -> Hotkeys` still lists the core commands with their keys, and turning the setting off makes those keys open the core commands again.

## Try it

1. Turn the setting on.
2. Right-click this note in the file explorer: the core `Merge file with...` item is gone, and this plugin's merge is still there.
3. Turn the setting off again, and the core item is back.

The first button turns the setting on and opens this note's file menu, and the second turns it off again.

```codescript-toolkit-button
---
caption: Replace the core commands and show this note's menu
---
await require('/demoSetup.ts').changeSettings(app, { shouldReplaceNoteComposer: true });
require('/demoSetup.ts').showFileMenu(app, ['10 UI/48 Replace the built-in Note composer.md'], codeButtonContext.buttonEl);
```

```codescript-toolkit-button
---
caption: Turn the replacement off
---
await require('/demoSetup.ts').changeSettings(app, { shouldReplaceNoteComposer: false });
require('/demoSetup.ts').showFileMenu(app, ['10 UI/48 Replace the built-in Note composer.md'], codeButtonContext.buttonEl);
```

## What it does not change

1. **The core plugin itself.** It stays enabled until you disable it in `Settings -> Core plugins`; this plugin does not need it.
2. **Its ribbon button and settings.** Those belong to the core plugin and are left alone.

## Where the key lives

`shouldReplaceNoteComposer` — see [36 Settings](<./36 Settings.md>). Whether the offer was answered is stored under `__obsidianLib` in the same `data.json`.
