import type { ReleaseNotes } from '@mnaoumov/obsidian-lib/components/release-notes-component';
import type {
  App,
  PluginManifest
} from 'obsidian';

import { ReleaseNotesComponent } from '@mnaoumov/obsidian-lib/components/release-notes-component';
import { appendCodeBlock } from '@mnaoumov/obsidian-lib/html-element';

import type { PluginSettingsComponent } from './settings/plugin-settings-component.ts';

interface CreateReleaseNotesComponentParams {
  readonly app: App;
  readonly gitHubRepo: string;
  readonly manifest: PluginManifest;
  readonly pluginSettingsComponent: PluginSettingsComponent;
}

// The announcement itself is `@mnaoumov/obsidian-lib`'s `ReleaseNotesComponent`: it adds the plugin's entry to the
// update notice every updated plugin shares, and only that entry's `What's new` opens the notes, under a title naming
// the plugin (issue #286). It waits for `data.json` to be read before deciding what was already shown (issue #293), and
// a first install announces nothing. What stays here is this plugin's storage and the notes themselves.
export function createReleaseNotesComponent(params: CreateReleaseNotesComponentParams): ReleaseNotesComponent {
  const { app, gitHubRepo, manifest, pluginSettingsComponent } = params;

  return new ReleaseNotesComponent({
    app,
    getShownReleaseNoteVersions: (): readonly string[] => pluginSettingsComponent.settings.releaseNotesShown,
    gitHubRepo,
    manifest,
    pluginSettingsComponent,
    releaseNotesProvider: (): ReleaseNotes => buildReleaseNotes(!!app.internalPlugins.getEnabledPluginById('note-composer')),
    setShownReleaseNoteVersions: async (versions): Promise<void> => {
      await pluginSettingsComponent.editAndSave((settings) => {
        settings.releaseNotesShown = [...versions];
      });
    }
  });
}

// Every note is announced whether or not the core `Note composer` plugin is enabled. All of them used to be gated on
// it (issue #95), so a user who followed the 3.0.0 advice, or the `Disable the built-in Note composer` button of the
// core-replacement offer, never saw a later note again, including the ones announcing moved settings. Only the 3.0.0
// note stays gated: it advises switching the core plugin off, which is moot while it is off. Left out of the map, it
// is not recorded as shown either, so it appears once the user enables the core plugin. #95 itself was a splash shown
// on every start, which the library prevents by saving `releaseNotesShown` before the notes are announced.
function buildReleaseNotes(isNoteComposerEnabled: boolean): ReleaseNotes {
  return {
    ...(isNoteComposerEnabled && {
      '3.0.0': createFragment((f) => {
        f.appendText('The plugin no longer requires ');
        appendCodeBlock(f, 'Note composer');
        f.appendText(' core plugin. You can safely switch it off to avoid duplicated functionality.');
      })
    }),
    // Issue #271 moved settings a user may have configured, so it is announced rather than left to be
    // discovered as "my exclusions disappeared" — the entries did move, but not to a page of that name.
    '5.11.0': createFragment((f) => {
      f.appendText('The ');
      appendCodeBlock(f, 'Include/exclude');
      f.appendText(' settings page is gone. Every include/exclude box now lives on the settings page of the commands it governs — ');
      appendCodeBlock(f, 'Merge');
      f.appendText(', ');
      appendCodeBlock(f, 'Split/extract');
      f.appendText(', and so on, with new ');
      appendCodeBlock(f, 'Select');
      f.appendText(' and ');
      appendCodeBlock(f, 'Rename');
      f.appendText(' pages for the two that had none.');
      f.createEl('br');
      f.appendText('The four boxes that covered every command at once have been retired. Whatever you had listed in them was copied into every command\'s own boxes, so nothing changes until you edit them.');
      f.createEl('br');
      // Issue #272 moves no setting VALUE, but it does remove an entry the user navigates by, which is
      // the same thing to anyone looking for a row where they last saw it.
      f.appendText('The ');
      appendCodeBlock(f, 'Title');
      f.appendText(' settings page has been merged into ');
      appendCodeBlock(f, 'Properties');
      f.appendText(', where its rows now sit under a ');
      appendCodeBlock(f, 'Title');
      f.appendText(' heading together with the three that write the ');
      appendCodeBlock(f, 'title');
      f.appendText(' property. Every setting keeps its value.');
    }),
    // Issue #288 changes what a setting the user already configured DOES, which is exactly what goes
    // unnoticed until a command that used to refuse quietly runs.
    '5.12.0': createFragment((f) => {
      f.appendText('The ');
      appendCodeBlock(f, '<Category> exclude paths');
      f.appendText(' and ');
      appendCodeBlock(f, '<Category> include paths');
      f.appendText(' boxes no longer stop a command you run ON a listed note or folder. They keep it out of the pickers, refuse it as a target, and keep it from being swept up by a folder operation, as before.');
      f.createEl('br');
      f.appendText('If you relied on the refusal, list the same path in that category\'s ');
      appendCodeBlock(f, '<Category> command exclude paths');
      f.appendText(', which hides the commands there instead.');
      f.createEl('br');
      f.appendText('The two ');
      appendCodeBlock(f, 'Rename');
      f.appendText(' boxes of that kind did nothing but refuse, so they are gone. What you had listed in them was moved into the ');
      appendCodeBlock(f, 'Rename command');
      f.appendText(' boxes, so renaming stays blocked where it was.');
      f.createEl('br');
      // Issue #275: a heading the user navigates by disappeared, and a row moved to another page.
      f.appendText('The ');
      appendCodeBlock(f, 'Merge/split/extract strategies');
      f.appendText(' settings heading is gone: its rows are now in ');
      appendCodeBlock(f, 'Common');
      f.appendText(', with every other setting several commands read. ');
      appendCodeBlock(f, 'Should show console debug messages');
      f.appendText(' moved to the ');
      appendCodeBlock(f, 'UI');
      f.appendText(' page. Every setting keeps its value.');
      f.createEl('br');
      // Issue #278: a top-level page the user navigates by disappeared.
      f.appendText('The ');
      appendCodeBlock(f, 'Command menu placement');
      f.appendText(' settings page is gone: each ');
      appendCodeBlock(f, '<Category> command menus');
      f.appendText(' section moved to the page of its own commands, next to its include/exclude paths. Every setting keeps its value.');
    }),
    // The include/exclude path grammar moved to `@mnaoumov/obsidian-lib` 5.0.0, which changes what an entry
    // the user already typed matches, so it is announced the way 5.12.0 announced issue #288.
    '5.20.0': createFragment((f) => {
      f.appendText('Every include/exclude path box now ignores letter case, so ');
      appendCodeBlock(f, 'inbox');
      f.appendText(' covers ');
      appendCodeBlock(f, 'Inbox');
      f.appendText(' too.');
      f.createEl('br');
      f.appendText('An entry holding ');
      appendCodeBlock(f, '*');
      f.appendText(', ');
      appendCodeBlock(f, '?');
      f.appendText(' or ');
      appendCodeBlock(f, '[');
      f.appendText(' is now a glob, such as ');
      appendCodeBlock(f, '*.pdf');
      f.appendText(' or ');
      appendCodeBlock(f, 'tmp*/');
      f.appendText('. If one of your paths contains such a character literally, escape it: ');
      appendCodeBlock(f, String.raw`Notes \[old\]`);
      f.appendText('.');
      f.createEl('br');
      f.appendText('A ');
      appendCodeBlock(f, '/regular expression/');
      f.appendText(' entry may now carry flags after its closing slash, and an invalid entry is reported with the reason.');
    }),
    // Discussion #310: on by default, it changes where an ordinary file merge writes the note.
    '6.3.0': createFragment((f) => {
      appendCodeBlock(f, 'Merge current file with another file...');
      f.appendText(' now puts the note in place of the one link to it the destination holds, when that link is alone on its line, which is the link an extract leaves behind. So merging an extracted note brings it back where it came from.');
      f.createEl('br');
      f.appendText('Clear the picker\'s ');
      appendCodeBlock(f, 'Merge at the link to the source');
      f.appendText(' checkbox for one merge, or turn off ');
      appendCodeBlock(f, 'Should merge at the link to the source by default');
      f.appendText(' to keep merging to the bottom or the top.');
    })
  };
}
