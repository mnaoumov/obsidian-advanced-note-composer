import type { CommandHandler } from '@mnaoumov/obsidian-lib/command-handlers/command-handler';
import type { CommandHandlerComponent } from '@mnaoumov/obsidian-lib/command-handlers/command-handler-component';
import type { ConsoleDebugComponent } from '@mnaoumov/obsidian-lib/components/console-debug-component';
import type { PluginNoticeComponent } from '@mnaoumov/obsidian-lib/components/plugin-notice-component';
import type { PluginSettingsComponentBase } from '@mnaoumov/obsidian-lib/components/plugin-settings-component';
import type { ResourceLockComponent } from '@mnaoumov/obsidian-lib/resource-lock';
import type {
  App,
  EventRef,
  PluginManifest,
  TFile
} from 'obsidian';

import { UndoBulkOperationCommandHandler } from '@mnaoumov/obsidian-lib/command-handlers/undo-bulk-operation-command-handler';
import { BulkOperationCommitComponent } from '@mnaoumov/obsidian-lib/components/bulk-operation-commit-component';
import { PluginSettingsTabComponent } from '@mnaoumov/obsidian-lib/components/plugin-settings-tab-component';
import { TemplatesLanguageComponent } from '@mnaoumov/obsidian-lib/components/templates-language-component';
import { noopAsync } from '@mnaoumov/typescript-lib/function';
import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import { strictProxy } from '@mnaoumov/typescript-test-toolkit/strict-proxy';
import {
  describe,
  expect,
  it,
  vi
} from 'vitest';

import type { PluginSettings } from './settings/plugin-settings.ts';

import { Plugin } from './plugin.ts';
import {
  clearRecentTargets,
  getRecentTargetPaths
} from './recency/recent-targets.ts';
import { createReleaseNotesComponent } from './release-notes-component.ts';
import { SelectionAnchorComponent } from './select/anchor/selection-anchor-component.ts';
import { PluginSettingsComponent } from './settings/plugin-settings-component.ts';
import { PluginSettingsTab } from './settings/plugin-settings-tab.ts';
import { SelectionHighlightComponent } from './smart-cut/mark/selection-highlight-component.ts';
import { MoveNoticeComponent } from './smart-cut/move-notice-component.ts';
import { TOKENIZED_STRING_LANGUAGE } from './templates/tokenized-string-language.ts';

vi.mock('@mnaoumov/obsidian-lib/command-handlers/undo-bulk-operation-command-handler', () => ({
  UndoBulkOperationCommandHandler: vi.fn()
}));

vi.mock('@mnaoumov/obsidian-lib/components/bulk-operation-commit-component', () => ({
  BulkOperationCommitComponent: vi.fn()
}));

vi.mock('@mnaoumov/obsidian-lib/components/plugin-settings-tab-component', () => ({
  PluginSettingsTabComponent: vi.fn()
}));

vi.mock('@mnaoumov/obsidian-lib/components/templates-language-component', () => ({
  TemplatesLanguageComponent: vi.fn()
}));

vi.mock('@mnaoumov/obsidian-lib/data-handler', () => ({
  PluginDataHandler: vi.fn()
}));

vi.mock('@mnaoumov/obsidian-lib/plugin/plugin-event-source', () => ({
  PluginEventSourceImpl: vi.fn()
}));

vi.mock('./split/extract/extract-after-cursor-editor-command-handler.ts', () => ({
  ExtractAfterCursorEditorCommandHandler: vi.fn()
}));

vi.mock('./split/extract/extract-before-cursor-editor-command-handler.ts', () => ({
  ExtractBeforeCursorEditorCommandHandler: vi.fn()
}));

vi.mock('./split/extract/extract-current-selection-editor-command-handler.ts', () => ({
  ExtractCurrentSelectionEditorCommandHandler: vi.fn()
}));

vi.mock('./split/extract/extract-this-heading-editor-command-handler.ts', () => ({
  ExtractThisHeadingEditorCommandHandler: vi.fn()
}));

vi.mock('./split/extract/split-note-by-horizontal-rules-editor-command-handler.ts', () => ({
  SplitNoteByHorizontalRulesEditorCommandHandler: vi.fn()
}));

vi.mock('./smart-cut/cancel-move-command-handler.ts', () => ({
  CancelMoveCommandHandler: vi.fn()
}));

vi.mock('./smart-cut/mark/mark-selection-to-move-editor-command-handler.ts', () => ({
  MarkSelectionToMoveEditorCommandHandler: vi.fn()
}));

vi.mock('./merge/merge-file-command-handler.ts', () => ({
  MergeFileCommandHandler: vi.fn()
}));

vi.mock('./merge/linked-notes/merge-linked-notes-command-handler.ts', () => ({
  MergeLinkedNotesCommandHandler: vi.fn()
}));

vi.mock('./merge/folder/merge-folder-command-handler.ts', () => ({
  MergeFolderCommandHandler: vi.fn()
}));

vi.mock('./smart-cut/move/move-marked-selection-here-editor-command-handler.ts', () => ({
  MoveMarkedSelectionHereEditorCommandHandler: vi.fn()
}));

vi.mock('./smart-cut/move/move-marked-selection-to-edge-editor-command-handler.ts', () => ({
  MoveMarkedSelectionToEdgeEditorCommandHandler: vi.fn()
}));

vi.mock('./smart-cut/open-split-modal-command-handler.ts', () => ({
  OpenSplitModalCommandHandler: vi.fn()
}));

vi.mock('./smart-cut/move-notice-component.ts', () => ({
  // eslint-disable-next-line prefer-arrow-callback -- a non-arrow function so it is constructable via `new`.
  MoveNoticeComponent: vi.fn(function moveNoticeComponentStub() {
    return { setOpenSplitModalCommandHandler: vi.fn() };
  })
}));

vi.mock('./select/anchor/selection-anchor-component.ts', () => ({
  // eslint-disable-next-line prefer-arrow-callback -- a non-arrow function so it is constructable via `new`.
  SelectionAnchorComponent: vi.fn(function selectionAnchorComponentStub() {
    return { getEditorExtension: vi.fn().mockReturnValue([]) };
  })
}));

vi.mock('./smart-cut/mark/selection-highlight-component.ts', () => ({
  // eslint-disable-next-line prefer-arrow-callback -- a non-arrow function so it is constructable via `new`.
  SelectionHighlightComponent: vi.fn(function selectionHighlightComponentStub() {
    return { getEditorExtension: vi.fn().mockReturnValue([]) };
  })
}));

vi.mock('./split/recursive/split-note-by-headings-content-editor-command-handler.ts', () => ({
  SplitNoteByHeadingsContentEditorCommandHandler: vi.fn()
}));

vi.mock('./split/recursive/split-note-by-headings-editor-command-handler.ts', () => ({
  SplitNoteByHeadingsEditorCommandHandler: vi.fn()
}));

vi.mock('./swap/swap-file-command-handler.ts', () => ({
  SwapFileCommandHandler: vi.fn()
}));

vi.mock('./swap/swap-folder-command-handler.ts', () => ({
  SwapFolderCommandHandler: vi.fn()
}));

vi.mock('./swap/mark-selection-to-swap-editor-command-handler.ts', () => ({
  MarkSelectionToSwapEditorCommandHandler: vi.fn()
}));

vi.mock('./swap/swap-with-marked-selection-editor-command-handler.ts', () => ({
  SwapWithMarkedSelectionEditorCommandHandler: vi.fn()
}));

vi.mock('./folders/flatten/flatten-folder-command-handler.ts', () => ({
  FlattenFolderCommandHandler: vi.fn()
}));

vi.mock('./folders/move-folder-command-handler.ts', () => ({
  MoveFolderCommandHandler: vi.fn()
}));

vi.mock('./headings/rename-heading-editor-command-handler.ts', () => ({
  RenameHeadingEditorCommandHandler: vi.fn()
}));

vi.mock('./reorder/headings/reorder-headings-editor-command-handler.ts', () => ({
  ReorderHeadingsEditorCommandHandler: vi.fn()
}));

vi.mock('./settings/plugin-settings-component.ts', () => {
  class MockPluginSettingsComponent {
    public settings: PluginSettings = strictProxy<PluginSettings>({
      releaseNotesShown: []
    });

    public editAndSave = vi.fn().mockImplementation((callback: (settings: PluginSettings) => void): Promise<void> => {
      callback(this.settings);
      return noopAsync();
    });
  }

  return { PluginSettingsComponent: MockPluginSettingsComponent };
});

vi.mock('./settings/plugin-settings-tab.ts', () => ({
  PluginSettingsTab: vi.fn()
}));

vi.mock('./release-notes-component.ts', () => ({
  createReleaseNotesComponent: vi.fn()
}));

// The universal components live in a private `components` bag behind
// PROTECTED accessors, not in `_`-prefixed backing fields — assigning the old fields silently registered
// nothing, and every read of `this.resourceLockComponent` threw `Value is undefined` instead.
interface PluginInternals {
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup and callbacks reassign this shared fixture state.
  commandHandlerComponent: CommandHandlerComponent;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup and callbacks reassign this shared fixture state.
  consoleDebugComponent: ConsoleDebugComponent;
  readonly getGitHubRepo: () => string;
  readonly onloadImpl: () => Promise<void>;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup and callbacks reassign this shared fixture state.
  pluginNoticeComponent: PluginNoticeComponent;
  readonly pluginSettingsComponent: PluginSettingsComponentBase<object>;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup and callbacks reassign this shared fixture state.
  resourceLockComponent: ResourceLockComponent;
}

function createMockApp(): App {
  return strictProxy<App>({
    // `onloadImpl` subscribes to `file-open` to keep the pickers' recency log current (issue #256). The
    // ref is a plain object rather than a `strictProxy`: Obsidian reads its internals when the
    // subscription is released on unload, and a strict mock would throw on the first one.
    workspace: strictProxy({
      offref: vi.fn(),
      on: vi.fn().mockReturnValue(castTo<EventRef>({}))
    })
  });
}

function createMockManifest(): PluginManifest {
  return strictProxy<PluginManifest>({
    id: 'test-plugin',
    name: 'Test Plugin',
    version: '1.0.0'
  });
}

describe('Plugin', () => {
  // `PluginBase` registers `Report a bug`, `Request a feature` and `Start a discussion` from it.
  it('should name its GitHub repository', () => {
    const plugin = new Plugin(createMockApp(), createMockManifest());

    expect(castTo<PluginInternals>(plugin).getGitHubRepo()).toBe('mnaoumov/obsidian-advanced-note-composer');
  });

  it('should wire up all components in onloadImpl', async () => {
    const plugin = new Plugin(createMockApp(), createMockManifest());
    const internals = castTo<PluginInternals>(plugin);
    internals.consoleDebugComponent = strictProxy<ConsoleDebugComponent>({ consoleDebug: vi.fn() });
    internals.resourceLockComponent = strictProxy<ResourceLockComponent>({});
    internals.pluginNoticeComponent = strictProxy<PluginNoticeComponent>({});
    const registerCommandHandlers = vi.fn();
    internals.commandHandlerComponent = strictProxy<CommandHandlerComponent>({ registerCommandHandlers });
    const addChildSpy = vi.spyOn(plugin, 'addChild');

    await internals.onloadImpl();

    expect(PluginSettingsTabComponent).toHaveBeenCalledOnce();
    // Issue #317: the tab gets obsidian-lib's command switches, which need the component that registered the commands.
    expect(PluginSettingsTabComponent).toHaveBeenCalledWith(expect.objectContaining({ commandHandlerComponent: internals.commandHandlerComponent }));
    expect(PluginSettingsTab).toHaveBeenCalledOnce();
    // The plugin's own settings component must REPLACE the placeholder one obsidian-dev-utils 93.2.0
    // registers, or every obsidian-lib helper reading `plugin.pluginSettingsComponent` sees empty settings.
    expect(internals.pluginSettingsComponent).toBeInstanceOf(PluginSettingsComponent);
    expect(registerCommandHandlers).toHaveBeenCalledOnce();

    // `registerCommandHandlers` takes a FACTORY, so the handler list is only built when the component
    // calls it. Build it here, or the array never executes and every handler construction — including the
    // two spread-generated batches — goes unverified. The handler classes are mocked in this suite, so
    // the assertion is on the shape of the list, not on command identities; those are pinned by each
    // handler's own suite.
    const buildCommandHandlers = registerCommandHandlers.mock.calls[0]?.[0] as () => CommandHandler[];
    const commandHandlers = buildCommandHandlers();
    // 49 declared directly, plus one per flatten mode (3) and two per heading level (6 x 2).
    const EXPECTED_COMMAND_HANDLER_COUNT = 66;
    expect(commandHandlers).toHaveLength(EXPECTED_COMMAND_HANDLER_COUNT);
    expect(commandHandlers.every(Boolean)).toBe(true);
    expect(TemplatesLanguageComponent).toHaveBeenCalledOnce();
    // The two vocabulary additions this plugin's dialect needs over core's Templates language: a
    // comma-separated argument list in the token half, and hyphens in the format half.
    expect(TemplatesLanguageComponent).toHaveBeenCalledWith({
      app: plugin.app,
      formatSource: /[a-zA-Z0-9_,-]+/,
      language: TOKENIZED_STRING_LANGUAGE,
      tokenPattern: /^[a-zA-Z0-9_,]+/
    });
    expect(createReleaseNotesComponent).toHaveBeenCalledOnce();
    expect(MoveNoticeComponent).toHaveBeenCalledOnce();
    expect(SelectionHighlightComponent).toHaveBeenCalledOnce();
    expect(SelectionAnchorComponent).toHaveBeenCalledOnce();

    // The bulk-operation commits and their undo command read the plugin's own opt-in setting, live.
    const commitParams = vi.mocked(BulkOperationCommitComponent).mock.lastCall?.[0];
    const undoParams = vi.mocked(UndoBulkOperationCommandHandler).mock.lastCall?.[0];
    expect(commitParams?.pluginId).toBe('test-plugin');
    expect(undoParams?.isEnabled).toBe(commitParams?.isEnabled);
    const settings = castTo<PluginSettings>(internals.pluginSettingsComponent.settings);
    settings.shouldCommitBulkOperations = true;
    expect(commitParams?.isEnabled()).toBe(true);
    settings.shouldCommitBulkOperations = false;
    expect(commitParams?.isEnabled()).toBe(false);

    const EXPECTED_ADD_CHILD_CALLS = 9;
    expect(addChildSpy).toHaveBeenCalledTimes(EXPECTED_ADD_CHILD_CALLS);
  });

  it('should build fresh command handler instances on every factory call', async () => {
    const plugin = new Plugin(createMockApp(), createMockManifest());
    const internals = castTo<PluginInternals>(plugin);
    internals.consoleDebugComponent = strictProxy<ConsoleDebugComponent>({ consoleDebug: vi.fn() });
    internals.resourceLockComponent = strictProxy<ResourceLockComponent>({});
    internals.pluginNoticeComponent = strictProxy<PluginNoticeComponent>({});
    const registerCommandHandlers = vi.fn();
    internals.commandHandlerComponent = strictProxy<CommandHandlerComponent>({ registerCommandHandlers });

    await internals.onloadImpl();

    // CommandHandlerComponent calls the factory once per menu surface, and since obsidian-dev-utils 90 a
    // command handler instance cannot be registered twice — so a factory closing over an instance built
    // outside it throws and the whole plugin fails to load in real Obsidian. Unit tests never caught that
    // while they called the factory only once, which is exactly how it shipped.
    const buildCommandHandlers = registerCommandHandlers.mock.calls[0]?.[0] as () => CommandHandler[];
    const firstBatch = buildCommandHandlers();
    const secondBatch = buildCommandHandlers();

    expect(secondBatch).toHaveLength(firstBatch.length);
    const firstBatchInstances = new Set<CommandHandler>(firstBatch);
    const shared = secondBatch.filter((commandHandler) => firstBatchInstances.has(commandHandler));
    expect(shared).toEqual([]);
  });

  /*
   * Issue #256: opening a note has to demote the folder a previous operation targeted, so the plugin
   * records every `file-open` into the same recency log the pickers read.
   */
  it('should record every opened note into the pickers recency log', async () => {
    const app = createMockApp();
    const plugin = new Plugin(app, createMockManifest());
    const internals = castTo<PluginInternals>(plugin);
    internals.consoleDebugComponent = strictProxy<ConsoleDebugComponent>({ consoleDebug: vi.fn() });
    internals.resourceLockComponent = strictProxy<ResourceLockComponent>({});
    internals.pluginNoticeComponent = strictProxy<PluginNoticeComponent>({});
    internals.commandHandlerComponent = strictProxy<CommandHandlerComponent>({ registerCommandHandlers: vi.fn() });
    clearRecentTargets();

    await internals.onloadImpl();

    // The plugin subscribes to exactly one workspace event, and the assertion names which.
    const [subscription] = vi.mocked(app.workspace.on).mock.calls;
    expect(subscription?.[0]).toBe('file-open');
    const handleFileOpen = castTo<(file: null | TFile) => void>(subscription?.[1]);

    handleFileOpen(castTo<TFile>({ path: 'C/Note C.md' }));
    handleFileOpen(castTo<TFile>({ path: 'D/Note D.md' }));
    // Closing the last note hands over `null`, which records nothing.
    handleFileOpen(null);

    expect(getRecentTargetPaths()).toStrictEqual(['D/Note D.md', 'C/Note C.md']);
    clearRecentTargets();
  });

  it('should register an unload cleanup that releases the marked selection', async () => {
    const plugin = new Plugin(createMockApp(), createMockManifest());
    const internals = castTo<PluginInternals>(plugin);
    internals.consoleDebugComponent = strictProxy<ConsoleDebugComponent>({ consoleDebug: vi.fn() });
    internals.resourceLockComponent = strictProxy<ResourceLockComponent>({});
    internals.pluginNoticeComponent = strictProxy<PluginNoticeComponent>({});
    internals.commandHandlerComponent = strictProxy<CommandHandlerComponent>({ registerCommandHandlers: vi.fn() });
    const registerSpy = vi.spyOn(plugin, 'register');

    await internals.onloadImpl();

    const cleanups = registerSpy.mock.calls.map((call) => call[0]);
    expect(cleanups.length).toBeGreaterThan(0);
    // Invoking the cleanup (as unload would) clears the empty buffer without throwing.
    for (const cleanup of cleanups) {
      expect(() => {
        cleanup();
      }).not.toThrow();
    }
  });
});
