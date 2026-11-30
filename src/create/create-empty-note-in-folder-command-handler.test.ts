import type { FolderCommandHandlerShouldAddToFolderMenuParams } from '@mnaoumov/obsidian-lib/command-handlers/folder-command-handler';
import type { ConsoleDebugComponent } from '@mnaoumov/obsidian-lib/components/console-debug-component';
import type { PluginNoticeComponent } from '@mnaoumov/obsidian-lib/components/plugin-notice-component';
import type { ResourceLockComponent } from '@mnaoumov/obsidian-lib/resource-lock';
import type { MaybeReturn } from '@mnaoumov/typescript-lib/type';
import type {
  App,
  TFile,
  TFolder
} from 'obsidian';

import { prompt } from '@mnaoumov/obsidian-lib/modals/prompt';
import { noopAsync } from '@mnaoumov/typescript-lib/function';
import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import { ensureNonNullable } from '@mnaoumov/typescript-lib/type-guards';
import { strictProxy } from '@mnaoumov/typescript-test-toolkit/strict-proxy';
import {
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import type { PluginSettingsComponent } from '../settings/plugin-settings-component.ts';
import type { PluginSettings } from '../settings/plugin-settings.ts';

import { registerCommandHandlerStub } from '../command-handler-registration-stub.ts';
import { openFileAfterOperation } from '../composers/open-after-operation.ts';
import { placeCaretFromEnd } from '../composers/reveal-inserted-content.ts';
import { moveIntoOwnFolder } from '../folders/move-into-own-folder.ts';
import { recordRecentTarget } from '../recency/recent-targets.ts';
import { applySplitTemplateToNotes } from '../split/recursive/apply-split-template.ts';
import { showOperationCompletionNotice } from '../ui/operation-notices.ts';
import { CreateEmptyNoteInFolderCommandHandler } from './create-empty-note-in-folder-command-handler.ts';
import { createNoteFromTypedName } from './create-note.ts';

interface TestableHandler {
  readonly canExecute: () => boolean;
  readonly canExecuteFolder: (folder: TFolder) => boolean;
  readonly execute: () => Promise<void>;
  readonly executeFolder: (folder: TFolder) => Promise<void>;
  readonly icon: string;
  readonly id: string;
  readonly name: string;
  readonly shouldAddCommandToSubmenu: () => boolean;
  readonly shouldAddToFolderMenu: (params: FolderCommandHandlerShouldAddToFolderMenuParams) => boolean;
}

vi.mock('@mnaoumov/typescript-lib/html-element', () => ({
  createFragmentAsync: vi.fn().mockImplementation((callback: (f: DocumentFragment) => Promise<void>) => {
    const fragment = createFragment();
    return callback(fragment).then(() => fragment);
  })
}));

// A FRESH element per call: `appendChild` MOVES a node rather than copying it.
vi.mock('@mnaoumov/obsidian-lib/markdown', () => ({
  renderInternalLink: vi.fn().mockImplementation(() => Promise.resolve(createSpan()))
}));

vi.mock('@mnaoumov/obsidian-lib/modals/prompt', () => ({
  prompt: vi.fn()
}));

vi.mock(import('./create-note.ts'), async (importOriginal) => ({
  ...(await importOriginal()),
  createNoteFromTypedName: vi.fn()
}));

vi.mock('../folders/move-into-own-folder.ts', () => ({
  moveIntoOwnFolder: vi.fn().mockResolvedValue(null)
}));

vi.mock('../composers/open-after-operation.ts', () => ({
  openFileAfterOperation: vi.fn()
}));

vi.mock('../ui/operation-notices.ts', () => ({
  buildOperationNoticeContent: vi.fn().mockImplementation(() => Promise.resolve(createFragment())),
  showOperationCompletionNotice: vi.fn()
}));

vi.mock('../recency/recent-targets.ts', () => ({
  recordRecentTarget: vi.fn()
}));

vi.mock('../split/recursive/apply-split-template.ts', () => ({
  applySplitTemplateToNotes: vi.fn()
}));

// The caret placement polls a live Obsidian workspace for a `MarkdownView`, so a unit test would sit
// through its whole give-up budget waiting for one that never appears.
vi.mock('../composers/reveal-inserted-content.ts', () => ({
  placeCaretFromEnd: vi.fn()
}));

const mockPrompt = vi.mocked(prompt);
const mockCreateNoteFromTypedName = vi.mocked(createNoteFromTypedName);
const mockMoveIntoOwnFolder = vi.mocked(moveIntoOwnFolder);
const mockOpenFileAfterOperation = vi.mocked(openFileAfterOperation);
const mockShowOperationCompletionNotice = vi.mocked(showOperationCompletionNotice);
const mockRecordRecentTarget = vi.mocked(recordRecentTarget);
const mockApplySplitTemplateToNotes = vi.mocked(applySplitTemplateToNotes);
const mockPlaceCaretFromEnd = vi.mocked(placeCaretFromEnd);

interface HandlerContext {
  readonly app: App;
  readonly handler: TestableHandler;
  readonly pluginNoticeComponent: PluginNoticeComponent;
  readonly pluginSettingsComponent: PluginSettingsComponent;
  readonly resourceLockComponent: ResourceLockComponent;
}

function createHandler(settingsOverrides: Partial<PluginSettings> = {}, activeFilePath: null | string = null): HandlerContext {
  const app = strictProxy<App>({
    fileManager: strictProxy({
      getNewFileParent: vi.fn().mockReturnValue(createMockFolder('Default'))
    }),
    workspace: strictProxy({
      getActiveFile: vi.fn().mockReturnValue(activeFilePath === null ? null : strictProxy<TFile>({ path: activeFilePath }))
    })
  });
  const pluginNoticeComponent = strictProxy<PluginNoticeComponent>({ showNotice: vi.fn().mockReturnValue({ hide: vi.fn() }) });
  const pluginSettingsComponent = strictProxy<PluginSettingsComponent>({
    settings: strictProxy<PluginSettings>({
      isPathIgnored: vi.fn().mockReturnValue(false),
      nameTransformTemplate: '',
      reorderedFolderNameTemplate: '{{index}}. {{safeFolderName}}',
      replacement: '_',
      shouldBlockCommandOnPath: vi.fn().mockReturnValue(false),
      shouldReplaceInvalidTitleCharacters: true,
      shouldRunTemplaterOnDestinationFile: false,
      shouldSplitIntoFolder: false,
      shouldTitleCaseCreatedNoteName: false,
      splitTemplate: '',
      ...settingsOverrides
    })
  });
  const consoleDebugComponent = strictProxy<ConsoleDebugComponent>({ consoleDebug: vi.fn() });
  const resourceLockComponent = strictProxy<ResourceLockComponent>({});

  return {
    app,
    handler: castTo<TestableHandler>(
      new CreateEmptyNoteInFolderCommandHandler({
        app,
        consoleDebugComponent,
        pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent
      })
    ),
    pluginNoticeComponent,
    pluginSettingsComponent,
    resourceLockComponent
  };
}

function createMockFolder(path: string): TFolder {
  return strictProxy<TFolder>({
    getParentPrefix: (): string => `${path}/`,
    path
  });
}

describe('CreateEmptyNoteInFolderCommandHandler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCreateNoteFromTypedName.mockResolvedValue(strictProxy<TFile>({ path: 'Parent/Ghost.md' }));
  });

  it('should expose its command identity', () => {
    const { handler } = createHandler();
    expect(handler.id).toBe('create-empty-note-in-folder');
    expect(handler.name).toBe('Create empty note in folder...');
    expect(handler.icon).toBe('lucide-file-plus');
  });

  it('should stay available from the palette with no active note', () => {
    const { handler } = createHandler();
    expect(handler.canExecute()).toBe(true);
  });

  it('should offer itself on the folder menu', () => {
    const { handler } = createHandler();
    expect(handler.shouldAddToFolderMenu(castTo<FolderCommandHandlerShouldAddToFolderMenuParams>({}))).toBe(true);
  });

  it('should keep a submenu answer the registering menu surface forced off or on, and fall back to the library default when it set none', async () => {
    const forcedOff = createHandler().handler;
    await registerCommandHandlerStub({ handler: forcedOff, shouldAddCommandToSubmenu: false });
    expect(forcedOff.shouldAddCommandToSubmenu()).toBe(false);

    const forcedOn = createHandler().handler;
    await registerCommandHandlerStub({ handler: forcedOn, shouldAddCommandToSubmenu: true });
    expect(forcedOn.shouldAddCommandToSubmenu()).toBe(true);

    const unset = createHandler().handler;
    await registerCommandHandlerStub({ handler: unset });
    expect(unset.shouldAddCommandToSubmenu()).toBe(false);
  });

  it('should refuse a blocked folder in canExecuteFolder', () => {
    const { handler } = createHandler({ shouldBlockCommandOnPath: (): boolean => true });
    expect(handler.canExecuteFolder(createMockFolder('Parent'))).toBe(false);
  });

  it('should allow an unblocked folder in canExecuteFolder', () => {
    const { handler } = createHandler();
    expect(handler.canExecuteFolder(createMockFolder('Parent'))).toBe(true);
  });

  it('should resolve the palette destination through the new-file parent setting', async () => {
    const { app, handler } = createHandler({}, 'notes/open.md');
    mockPrompt.mockResolvedValue('Ghost');

    await handler.execute();

    expect(vi.mocked(app.fileManager.getNewFileParent)).toHaveBeenCalledWith('notes/open.md');
    expect(mockCreateNoteFromTypedName).toHaveBeenCalledOnce();
  });

  it('should pass an empty path to the new-file parent resolution when nothing is open', async () => {
    const { app, handler } = createHandler();
    mockPrompt.mockResolvedValue(null);

    await handler.execute();

    expect(vi.mocked(app.fileManager.getNewFileParent)).toHaveBeenCalledWith('');
  });

  it('should show a notice and create nothing when the folder is ignored', async () => {
    const { handler, pluginNoticeComponent } = createHandler({ isPathIgnored: (): boolean => true });

    await handler.executeFolder(createMockFolder('Parent'));

    expect(pluginNoticeComponent.showNotice).toHaveBeenCalled();
    expect(mockPrompt).not.toHaveBeenCalled();
    expect(mockCreateNoteFromTypedName).not.toHaveBeenCalled();
  });

  it('should create nothing when the prompt is cancelled', async () => {
    const { handler } = createHandler();
    mockPrompt.mockResolvedValue(null);

    await handler.executeFolder(createMockFolder('Parent'));

    expect(mockCreateNoteFromTypedName).not.toHaveBeenCalled();
  });

  it('should create the note in the right-clicked folder, open it and report it', async () => {
    const { app, handler, pluginSettingsComponent } = createHandler();
    const parentFolder = createMockFolder('Parent');
    const createdFile = strictProxy<TFile>({ path: 'Parent/Ghost.md' });
    mockPrompt.mockResolvedValue('Ghost');
    mockCreateNoteFromTypedName.mockResolvedValue(createdFile);

    await handler.executeFolder(parentFolder);

    expect(mockCreateNoteFromTypedName).toHaveBeenCalledWith({
      app,
      contextFile: null,
      fileName: 'Ghost',
      folderPrefix: '/Parent/',
      pluginSettingsComponent,
      // With `Should split into folder` off the note is created where it was asked for, and a typed
      // `/` is a character rather than a path to descend into.
      relocateNote: null,
      // Typed from scratch, so it is cleaned (issue #283).
      shouldCleanTypedName: true,
      shouldTreatTitleAsPath: false,
      sourcePath: ''
    });
    expect(mockOpenFileAfterOperation).toHaveBeenCalledWith({ app, file: createdFile });
    expect(mockRecordRecentTarget).toHaveBeenCalledWith(parentFolder);
    expect(mockShowOperationCompletionNotice).toHaveBeenCalledOnce();
  });

  /*
   * Issue #255: the explorer command honors `Should split into folder` too, which is what turns it into a
   * one-step way to make a folder note. It used to pass `relocateNote: null` unconditionally, on the
   * reading that a setting named for splitting should not reach an explorer creation — the reporter asked
   * for the opposite in as many words.
   */
  describe('should split into folder (issue #255)', () => {
    it('should not wrap the created note in a folder of its own while the setting is off', async () => {
      const { handler } = createHandler({ shouldSplitIntoFolder: false });
      mockPrompt.mockResolvedValue('Ghost');

      await handler.executeFolder(createMockFolder('Parent'));

      expect(mockCreateNoteFromTypedName.mock.calls[0]?.[0].relocateNote).toBeNull();
    });

    it('should hand the created note to the shared own-folder move when the setting is on', async () => {
      const { app, handler, pluginSettingsComponent } = createHandler({ shouldSplitIntoFolder: true });
      const createdFile = strictProxy<TFile>({ path: 'Parent/Ghost.md' });
      mockPrompt.mockResolvedValue('Ghost');
      mockCreateNoteFromTypedName.mockResolvedValue(createdFile);

      await handler.executeFolder(createMockFolder('Parent'));

      const relocateNote = mockCreateNoteFromTypedName.mock.calls[0]?.[0].relocateNote;
      expect(relocateNote).not.toBeNull();
      await relocateNote?.(createdFile);
      // `sourceFile: null` is the whole difference from the split flow: there is no note this creation
      // came from, so the note-name template's source-flavored tokens resolve to nothing.
      expect(mockMoveIntoOwnFolder).toHaveBeenCalledWith({
        app,
        file: createdFile,
        pluginSettingsComponent,
        sourceFile: null
      });
    });
  });

  // Issue #244's follow-up: a configured `Split template` fills the created note, and its `{{content}}`
  // marks where the caret goes once the note opens.
  describe('the split template', () => {
    const TEMPLATE = '# {{newTitle}}\n\n{{content}}\n\nfrom [[{{fromTitle}}]]';

    function createTemplatedFile(): TFile {
      return strictProxy<TFile>({
        basename: 'Ghost',
        parent: strictProxy<TFolder>({ name: 'Parent', path: 'Parent' }),
        path: 'Parent/Ghost.md'
      });
    }

    it('should leave the note empty when no template is configured', async () => {
      const { handler } = createHandler();
      mockPrompt.mockResolvedValue('Ghost');
      mockCreateNoteFromTypedName.mockResolvedValue(createTemplatedFile());

      await handler.executeFolder(createMockFolder('Parent'));

      expect(mockApplySplitTemplateToNotes).not.toHaveBeenCalled();
      expect(mockPlaceCaretFromEnd).not.toHaveBeenCalled();
    });

    it('should apply the configured template to the created note', async () => {
      const { app, handler, resourceLockComponent } = createHandler({ splitTemplate: TEMPLATE });
      const createdFile = createTemplatedFile();
      mockPrompt.mockResolvedValue('Ghost');
      mockCreateNoteFromTypedName.mockResolvedValue(createdFile);

      await handler.executeFolder(createMockFolder('Parent'));

      expect(mockApplySplitTemplateToNotes).toHaveBeenCalledWith({
        app,
        folderNameTemplate: '{{index}}. {{safeFolderName}}',
        // Created out of nothing, so there is no note it came from.
        notes: [{ file: createdFile, sourceFile: null }],
        resourceLockComponent,
        // `Should run templater on destination file` is off here, so there is no `Templater` run to hand over.
        runTemplater: null,
        template: TEMPLATE
      });
    });

    it('should put the caret where the template placed the content token', async () => {
      const { app, handler } = createHandler({ splitTemplate: TEMPLATE });
      const createdFile = createTemplatedFile();
      mockPrompt.mockResolvedValue('Ghost');
      mockCreateNoteFromTypedName.mockResolvedValue(createdFile);

      await handler.executeFolder(createMockFolder('Parent'));

      // The `from` half resolves empty — there is no source note — and the tail is what the note now ends
      // with, so the caret sits immediately before it. Read off `lastCall` rather than matched with
      // `objectContaining`, which serializes the strict-proxy `app`/`file` and throws on their unmocked
      // properties.
      const caretParams = ensureNonNullable(mockPlaceCaretFromEnd.mock.lastCall)[0];
      expect(caretParams.tail).toBe('\n\nfrom [[]]');
      expect(caretParams.file).toBe(createdFile);
      expect(caretParams.app).toBe(app);
    });

    it('should template the note before opening it', async () => {
      const { handler } = createHandler({ splitTemplate: TEMPLATE });
      const order: string[] = [];
      mockPrompt.mockResolvedValue('Ghost');
      mockCreateNoteFromTypedName.mockResolvedValue(createTemplatedFile());
      mockApplySplitTemplateToNotes.mockImplementation(async () => {
        order.push('template');
        await noopAsync();
      });
      mockOpenFileAfterOperation.mockImplementation(async () => {
        order.push('open');
        await noopAsync();
      });

      await handler.executeFolder(createMockFolder('Parent'));

      expect(order).toEqual(['template', 'open']);
    });
  });

  describe('the name prompt validator', () => {
    /**
     * Drives the validator the way the prompt does — through the callback the handler actually registered,
     * rather than by reaching for the private method, so the wiring is covered along with the rules.
     *
     * @param value - The typed name.
     * @param settingsOverrides - The settings the rules read.
     * @returns The error message, or nothing when the name is usable.
     */
    async function validate(value: string, settingsOverrides: Partial<PluginSettings> = {}): Promise<MaybeReturn<null | string>> {
      const { handler } = createHandler(settingsOverrides);
      mockPrompt.mockResolvedValue(null);
      await handler.executeFolder(createMockFolder('Parent'));
      const promptParams = ensureNonNullable(mockPrompt.mock.lastCall)[0];
      return await ensureNonNullable(promptParams.valueValidator)(value);
    }

    it('should refuse a blank name rather than letting it become Untitled', async () => {
      const BLANK_NAME_LENGTH = 3;
      expect(await validate(' '.repeat(BLANK_NAME_LENGTH))).toBe('Note name cannot be empty');
    });

    it('should accept a usable name', async () => {
      expect(await validate('Ghost note')).toBeUndefined();
    });

    it('should accept a name whose invalid characters are replaced', async () => {
      expect(await validate('a:b')).toBeUndefined();
    });

    it('should refuse invalid characters when the setting leaves them in place', async () => {
      expect(await validate('a:b', { shouldReplaceInvalidTitleCharacters: false })).toBe('Note name contains invalid characters');
    });

    it('should refuse a name that sanitizes down to nothing', async () => {
      // Every character is invalid and `replacement` is empty, so nothing survives the pass.
      expect(await validate('::', { replacement: '' })).toBe('Note name cannot be empty');
    });

    it('should report a refused name transform where it can be fixed', async () => {
      expect(await validate('Ghost', { nameTransformTemplate: '{{unknownToken}}' })).toEqual(expect.stringContaining('unknownToken'));
    });
  });
});
