/* eslint-disable unicorn/name-replacements -- `ctx` and `fn` are the names Obsidian's `EventsEntry` gives them. */
import type {
  PluginNoticeComponent,
  PluginNoticeComponentShowNoticeOptions
} from '@mnaoumov/obsidian-lib/components/plugin-notice-component';
import type { NoticeButton } from '@mnaoumov/obsidian-lib/notice-buttons';
import type { AsyncEventRef } from '@mnaoumov/typescript-lib/async-events';
import type {
  App,
  Command,
  EventRef
} from 'obsidian';

import { resetObsidianLibState } from '@mnaoumov/obsidian-lib/obsidian-lib-state';
import { noopAsync } from '@mnaoumov/typescript-lib/function';
import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import { waitForAllAsyncOperations } from '@mnaoumov/typescript-test-toolkit/async-operation-tracking';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import type { PluginSettingsComponent } from '../settings/plugin-settings-component.ts';

import { PluginSettings } from '../settings/plugin-settings.ts';
import {
  NOTE_COMPOSER_REPLACEMENTS,
  NoteComposerReplacementComponent
} from './note-composer-replacement-component.ts';

const PLUGIN_ID = 'advanced-note-composer';
const CORE_MERGE_COMMAND_ID = 'note-composer:merge-file';
const FULL_MERGE_COMMAND_ID = `${PLUGIN_ID}:merge-file`;

interface CorePluginStub {
  readonly disable: ReturnType<typeof vi.fn>;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- The tests switch the built-in on and off.
  enabled: boolean;
  readonly instance: object;
}

interface Fixture {
  readonly app: App;
  readonly component: NoteComposerReplacementComponent;
  readonly corePlugin: CorePluginStub;
  readonly emit: (name: SettingsEventName) => void;
  readonly fileMenuEntry: MenuEntryStub;
  readonly libraryRecord: Map<string, unknown>;
  readonly offref: ReturnType<typeof vi.fn>;
  readonly settings: PluginSettings;
  readonly showNotice: ReturnType<typeof vi.fn>;
}

interface MenuEntryStub {
  readonly ctx: unknown;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- The component swaps Obsidian's `fn`.
  fn: () => unknown;
}

type SettingsEventName = 'loadSettings' | 'saveSettings';

beforeEach(() => {
  resetObsidianLibState();
});

afterEach(() => {
  vi.restoreAllMocks();
  resetObsidianLibState();
});

describe('NoteComposerReplacementComponent', () => {
  it('should name the setting after the built-in Note composer and its command', () => {
    const { component } = createFixture();

    expect(component.getSettingName()).toBe('Replace the built-in Note composer');
    expect(component.getSettingDescription().textContent).toContain('Note composer: Merge current file with another file...');
  });

  it('should leave the built-in command alone while the setting is off', async () => {
    const { app, component } = createFixture();

    component.load();
    await waitForAllAsyncOperations();

    expect(component.isActive).toBe(false);
    expect(app.commands.findCommand(CORE_MERGE_COMMAND_ID)?.id).toBe(CORE_MERGE_COMMAND_ID);
    component.unload();
  });

  it('should answer the built-in command with this plugin command and hide it from the palette while the setting is on', async () => {
    const { app, component, settings } = createFixture();
    settings.shouldReplaceNoteComposer = true;

    component.load();
    await waitForAllAsyncOperations();

    expect(component.isActive).toBe(true);
    expect(app.commands.findCommand(CORE_MERGE_COMMAND_ID)?.id).toBe(FULL_MERGE_COMMAND_ID);
    expect(app.commands.listCommands().map((command) => command.id)).not.toContain(CORE_MERGE_COMMAND_ID);
    component.unload();
    expect(app.commands.findCommand(CORE_MERGE_COMMAND_ID)?.id).toBe(CORE_MERGE_COMMAND_ID);
  });

  it('should answer every core Note composer command with this plugin\'s and hide the core menu items while active', async () => {
    const { app, component, fileMenuEntry, settings } = createFixture();
    settings.shouldReplaceNoteComposer = true;

    component.load();
    await waitForAllAsyncOperations();

    for (const { coreCommandId, pluginCommandId } of NOTE_COMPOSER_REPLACEMENTS) {
      expect(app.commands.findCommand(coreCommandId)?.id).toBe(`${PLUGIN_ID}:${pluginCommandId}`);
    }
    expect(fileMenuEntry.fn()).toBeUndefined();

    settings.shouldReplaceNoteComposer = false;
    component.refresh();

    expect(fileMenuEntry.fn()).toBe('core file menu');
    component.unload();
  });

  it('should follow the setting on every settings save and load', async () => {
    const { app, component, emit, settings } = createFixture();
    component.load();
    await waitForAllAsyncOperations();

    settings.shouldReplaceNoteComposer = true;
    emit('saveSettings');
    expect(app.commands.findCommand(CORE_MERGE_COMMAND_ID)?.id).toBe(FULL_MERGE_COMMAND_ID);

    settings.shouldReplaceNoteComposer = false;
    emit('loadSettings');
    expect(app.commands.findCommand(CORE_MERGE_COMMAND_ID)?.id).toBe(CORE_MERGE_COMMAND_ID);
    component.unload();
  });

  it('should stop listening to the settings when unloaded', async () => {
    const { component, offref } = createFixture();
    component.load();
    await waitForAllAsyncOperations();

    component.unload();

    expect(offref).toHaveBeenCalledTimes(2);
  });

  it('should offer Replace, Disable and Keep both once while the built-in is on, and turn the setting on through Replace', async () => {
    const { component, settings, showNotice } = createFixture();

    component.load();
    await waitForAllAsyncOperations();

    expect(showNotice).toHaveBeenCalledOnce();
    const buttons = getOfferButtons(showNotice);
    expect(buttons.map((button) => button.text)).toEqual([
      'Replace the built-in Note composer (recommended)',
      'Disable the built-in Note composer',
      'Keep both'
    ]);
    await buttons[0]?.onClick();
    await waitForAllAsyncOperations();

    expect(settings.shouldReplaceNoteComposer).toBe(true);
    expect(component.isActive).toBe(true);
    component.unload();
  });

  it('should disable the built-in Note composer through the offer', async () => {
    const { component, corePlugin, libraryRecord, showNotice } = createFixture();

    component.load();
    await waitForAllAsyncOperations();
    await getOfferButtons(showNotice)[1]?.onClick();
    await waitForAllAsyncOperations();

    expect(corePlugin.disable).toHaveBeenCalledWith(true);
    expect(libraryRecord.get('coreCommandReplacement')).toEqual({ 'note-composer': { isAnswered: true } });
    component.unload();
  });

  it('should not offer while the built-in Note composer is off', async () => {
    const { component, corePlugin, showNotice } = createFixture();
    corePlugin.enabled = false;

    component.load();
    await waitForAllAsyncOperations();

    expect(showNotice).not.toHaveBeenCalled();
    component.unload();
  });

  it('should not offer again once the offer was answered', async () => {
    const { component, libraryRecord, showNotice } = createFixture();
    libraryRecord.set('coreCommandReplacement', { 'note-composer': { isAnswered: true } });

    component.load();
    await waitForAllAsyncOperations();

    expect(showNotice).not.toHaveBeenCalled();
    component.unload();
  });
});

function createFixture(): Fixture {
  const builtInCommand: Command = { id: CORE_MERGE_COMMAND_ID, name: 'Note composer: Merge current file with another file...' };
  const openCommand: Command = { id: FULL_MERGE_COMMAND_ID, name: 'Advanced Note Composer: Merge current file with another file...' };
  const commands: Record<string, Command> = {
    [CORE_MERGE_COMMAND_ID]: builtInCommand,
    [FULL_MERGE_COMMAND_ID]: openCommand
  };
  for (const { coreCommandId, pluginCommandId } of NOTE_COMPOSER_REPLACEMENTS) {
    commands[coreCommandId] ??= { id: coreCommandId, name: coreCommandId };
    commands[`${PLUGIN_ID}:${pluginCommandId}`] ??= { id: `${PLUGIN_ID}:${pluginCommandId}`, name: pluginCommandId };
  }
  const coreInstance = { onFileMenu: (): string => 'core file menu' };
  const fileMenuEntry: MenuEntryStub = { ctx: coreInstance, fn: coreInstance.onFileMenu };
  const corePlugin: CorePluginStub = { disable: vi.fn(), enabled: true, instance: coreInstance };
  const app = castTo<App>({
    commands: {
      commands,
      findCommand: (id: string): Command | null => commands[id] ?? null,
      listCommands: (): Command[] => Object.values(commands)
    },
    internalPlugins: {
      getPluginById: (id: string): CorePluginStub | null => id === 'note-composer' ? corePlugin : null,
      offref: vi.fn(),
      on: (): EventRef => castTo<EventRef>({})
    },
    workspace: { _: { 'file-menu': [fileMenuEntry] } }
  });

  const settings = new PluginSettings();
  const listeners = new Map<SettingsEventName, () => void>();
  const offref = vi.fn();
  const libraryRecord = new Map<string>();
  const pluginSettingsComponent = castTo<PluginSettingsComponent>({
    editAndSave: async (editor: (value: PluginSettings) => void): Promise<void> => {
      editor(settings);
      await noopAsync();
      listeners.get('saveSettings')?.();
    },
    getLibraryRecordValue: (key: string): unknown => libraryRecord.get(key),
    on: (name: SettingsEventName, callback: () => void): AsyncEventRef => {
      listeners.set(name, callback);
      return castTo<AsyncEventRef>({ asyncEventSource: { offref } });
    },
    setLibraryRecordValue: async (key: string, value: unknown): Promise<void> => {
      libraryRecord.set(key, value);
      await noopAsync();
    },
    settings,
    whenLoadedFromFile: noopAsync
  });

  const showNotice = vi.fn(() => ({ hide: vi.fn() }));
  const pluginNoticeComponent = castTo<PluginNoticeComponent>({ showNotice });

  const component = new NoteComposerReplacementComponent({
    app,
    pluginId: PLUGIN_ID,
    pluginName: 'Advanced Note Composer',
    pluginNoticeComponent,
    pluginSettingsComponent
  });

  return {
    app,
    component,
    corePlugin,
    emit: (name): void => {
      listeners.get(name)?.();
    },
    fileMenuEntry,
    libraryRecord,
    offref,
    settings,
    showNotice
  };
}

function getOfferButtons(showNotice: Fixture['showNotice']): readonly NoticeButton[] {
  return castTo<PluginNoticeComponentShowNoticeOptions | undefined>(showNotice.mock.calls[0]?.[1])?.buttons ?? [];
}
/* eslint-enable unicorn/name-replacements -- Closes the directive at the top. */
