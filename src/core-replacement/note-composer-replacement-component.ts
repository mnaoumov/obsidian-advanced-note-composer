import type { PluginNoticeComponent } from '@mnaoumov/obsidian-lib/components/plugin-notice-component';
import type { App } from 'obsidian';

import { registerAsyncEvent } from '@mnaoumov/obsidian-lib/components/async-events-component';
import { CoreCommandReplacementComponent } from '@mnaoumov/obsidian-lib/components/core-command-replacement-component';
import { noop } from '@mnaoumov/typescript-lib/function';
import { InternalPluginName } from '@obsidian-typings/obsidian-public-latest/implementations';

import type { PluginSettingsComponent } from '../settings/plugin-settings-component.ts';

import { hideCoreNoteComposerMenus } from './core-note-composer-menus.ts';

/**
 * Each built-in `Note composer` command and the command of this plugin that takes it over. The scopes match or widen:
 * `merge-file` runs on the active note as the core one does, `extract-current-selection` needs a selection as the core
 * `split-file` does, and `extract-this-heading` runs anywhere in a heading's section, where the core one needs the
 * cursor on the heading line (issue #143).
 */
export const NOTE_COMPOSER_REPLACEMENTS = [
  { coreCommandId: 'note-composer:merge-file', pluginCommandId: 'merge-file' },
  { coreCommandId: 'note-composer:split-file', pluginCommandId: 'extract-current-selection' },
  { coreCommandId: 'note-composer:extract-heading', pluginCommandId: 'extract-this-heading' }
] as const;

interface NoteComposerReplacementComponentConstructorParams {
  readonly app: App;
  readonly pluginId: string;
  readonly pluginName: string;
  readonly pluginNoticeComponent: PluginNoticeComponent;
  readonly pluginSettingsComponent: PluginSettingsComponent;
}

/**
 * Lets this plugin's merge and extract commands take over the built-in `Note composer` commands while the
 * `Replace the built-in Note composer` setting is on: every hotkey on a core command opens this plugin's, the command
 * palette lists no duplicate, and the core plugin's file, files and editor menu items are hidden.
 */
export class NoteComposerReplacementComponent extends CoreCommandReplacementComponent {
  private readonly pluginSettingsComponent: PluginSettingsComponent;

  public constructor(params: NoteComposerReplacementComponentConstructorParams) {
    let showCoreMenus = noop;
    super({
      app: params.app,
      corePluginId: InternalPluginName.NoteComposer,
      featureName: 'Note composer',
      isEnabledProvider: (): boolean => params.pluginSettingsComponent.settings.shouldReplaceNoteComposer,
      onActivate: (): void => {
        showCoreMenus = hideCoreNoteComposerMenus(params.app);
      },
      onDeactivate: (): void => {
        showCoreMenus();
        showCoreMenus = noop;
      },
      pluginId: params.pluginId,
      pluginName: params.pluginName,
      pluginNoticeComponent: params.pluginNoticeComponent,
      pluginSettingsComponentProvider: (): PluginSettingsComponent => params.pluginSettingsComponent,
      replacementId: 'note-composer',
      replacements: NOTE_COMPOSER_REPLACEMENTS,
      turnOn: (): Promise<void> =>
        params.pluginSettingsComponent.editAndSave((settings) => {
          settings.shouldReplaceNoteComposer = true;
        })
    });
    this.pluginSettingsComponent = params.pluginSettingsComponent;
  }

  public override onload(): void {
    super.onload();
    // Every save and load, whether from the settings tab, the offer or a synced `data.json`, re-reads the setting.
    registerAsyncEvent(
      this,
      this.pluginSettingsComponent.on('saveSettings', () => {
        this.refresh();
      })
    );
    registerAsyncEvent(
      this,
      this.pluginSettingsComponent.on('loadSettings', () => {
        this.refresh();
      })
    );
  }
}
