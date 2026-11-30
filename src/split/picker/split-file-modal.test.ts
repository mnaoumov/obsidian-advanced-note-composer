import type { PluginNoticeComponent } from '@mnaoumov/obsidian-lib/components/plugin-notice-component';
import type {
  ResourceLockComponent,
  ResourceLockComponentLockForPathParams
} from '@mnaoumov/obsidian-lib/resource-lock';
import type {
  InternalPlugins,
  ViewRegistry
} from '@obsidian-typings/obsidian-public-latest';
import type {
  App,
  Editor,
  MetadataCache,
  Notice,
  TFile,
  TFolder,
  Vault,
  Workspace,
  WorkspaceLeaf
} from 'obsidian';

import { noop } from '@mnaoumov/typescript-lib/function';
import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import { strictProxy } from '@mnaoumov/typescript-test-toolkit/strict-proxy';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import type { PluginSettingsComponent } from '../../settings/plugin-settings-component.ts';
import type { PluginSettings } from '../../settings/plugin-settings.ts';
import type { SelectionHighlightComponent } from '../../smart-cut/mark/selection-highlight-component.ts';
import type { MoveNoticeComponent } from '../../smart-cut/move-notice-component.ts';
import type { SuggestModalBaseConstructorParams } from '../../ui/suggest-modal-base.ts';

import { InsertMode } from '../../composers/insert-mode.ts';
import {
  CommandCategory,
  FrontmatterMergeStrategy,
  SplitTargetMode
} from '../../settings/plugin-settings.ts';
import { MoveSelectionBuffer } from '../../smart-cut/mark/move-selection-buffer.ts';
import { NameTransformError } from '../../templates/name-transform.ts';
import { openMinimizableModal } from '../../ui/open-minimizable-modal.ts';
import {
  selectFolder,
  selectFolderForNewNote
} from '../../ui/select-folder-modal.ts';
import { prepareForSplitFile } from './split-file-modal.ts';
import {
  openSplitNoteNameModal,
  SplitNoteNameAction
} from './split-note-name-modal.ts';

vi.mock('@mnaoumov/obsidian-lib/html-element', () => ({
  appendCodeBlock: vi.fn()
}));

vi.mock('@mnaoumov/typescript-lib/html-element', () => ({
  createFragmentAsync: vi.fn().mockImplementation((callback: (f: DocumentFragment) => Promise<void>) => {
    const fragment = createFragment();
    return callback(fragment).then(() => fragment);
  })
}));

vi.mock('@mnaoumov/obsidian-lib/markdown', () => ({
  renderInternalLink: vi.fn().mockResolvedValue(createSpan())
}));

vi.mock('@mnaoumov/obsidian-lib/metadata-cache', () => ({
  getCacheSafe: vi.fn().mockResolvedValue(null)
}));

vi.mock('@mnaoumov/obsidian-lib/vault', () => ({
  trashSafe: vi.fn().mockResolvedValue(undefined)
}));

interface OpenableModal {
  readonly open: () => void;
}

vi.mock('../../ui/open-minimizable-modal.ts', () => ({
  openConfirmDialogModal: vi.fn((modal: OpenableModal) => {
    modal.open();
  }),
  openMinimizableModal: vi.fn((modal: OpenableModal) => {
    modal.open();
  }),
  openModal: vi.fn((modal: OpenableModal) => {
    modal.open();
  })
}));

// Whether `Advanced Metadata Cache` reads block metadata is asked through the plugin registry, which has its own
// suite; here it is answered per test (discussion #319).
vi.mock('../../integrations/advanced-metadata-cache.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../integrations/advanced-metadata-cache.ts')>()),
  checkIsBlockMetadataAvailable: vi.fn().mockReturnValue(false)
}));

vi.mock('../../composers/composer-base.ts', () => ({
  getInsertModeFromEvent: vi.fn().mockReturnValue(InsertMode.Append)
}));

let shouldAutoSelect = false;
let shouldAutoSwitchToSmartCut = false;
// When set, the next picker to open resolves as if its switch had been flipped to `Create` (issue #297).
let autoSwitchToFolderThenNameName: null | string = null;

interface AsyncModule {
  readonly invokeAsyncSafely: ($function: () => Promise<void>) => void;
}

interface SwitchToFolderThenNameResult {
  readonly action: 'switch-to-folder-then-name';
  readonly name: string;
}

interface SwitchToSmartCutResult {
  readonly action: 'switch-to-smart-cut';
}

interface WithChooseAsync {
  readonly onChooseSuggestionAsync: (item: unknown, $event: KeyboardEvent | MouseEvent) => Promise<void>;
}

interface WithReturnToFolderThenNameFlag {
  readonly shouldReturnToFolderThenNameOnCreate: boolean;
}

interface WithSwitchToSmartCut {
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup and callbacks reassign this shared fixture state.
  isSelected: boolean;
  readonly promiseResolve: (result: SwitchToFolderThenNameResult | SwitchToSmartCutResult) => void;
}

vi.mock('../../ui/suggest-modal-base.ts', async () => {
  const obsidian = await vi.importActual<typeof import('obsidian')>('obsidian');

  const asyncModule = await import('@mnaoumov/typescript-lib/async') as AsyncModule;

  class MockSuggestModalBase extends obsidian.SuggestModal<unknown> {
    protected allowCreateNewFile = false;
    protected readonly pluginSettingsComponent: PluginSettingsComponent;
    protected shouldAllowOnlyCurrentFolder = false;
    protected shouldShowAlias = false;
    protected shouldShowImages = true;
    protected shouldShowMarkdown = true;
    protected shouldShowNonAttachments = true;
    protected shouldShowNonFileBookmarks = false;
    protected shouldShowNonImageAttachments = true;
    protected shouldShowUnresolved = false;
    protected sourceFile: TFile;

    public constructor(params: SuggestModalBaseConstructorParams) {
      super(params.app);
      this.sourceFile = params.sourceFile;
      this.pluginSettingsComponent = params.pluginSettingsComponent;
      this.shouldAllowOnlyCurrentFolder = params.pluginSettingsComponent.settings.shouldAllowOnlyCurrentFolderByDefault;
    }

    public getSuggestions(_query: string): unknown[] {
      return [];
    }

    public onChooseSuggestion(item: unknown, $event: KeyboardEvent | MouseEvent): void {
      asyncModule.invokeAsyncSafely(() => (castTo<WithChooseAsync>(this)).onChooseSuggestionAsync(item, $event));
    }

    public override onOpen(): void {
      if (autoSwitchToFolderThenNameName !== null) {
        // Emulate the switch flipped to `Create` in a picker the folder-then-name setting opened (issue #297).
        const modal = castTo<WithSwitchToSmartCut>(this);
        modal.isSelected = true;
        modal.promiseResolve({ action: 'switch-to-folder-then-name', name: autoSwitchToFolderThenNameName });
        autoSwitchToFolderThenNameName = null;
        return;
      }
      if (shouldAutoSwitchToSmartCut) {
        // Emulate the modal's Alt+S "switch to smart cut" action (its own code is UI-only / v8-ignored):
        // Resolve with a switch result so prepareForSplitFile takes its switch branch.
        const modal = castTo<WithSwitchToSmartCut>(this);
        modal.isSelected = true;
        modal.promiseResolve({ action: 'switch-to-smart-cut' });
        return;
      }
      if (shouldAutoSelect) {
        this.onChooseSuggestion(null, { shiftKey: false } as MouseEvent);
      }
      super.onOpen();
    }

    public renderSuggestion(): void {
      noop();
    }

    public override selectActiveSuggestion(_event: KeyboardEvent | MouseEvent): void {
      noop();
    }

    public override updateSuggestions(): void {
      noop();
    }

    // The real one reads `Editor > Spellcheck` off the vault and writes an attribute on `inputEl`; both
    // belong to the base, so they are proved by `suggest-modal-base.test.ts` and the desktop case rather
    // than here, where the base is a stand-in.
    protected refreshNewFileButton(): void {
      noop();
    }

    protected refreshSpellcheck(): void {
      noop();
    }
  }
  return { SuggestModalBase: MockSuggestModalBase };
});

vi.mock('../split-composer.ts', () => ({
  getSelections: vi.fn().mockReturnValue([{ endOffset: 10, startOffset: 0 }])
}));

vi.mock('../../headings/headings.ts', () => ({
  extractHeading: vi.fn().mockReturnValue('Test Heading')
}));

vi.mock('./split-note-name-modal.ts', async () => {
  // The ACTION enum is real: a stand-in for it would let a test pass against a member the modal does not
  // have, which is the one thing these tests are for.
  const actual = await vi.importActual<typeof import('./split-note-name-modal.ts')>('./split-note-name-modal.ts');
  return { ...actual, openSplitNoteNameModal: vi.fn() };
});

vi.mock('../../ui/select-folder-modal.ts', () => ({
  selectFolder: vi.fn(),
  selectFolderForNewNote: vi.fn()
}));

const mockOpenSplitNoteNameModal = vi.mocked(openSplitNoteNameModal);
const mockSelectFolder = vi.mocked(selectFolder);
const mockSelectFolderForNewNote = vi.mocked(selectFolderForNewNote);

interface MockPluginOptions {
  readonly defaultSplitTargetMode?: SplitTargetMode;
  readonly shouldAllowOnlyCurrentFolderByDefault?: boolean;
  readonly shouldAskBeforeSplitting?: boolean;
  readonly shouldAskForTargetFolderWhenSplitting?: boolean;
  readonly shouldChooseFolderBeforeNameWhenSplitting?: boolean;
  readonly shouldConvertBlockMetadataToFrontmatterByDefault?: boolean;
  readonly shouldSplitHeadingsAutomatically?: boolean;
}

interface SelectItemResult {
  readonly isNewTargetFile: boolean;
  readonly targetFile: TFile;
}

const mockTargetFile = strictProxy<TFile>({ path: 'folder/target.md' });

const mockSelectItem = vi.fn(
  (): Promise<SelectItemResult> => Promise.resolve({ isNewTargetFile: false, targetFile: mockTargetFile })
);

const mockShowNotice = vi.fn();
// Shared across the suite because every call site needs one and no test cares about another's notices;
// `mockClear` in `beforeEach` keeps the call history per-test.
const pluginNoticeComponent = strictProxy<PluginNoticeComponent>({ showNotice: castTo<PluginNoticeComponent['showNotice']>(mockShowNotice) });

/**
 * The subset of the item selector's constructor params these tests assert are threaded through.
 */
interface CapturedSplitItemSelectorParams {
  readonly inputValue: string;
  readonly isModifier: boolean;
  readonly shouldAllowOnlyCurrentFolder: boolean;
  readonly shouldForceSplitIntoFolder: boolean;
  readonly splitTargetMode: SplitTargetMode;
  readonly targetParentFolderOverride: null | TFolder;
}

let capturedSplitItemSelectorParams: CapturedSplitItemSelectorParams | null = null;

const mockOpenMinimizableModal = vi.mocked(openMinimizableModal);

/**
 * The folder the issue-#261 pair's first prompt answers with.
 */
const chosenFolder = castTo<TFolder>({ getParentPrefix: () => 'chosen-folder/', path: 'chosen-folder' });

vi.mock('../split-item-selector.ts', () => {
  class MockSplitItemSelector {
    public constructor(params: CapturedSplitItemSelectorParams) {
      capturedSplitItemSelectorParams = params;
    }

    public selectItem(): Promise<SelectItemResult> {
      return mockSelectItem();
    }
  }
  return { SplitItemSelector: MockSplitItemSelector };
});

function createMockApp(): App {
  return strictProxy<App>({
    internalPlugins: strictProxy<InternalPlugins>({
      getEnabledPluginById: castTo<InternalPlugins['getEnabledPluginById']>(vi.fn().mockReturnValue(null))
    }),
    metadataCache: strictProxy<MetadataCache>({
      getFileCache: vi.fn().mockReturnValue(null),
      isUserIgnored: vi.fn().mockReturnValue(false),
      unresolvedLinks: {}
    }),
    vault: strictProxy<Vault>({
      getFileByPath: vi.fn().mockReturnValue(null),
      getFiles: vi.fn().mockReturnValue([]),
      getMarkdownFiles: vi.fn().mockReturnValue([])
    }),

    viewRegistry: strictProxy<ViewRegistry>({
      isExtensionRegistered: vi.fn().mockReturnValue(true)
    }),
    workspace: createMockWorkspace()
  });
}

function createMockEditor(): Editor {
  return strictProxy<Editor>({
    cm: strictProxy({
      state: strictProxy({
        sliceDoc: vi.fn().mockReturnValue('selected text')
      })
    }),
    getSelection: vi.fn().mockReturnValue('# Heading\nsome text')
  });
}

function createMockLeaf(): WorkspaceLeaf {
  return strictProxy<WorkspaceLeaf>({ openFile: vi.fn().mockResolvedValue(undefined) });
}

function createMockMoveNoticeComponent(): MoveNoticeComponent {
  return strictProxy<MoveNoticeComponent>({
    refreshButtons: vi.fn(),
    showNotice: vi.fn().mockReturnValue(strictProxy<Notice>({ hide: vi.fn() }))
  });
}

function createMockPluginSettingsComponent(options?: MockPluginOptions): PluginSettingsComponent {
  const shouldAskBeforeSplitting = options?.shouldAskBeforeSplitting ?? false;
  const shouldSplitHeadingsAutomatically = options?.shouldSplitHeadingsAutomatically ?? false;

  return strictProxy<PluginSettingsComponent>({
    editAndSave: vi.fn().mockResolvedValue(undefined),
    settings: strictProxy({
      defaultFrontmatterMergeStrategy: FrontmatterMergeStrategy.MergeAndPreferNewValues,
      defaultSplitTargetMode: options?.defaultSplitTargetMode ?? SplitTargetMode.Create,
      isPathIgnored: vi.fn().mockReturnValue(false),
      shouldAllowOnlyCurrentFolderByDefault: options?.shouldAllowOnlyCurrentFolderByDefault ?? false,
      shouldAllowSplitIntoUnresolvedPathByDefault: true,
      shouldAskBeforeSplitting,
      shouldAskForTargetFolderWhenSplitting: options?.shouldAskForTargetFolderWhenSplitting ?? false,
      shouldChooseFolderBeforeNameWhenSplitting: options?.shouldChooseFolderBeforeNameWhenSplitting ?? false,
      shouldConvertBlockMetadataToFrontmatterByDefault: options?.shouldConvertBlockMetadataToFrontmatterByDefault ?? false,
      shouldFixFootnotesByDefault: true,
      shouldIncludeFrontmatterWhenSplittingByDefault: false,
      shouldLockAllNotesWhenMarkingSelection: false,
      shouldMergeHeadingsByDefault: false,
      shouldOfferCurrentNoteWhenSplitting: true,
      shouldShowModalInstructions: true,
      shouldSplitHeadingsAutomatically,
      shouldTreatTitleAsPathByDefault: true
    })
  });
}

function createMockResourceLockComponent(): ResourceLockComponent {
  const unlockForPath = vi.fn();
  // The real lock is released by disposing the returned `Disposable`; model that as
  // `unlockForPath` so a `using` scope-exit disposal is observable through the same spy.
  return strictProxy<ResourceLockComponent>({
    lockForPath: castTo<ResourceLockComponent['lockForPath']>(vi.fn((params: ResourceLockComponentLockForPathParams) => ({
      [Symbol.dispose]: (): void => {
        unlockForPath(params.pathOrFile);
      }
    }))),
    unlockForPath
  });
}

function createMockSelectionHighlightComponent(): SelectionHighlightComponent {
  return strictProxy<SelectionHighlightComponent>({
    addHighlight: vi.fn().mockReturnValue({ [Symbol.dispose]: vi.fn() })
  });
}

function createMockSourceFile(): TFile {
  return strictProxy<TFile>({
    extension: 'md',
    name: 'source.md',
    parent: strictProxy<TFolder>({
      getParentPrefix: () => 'folder/',
      path: 'folder'
    }),
    path: 'folder/source.md',
    stat: strictProxy({ mtime: 0 })
  });
}

function createMockWorkspace(): Workspace {
  return strictProxy<Workspace>({
    getLeaf: castTo<Workspace['getLeaf']>(vi.fn().mockReturnValue(createMockLeaf())),
    getRecentFiles: vi.fn().mockReturnValue([])
  });
}

/**
 * Asserts that the folder filter the flow handed to `selectFolder` refuses exactly the paths the
 * split/extract content filter ignores.
 *
 * `selectFolder` is mocked, so nothing else ever calls the filter: without this, the rule deciding which
 * folders a new note may be created in would go untested.
 *
 * @param pluginSettingsComponent - The settings component the flow ran with.
 */
function expectFolderFilterFollowsSplitContentFilter(pluginSettingsComponent: PluginSettingsComponent): void {
  const isAllowedFolder = mockSelectFolder.mock.calls[0]?.[0]?.isAllowedFolder;
  const isPathIgnored = vi.mocked(pluginSettingsComponent.settings.isPathIgnored);
  isPathIgnored.mockImplementation((path) => path === 'ignored-folder');

  expect(isAllowedFolder?.(castTo<TFolder>({ path: 'ignored-folder' }))).toBe(false);
  expect(isAllowedFolder?.(castTo<TFolder>({ path: 'allowed-folder' }))).toBe(true);
  expect(isPathIgnored).toHaveBeenLastCalledWith('allowed-folder', CommandCategory.SplitAndExtract, true);
}

describe('prepareForSplitFile', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    capturedSplitItemSelectorParams = null;
    shouldAutoSelect = false;
    autoSwitchToFolderThenNameName = null;
    shouldAutoSwitchToSmartCut = false;
    mockShowNotice.mockClear();
    mockSelectFolder.mockReset();
    mockSelectFolderForNewNote.mockReset();
    // The pair's folder prompt answers through the one `selectFolder` mock unless a test says otherwise, so
    // its cases read as "the folder prompt answered X" whichever entry point asked.
    mockSelectFolderForNewNote.mockImplementation(async (params) => {
      const folder = await selectFolder(params);
      return folder ? { folder, kind: 'folder' } : null;
    });
    mockOpenSplitNoteNameModal.mockReset();
    mockOpenMinimizableModal.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should return null when modal is cancelled', async () => {
    const sourceFile = createMockSourceFile();
    const editor = createMockEditor();
    const resourceLockComponent = createMockResourceLockComponent();
    const app = createMockApp();
    const pluginSettingsComponent = createMockPluginSettingsComponent();

    const promise = prepareForSplitFile({ app, editor, pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, sourceFile });
    await vi.advanceTimersByTimeAsync(0);
    const result = await promise;
    expect(result).toBeNull();
  });

  it('should use extractHeading when heading is undefined', async () => {
    const sourceFile = createMockSourceFile();
    const editor = createMockEditor();
    const resourceLockComponent = createMockResourceLockComponent();
    const app = createMockApp();
    const pluginSettingsComponent = createMockPluginSettingsComponent();

    const promise = prepareForSplitFile({ app, editor, pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, sourceFile });
    await vi.advanceTimersByTimeAsync(0);
    const result = await promise;
    expect(result).toBeNull();
  });

  it('marks the selection to move and stays on the source note when switching to smart cut', async () => {
    // Switching to smart cut from the picker must NOT open any note (issue #141): the picker only has a
    // merely-highlighted suggestion the user never chose, so the active note must stay put.
    shouldAutoSwitchToSmartCut = true;
    const sourceFile = createMockSourceFile();
    const editor = createMockEditor();
    const resourceLockComponent = createMockResourceLockComponent();
    const app = createMockApp();
    const pluginSettingsComponent = createMockPluginSettingsComponent();
    const moveSelectionBuffer = new MoveSelectionBuffer();
    const moveNoticeComponent = createMockMoveNoticeComponent();
    const selectionHighlightComponent = createMockSelectionHighlightComponent();

    const promise = prepareForSplitFile({ app, editor, moveNoticeComponent, moveSelectionBuffer, pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, selectionHighlightComponent, sourceFile });
    await vi.advanceTimersByTimeAsync(0);
    const result = await promise;

    expect(result).toBeNull();
    expect(moveSelectionBuffer.hasMark()).toBe(true);
    expect(moveNoticeComponent.showNotice).toHaveBeenCalled();
    expect(vi.mocked(app.workspace.getLeaf(false).openFile)).not.toHaveBeenCalled();
  });

  it('should treat empty string heading as undefined', async () => {
    const sourceFile = createMockSourceFile();
    const editor = createMockEditor();
    const resourceLockComponent = createMockResourceLockComponent();
    const app = createMockApp();
    const pluginSettingsComponent = createMockPluginSettingsComponent();

    const promise = prepareForSplitFile({ app, editor, heading: '', pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, sourceFile });
    await vi.advanceTimersByTimeAsync(0);
    const result = await promise;
    expect(result).toBeNull();
  });

  it('should use provided heading', async () => {
    const sourceFile = createMockSourceFile();
    const editor = createMockEditor();
    const resourceLockComponent = createMockResourceLockComponent();
    const app = createMockApp();
    const pluginSettingsComponent = createMockPluginSettingsComponent();

    const promise = prepareForSplitFile({ app, editor, heading: 'Custom Heading', pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, sourceFile });
    await vi.advanceTimersByTimeAsync(0);
    const result = await promise;
    expect(result).toBeNull();
  });

  it('should skip modal when shouldSkipModal is true', async () => {
    const sourceFile = createMockSourceFile();
    const editor = createMockEditor();
    const resourceLockComponent = createMockResourceLockComponent();
    const app = createMockApp();
    const pluginSettingsComponent = createMockPluginSettingsComponent({ shouldAskBeforeSplitting: false });

    const result = await prepareForSplitFile({ app, editor, heading: 'Heading', pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, shouldSkipModal: true, sourceFile });
    expect(result).not.toBeNull();
    expect(result?.targetFile).toBe(mockTargetFile);
    expect(result?.insertMode).toBe(InsertMode.Append);
  });

  it('should return all settings when shouldSkipModal and not shouldAskBeforeSplitting', async () => {
    const sourceFile = createMockSourceFile();
    const editor = createMockEditor();
    const resourceLockComponent = createMockResourceLockComponent();
    const app = createMockApp();
    const pluginSettingsComponent = createMockPluginSettingsComponent({ shouldAskBeforeSplitting: false });

    const result = await prepareForSplitFile({ app, editor, heading: 'Heading', pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, shouldSkipModal: true, sourceFile });
    expect(result).not.toBeNull();
    expect(result?.frontmatterMergeStrategy).toBe(FrontmatterMergeStrategy.MergeAndPreferNewValues);
    expect(result?.shouldAllowOnlyCurrentFolder).toBe(false);
    expect(result?.shouldAllowSplitIntoUnresolvedPath).toBe(true);
    expect(result?.shouldMergeHeadings).toBe(false);
    expect(result?.shouldIncludeFrontmatter).toBe(false);
  });

  it('reports a refused name transform and cancels, instead of letting it escape (issue #203)', async () => {
    // With the picker skipped there is no prompt to report into, so this is the only place the user can
    // learn that their `Name transform template` is the reason nothing happened.
    const sourceFile = createMockSourceFile();
    const editor = createMockEditor();
    const resourceLockComponent = createMockResourceLockComponent();
    const app = createMockApp();
    const pluginSettingsComponent = createMockPluginSettingsComponent({ shouldAskBeforeSplitting: false });
    mockSelectItem.mockRejectedValueOnce(new NameTransformError('Name transform template produced a multi-line name'));

    const result = await prepareForSplitFile({ app, editor, heading: 'Heading', pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, shouldSkipModal: true, sourceFile });

    expect(result).toBeNull();
    expect(mockShowNotice.mock.calls.some(([content]) => content instanceof DocumentFragment && content.textContent === 'Name transform template produced a multi-line name'))
      .toBe(true);
  });

  it('lets an unexpected failure through, so a real bug is not reported as a configuration problem', async () => {
    const sourceFile = createMockSourceFile();
    const editor = createMockEditor();
    const resourceLockComponent = createMockResourceLockComponent();
    const app = createMockApp();
    const pluginSettingsComponent = createMockPluginSettingsComponent({ shouldAskBeforeSplitting: false });
    mockSelectItem.mockRejectedValueOnce(new Error('boom'));

    await expect(prepareForSplitFile({ app, editor, heading: 'Heading', pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, shouldSkipModal: true, sourceFile }))
      .rejects.toThrow('boom');
    expect(mockShowNotice).not.toHaveBeenCalled();
  });

  it('should create the new note in the source folder when the caller forces it', async () => {
    // The recursive split (issue #79) needs each pass's new note to land beside its source, whatever the
    // `Should allow only current folder by default` setting says — that is what makes the tree nest.
    const sourceFile = createMockSourceFile();
    const editor = createMockEditor();
    const resourceLockComponent = createMockResourceLockComponent();
    const app = createMockApp();
    const pluginSettingsComponent = createMockPluginSettingsComponent({ shouldAskBeforeSplitting: false });

    const result = await prepareForSplitFile({
      app,
      editor,
      heading: 'Heading',
      pluginNoticeComponent,
      pluginSettingsComponent,
      resourceLockComponent,
      shouldAllowOnlyCurrentFolderOverride: true,
      shouldSkipModal: true,
      sourceFile
    });

    expect(result?.shouldAllowOnlyCurrentFolder).toBe(true);
    expect(capturedSplitItemSelectorParams?.shouldAllowOnlyCurrentFolder).toBe(true);
  });

  it('should let an explicit false override win over the setting (issue #173)', async () => {
    // The override is a TRI-state resolved with `??`, so `false` is not "do not override" — it forces
    // Obsidian's own new-file location even with the setting on. That is the lever the recursive split's
    // root pass pulls to root its tree in the `Default location for new notes`.
    const sourceFile = createMockSourceFile();
    const editor = createMockEditor();
    const resourceLockComponent = createMockResourceLockComponent();
    const app = createMockApp();
    const pluginSettingsComponent = createMockPluginSettingsComponent({ shouldAllowOnlyCurrentFolderByDefault: true, shouldAskBeforeSplitting: false });

    const result = await prepareForSplitFile({
      app,
      editor,
      heading: 'Heading',
      pluginNoticeComponent,
      pluginSettingsComponent,
      resourceLockComponent,
      shouldAllowOnlyCurrentFolderOverride: false,
      shouldSkipModal: true,
      sourceFile
    });

    expect(result?.shouldAllowOnlyCurrentFolder).toBe(false);
    expect(capturedSplitItemSelectorParams?.shouldAllowOnlyCurrentFolder).toBe(false);
  });

  it('should fall back to the setting when no override is given', async () => {
    const sourceFile = createMockSourceFile();
    const editor = createMockEditor();
    const resourceLockComponent = createMockResourceLockComponent();
    const app = createMockApp();
    const pluginSettingsComponent = createMockPluginSettingsComponent({ shouldAllowOnlyCurrentFolderByDefault: true, shouldAskBeforeSplitting: false });

    const result = await prepareForSplitFile({ app, editor, heading: 'Heading', pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, shouldSkipModal: true, sourceFile });

    expect(result?.shouldAllowOnlyCurrentFolder).toBe(true);
  });

  it('should pass the forced folder split through to the item selector', async () => {
    const sourceFile = createMockSourceFile();
    const editor = createMockEditor();
    const resourceLockComponent = createMockResourceLockComponent();
    const app = createMockApp();
    const pluginSettingsComponent = createMockPluginSettingsComponent({ shouldAskBeforeSplitting: false });

    await prepareForSplitFile({
      app,
      editor,
      heading: 'Heading',
      pluginNoticeComponent,
      pluginSettingsComponent,
      resourceLockComponent,
      shouldForceSplitIntoFolder: true,
      shouldSkipModal: true,
      sourceFile
    });

    expect(capturedSplitItemSelectorParams?.shouldForceSplitIntoFolder).toBe(true);
  });

  it('should create the target of a heading-driven split whatever the default mode is', async () => {
    const sourceFile = createMockSourceFile();
    const editor = createMockEditor();
    const resourceLockComponent = createMockResourceLockComponent();
    const app = createMockApp();
    // `Merge` as the DEFAULT is what makes this meaningful: the picker never opens for a heading-driven
    // split, so it must still name a brand-new note after the heading (issue #227).
    const pluginSettingsComponent = createMockPluginSettingsComponent({ defaultSplitTargetMode: SplitTargetMode.Merge, shouldAskBeforeSplitting: false });

    await prepareForSplitFile({ app, editor, heading: 'Heading', pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, shouldSkipModal: true, sourceFile });

    expect(capturedSplitItemSelectorParams?.splitTargetMode).toBe(SplitTargetMode.Create);
    // The switch replaced the held-`Mod` rule on this path, so the flag is no longer what decides it.
    expect(capturedSplitItemSelectorParams?.isModifier).toBe(false);
  });

  it('should not force the folder split for an ordinary heading-driven split', async () => {
    const sourceFile = createMockSourceFile();
    const editor = createMockEditor();
    const resourceLockComponent = createMockResourceLockComponent();
    const app = createMockApp();
    const pluginSettingsComponent = createMockPluginSettingsComponent({ shouldAskBeforeSplitting: false });

    await prepareForSplitFile({ app, editor, heading: 'Heading', pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, shouldSkipModal: true, sourceFile });

    expect(capturedSplitItemSelectorParams?.shouldForceSplitIntoFolder).toBe(false);
  });

  it('should skip the confirmation when the caller already confirmed the whole operation', async () => {
    // The recursive split confirms once up front and then runs many splits; confirming each would be
    // unusable. `shouldAskBeforeSplitting` stays on, so this proves the override and not the setting.
    const sourceFile = createMockSourceFile();
    const editor = createMockEditor();
    const resourceLockComponent = createMockResourceLockComponent();
    const app = createMockApp();
    const pluginSettingsComponent = createMockPluginSettingsComponent({ shouldAskBeforeSplitting: true });

    const result = await prepareForSplitFile({
      app,
      editor,
      heading: 'Heading',
      pluginNoticeComponent,
      pluginSettingsComponent,
      resourceLockComponent,
      shouldSkipConfirmation: true,
      shouldSkipModal: true,
      sourceFile
    });

    expect(result).not.toBeNull();
    expect(result?.targetFile).toBe(mockTargetFile);
  });

  it('should skip the confirmation for a heading-driven split when splitting headings automatically', async () => {
    // Issue #79: a heading-driven split must run start-to-finish without prompting when the setting is on,
    // even though `shouldAskBeforeSplitting` would otherwise open the confirmation dialog.
    const sourceFile = createMockSourceFile();
    const editor = createMockEditor();
    const resourceLockComponent = createMockResourceLockComponent();
    const app = createMockApp();
    const pluginSettingsComponent = createMockPluginSettingsComponent({ shouldAskBeforeSplitting: true, shouldSplitHeadingsAutomatically: true });

    const result = await prepareForSplitFile({ app, editor, heading: 'Heading', pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, shouldSkipModal: true, sourceFile });

    expect(result).not.toBeNull();
    expect(result?.targetFile).toBe(mockTargetFile);
  });

  it('should still confirm a manually-targeted split when splitting headings automatically', async () => {
    // The setting only covers heading-driven splits (`shouldSkipModal`); an ordinary split keeps asking.
    shouldAutoSelect = true;
    const sourceFile = createMockSourceFile();
    const editor = createMockEditor();
    const resourceLockComponent = createMockResourceLockComponent();
    const app = createMockApp();
    const pluginSettingsComponent = createMockPluginSettingsComponent({ shouldAskBeforeSplitting: true, shouldSplitHeadingsAutomatically: true });

    const promise = prepareForSplitFile({ app, editor, pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, sourceFile });
    await vi.advanceTimersByTimeAsync(0);
    const result = await promise;

    // The confirmation dialog is never resolved in unit tests, so reaching it yields null.
    expect(result).toBeNull();
  });

  it('should return null when confirm dialog is rejected', async () => {
    const sourceFile = createMockSourceFile();
    const editor = createMockEditor();
    const resourceLockComponent = createMockResourceLockComponent();
    const app = createMockApp();
    const pluginSettingsComponent = createMockPluginSettingsComponent({ shouldAskBeforeSplitting: true });

    const promise = prepareForSplitFile({ app, editor, heading: 'Heading', pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, shouldSkipModal: true, sourceFile });
    await vi.advanceTimersByTimeAsync(0);
    const result = await promise;
    expect(result).toBeNull();
  });

  it('should trash new target file when confirm rejected and file is new', async () => {
    const sourceFile = createMockSourceFile();
    const editor = createMockEditor();
    const resourceLockComponent = createMockResourceLockComponent();
    const app = createMockApp();
    const pluginSettingsComponent = createMockPluginSettingsComponent({ shouldAskBeforeSplitting: true });

    const { trashSafe } = await import('@mnaoumov/obsidian-lib/vault');

    mockSelectItem.mockResolvedValueOnce({ isNewTargetFile: true, targetFile: mockTargetFile });

    const promise = prepareForSplitFile({ app, editor, heading: 'Heading', pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, shouldSkipModal: true, sourceFile });
    await vi.advanceTimersByTimeAsync(0);
    const result = await promise;
    expect(result).toBeNull();
    expect(trashSafe).toHaveBeenCalledWith(app, mockTargetFile);
  });

  it('should return result when user selects item via modal and shouldAskBeforeSplitting is false', async () => {
    shouldAutoSelect = true;
    const sourceFile = createMockSourceFile();
    const editor = createMockEditor();
    const resourceLockComponent = createMockResourceLockComponent();
    const app = createMockApp();
    const pluginSettingsComponent = createMockPluginSettingsComponent({ shouldAskBeforeSplitting: false });

    const promise = prepareForSplitFile({ app, editor, pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, sourceFile });
    await vi.advanceTimersByTimeAsync(0);
    const result = await promise;
    expect(result).not.toBeNull();
    expect(result?.targetFile).toBe(mockTargetFile);
  });

  it('should return null when confirm dialog rejects after modal selection', async () => {
    shouldAutoSelect = true;
    const sourceFile = createMockSourceFile();
    const editor = createMockEditor();
    const resourceLockComponent = createMockResourceLockComponent();
    const app = createMockApp();
    const pluginSettingsComponent = createMockPluginSettingsComponent({ shouldAskBeforeSplitting: true });

    const promise = prepareForSplitFile({ app, editor, pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, sourceFile });
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(0);
    const result = await promise;
    expect(result).toBeNull();
  });

  it('should lock the source note while the modal is open and unlock it afterwards', async () => {
    const sourceFile = createMockSourceFile();
    const editor = createMockEditor();
    const resourceLockComponent = createMockResourceLockComponent();
    const app = createMockApp();
    const pluginSettingsComponent = createMockPluginSettingsComponent();

    const promise = prepareForSplitFile({ app, editor, pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, sourceFile });
    expect(vi.mocked(resourceLockComponent.lockForPath).mock.calls.map((call) => call[0].pathOrFile)).toContain(sourceFile);
    expect(resourceLockComponent.unlockForPath).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(0);
    await promise;
    expect(resourceLockComponent.unlockForPath).toHaveBeenCalledWith(sourceFile);
  });

  it('should say in the confirmation dialog that a new note takes the heading\'s block metadata as properties (discussion #319)', async () => {
    const { checkIsBlockMetadataAvailable } = await import('../../integrations/advanced-metadata-cache.ts');
    vi.mocked(checkIsBlockMetadataAvailable).mockReturnValue(true);
    try {
      const sourceFile = createMockSourceFile();
      const editor = createMockEditor();
      const resourceLockComponent = createMockResourceLockComponent();
      const app = createMockApp();
      const pluginSettingsComponent = createMockPluginSettingsComponent({
        shouldAskBeforeSplitting: true,
        shouldConvertBlockMetadataToFrontmatterByDefault: true
      });
      mockSelectItem.mockResolvedValueOnce({ isNewTargetFile: true, targetFile: mockTargetFile });

      const promise = prepareForSplitFile({ app, editor, heading: 'Heading', pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, shouldSkipModal: true, sourceFile });
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(0);
      await promise;
      // Asked at the dialog, because only a note this split creates takes the block.
      expect(checkIsBlockMetadataAvailable).toHaveBeenCalledWith(app);
    } finally {
      vi.mocked(checkIsBlockMetadataAvailable).mockReturnValue(false);
    }
  });

  it('should lock the target note while the confirmation dialog is open and unlock both notes afterwards', async () => {
    const sourceFile = createMockSourceFile();
    const editor = createMockEditor();
    const resourceLockComponent = createMockResourceLockComponent();
    const app = createMockApp();
    const pluginSettingsComponent = createMockPluginSettingsComponent({ shouldAskBeforeSplitting: true });

    const promise = prepareForSplitFile({ app, editor, heading: 'Heading', pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, shouldSkipModal: true, sourceFile });
    await vi.advanceTimersByTimeAsync(0);
    await promise;
    const lockedPaths = vi.mocked(resourceLockComponent.lockForPath).mock.calls.map((call) => call[0].pathOrFile);
    expect(lockedPaths).toContain(sourceFile);
    expect(lockedPaths).toContain(mockTargetFile);
    expect(resourceLockComponent.unlockForPath).toHaveBeenCalledWith(sourceFile);
    expect(resourceLockComponent.unlockForPath).toHaveBeenCalledWith(mockTargetFile);
  });

  // Issue #238. Name first, path second: once the name is settled the flow ASKS where the note goes,
  // instead of the destination falling out of a setting, a typed path, or Obsidian's default new-note
  // location - which is where the reporter's extract silently landed.
  describe('the target folder prompt', () => {
    const pickedFolder = strictProxy<TFolder>({ getParentPrefix: () => 'picked-folder/', path: 'picked-folder' });

    it('should not ask when the setting is off', async () => {
      shouldAutoSelect = true;
      const sourceFile = createMockSourceFile();
      const editor = createMockEditor();
      const resourceLockComponent = createMockResourceLockComponent();
      const app = createMockApp();
      const pluginSettingsComponent = createMockPluginSettingsComponent({ shouldAskBeforeSplitting: false });

      const promise = prepareForSplitFile({ app, editor, pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, sourceFile });
      await vi.advanceTimersByTimeAsync(0);
      const result = await promise;

      expect(result).not.toBeNull();
      expect(mockSelectFolder).not.toHaveBeenCalled();
      expect(capturedSplitItemSelectorParams?.targetParentFolderOverride).toBeNull();
    });

    it('should ask once the name is chosen and hand the folder to the item selector', async () => {
      shouldAutoSelect = true;
      mockSelectFolder.mockResolvedValue(pickedFolder);
      const sourceFile = createMockSourceFile();
      const editor = createMockEditor();
      const resourceLockComponent = createMockResourceLockComponent();
      const app = createMockApp();
      const pluginSettingsComponent = createMockPluginSettingsComponent({ shouldAskBeforeSplitting: false, shouldAskForTargetFolderWhenSplitting: true });

      const promise = prepareForSplitFile({ app, editor, pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, sourceFile });
      await vi.advanceTimersByTimeAsync(0);
      const result = await promise;

      expect(result).not.toBeNull();
      expect(mockSelectFolder).toHaveBeenCalledTimes(1);
      expect(mockSelectFolder.mock.calls[0]?.[0]?.placeholder).toBe('Select folder to create the new note in...');
      // The source note is locked for the whole setup flow, so an unlock request has to close this prompt.
      expect(mockSelectFolder.mock.calls[0]?.[0]?.abortController).toBeInstanceOf(AbortController);
      expect(capturedSplitItemSelectorParams?.targetParentFolderOverride).toBe(pickedFolder);
      expectFolderFilterFollowsSplitContentFilter(pluginSettingsComponent);
    });

    it('should not ask when the picker never opened', async () => {
      // A heading-driven split derives everything from the heading and asks the user nothing, so it must
      // not grow a prompt of its own.
      const sourceFile = createMockSourceFile();
      const editor = createMockEditor();
      const resourceLockComponent = createMockResourceLockComponent();
      const app = createMockApp();
      const pluginSettingsComponent = createMockPluginSettingsComponent({ shouldAskBeforeSplitting: false, shouldAskForTargetFolderWhenSplitting: true });

      const result = await prepareForSplitFile({ app, editor, heading: 'Heading', pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, shouldSkipModal: true, sourceFile });

      expect(result).not.toBeNull();
      expect(mockSelectFolder).not.toHaveBeenCalled();
    });

    it('should not ask when merging into an existing note', async () => {
      // A `Merge` writes into a note that already exists, so there is no folder left to choose.
      shouldAutoSelect = true;
      const sourceFile = createMockSourceFile();
      const editor = createMockEditor();
      const resourceLockComponent = createMockResourceLockComponent();
      const app = createMockApp();
      const pluginSettingsComponent = createMockPluginSettingsComponent({
        defaultSplitTargetMode: SplitTargetMode.Merge,
        shouldAskBeforeSplitting: false,
        shouldAskForTargetFolderWhenSplitting: true
      });

      const promise = prepareForSplitFile({ app, editor, pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, sourceFile });
      await vi.advanceTimersByTimeAsync(0);
      const result = await promise;

      expect(result).not.toBeNull();
      expect(capturedSplitItemSelectorParams?.splitTargetMode).toBe(SplitTargetMode.Merge);
      expect(mockSelectFolder).not.toHaveBeenCalled();
    });

    it('should reopen the picker when the folder prompt is dismissed', async () => {
      // Dismissing is "never mind, let me fix the name", not "abandon the operation" — so the flow goes
      // back to the picker and asks again, rather than returning null.
      shouldAutoSelect = true;
      mockSelectFolder.mockResolvedValueOnce(null).mockResolvedValueOnce(pickedFolder);
      const sourceFile = createMockSourceFile();
      const editor = createMockEditor();
      const resourceLockComponent = createMockResourceLockComponent();
      const app = createMockApp();
      const pluginSettingsComponent = createMockPluginSettingsComponent({ shouldAskBeforeSplitting: false, shouldAskForTargetFolderWhenSplitting: true });

      const promise = prepareForSplitFile({ app, editor, pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, sourceFile });
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(0);
      const result = await promise;

      expect(result).not.toBeNull();
      expect(mockSelectFolder).toHaveBeenCalledTimes(2);
      expect(capturedSplitItemSelectorParams?.targetParentFolderOverride).toBe(pickedFolder);
    });
  });

  /*
   * Issue #261: the picker's box names the new note AND filters existing notes at the same time, and the
   * reporter wants those two questions asked separately. With the setting on the picker never opens: a
   * folder prompt comes first, a plain name prompt second.
   */
  describe('choosing the folder before the name (issue #261)', () => {
    it('should ask for the folder and then the name, and never open the picker', async () => {
      mockSelectFolder.mockResolvedValue(chosenFolder);
      mockOpenSplitNoteNameModal.mockResolvedValue({ action: SplitNoteNameAction.Create, name: 'typed name' });
      const sourceFile = createMockSourceFile();
      const editor = createMockEditor();
      const resourceLockComponent = createMockResourceLockComponent();
      const app = createMockApp();
      const pluginSettingsComponent = createMockPluginSettingsComponent({
        shouldAskBeforeSplitting: false,
        shouldChooseFolderBeforeNameWhenSplitting: true
      });

      const result = await prepareForSplitFile({ app, editor, pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, sourceFile });

      expect(result).not.toBeNull();
      // The picker is what the pair REPLACES, so its absence is the feature, not a side effect.
      // Counted rather than asserted with `toHaveBeenCalled`: a failure would pretty-format the recorded
      // `strictProxy` modal, which throws on the first unmocked property it probes.
      expect(mockOpenMinimizableModal.mock.calls).toHaveLength(0);
      expect(mockSelectFolder).toHaveBeenCalledTimes(1);
      expect(mockOpenSplitNoteNameModal).toHaveBeenCalledTimes(1);
      expect(capturedSplitItemSelectorParams?.targetParentFolderOverride).toBe(chosenFolder);
      expect(capturedSplitItemSelectorParams?.inputValue).toBe('typed name');
      expect(capturedSplitItemSelectorParams?.splitTargetMode).toBe(SplitTargetMode.Create);
      expectFolderFilterFollowsSplitContentFilter(pluginSettingsComponent);
    });

    it('should abandon the split when the folder prompt is dismissed', async () => {
      mockSelectFolder.mockResolvedValue(null);
      const sourceFile = createMockSourceFile();
      const editor = createMockEditor();
      const resourceLockComponent = createMockResourceLockComponent();
      const app = createMockApp();
      const pluginSettingsComponent = createMockPluginSettingsComponent({
        shouldAskBeforeSplitting: false,
        shouldChooseFolderBeforeNameWhenSplitting: true
      });

      const result = await prepareForSplitFile({ app, editor, pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, sourceFile });

      // Unlike the issue-#238 prompt, there is no picker to fall back to — these two prompts ARE the flow.
      expect(result).toBeNull();
      expect(mockOpenSplitNoteNameModal).not.toHaveBeenCalled();
    });

    it('should abandon the split when the name prompt is dismissed', async () => {
      mockSelectFolder.mockResolvedValue(chosenFolder);
      mockOpenSplitNoteNameModal.mockResolvedValue(null);
      const sourceFile = createMockSourceFile();
      const editor = createMockEditor();
      const resourceLockComponent = createMockResourceLockComponent();
      const app = createMockApp();
      const pluginSettingsComponent = createMockPluginSettingsComponent({
        shouldAskBeforeSplitting: false,
        shouldChooseFolderBeforeNameWhenSplitting: true
      });

      const result = await prepareForSplitFile({ app, editor, pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, sourceFile });

      expect(result).toBeNull();
    });

    it('should stay out of the way of a merge default', async () => {
      // Someone whose default is `Merge` is asking for the picker, and since issue #280 the pair has
      // nothing to offer them that the picker does not — its `Switch to merge` leads straight back here.
      shouldAutoSelect = true;
      const sourceFile = createMockSourceFile();
      const editor = createMockEditor();
      const resourceLockComponent = createMockResourceLockComponent();
      const app = createMockApp();
      const pluginSettingsComponent = createMockPluginSettingsComponent({
        defaultSplitTargetMode: SplitTargetMode.Merge,
        shouldAskBeforeSplitting: false,
        shouldChooseFolderBeforeNameWhenSplitting: true
      });

      const promise = prepareForSplitFile({ app, editor, pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, sourceFile });
      await vi.advanceTimersByTimeAsync(0);
      const result = await promise;

      expect(result).not.toBeNull();
      expect(mockSelectFolder).not.toHaveBeenCalled();
      expect(mockOpenSplitNoteNameModal).not.toHaveBeenCalled();
      expect(mockOpenMinimizableModal.mock.calls.length).toBeGreaterThan(0);
    });

    it('should still run under a merge default when the flow cannot merge', async () => {
      // `Create empty note at cursor...` opens in `Create` whatever the default says (issue #244), so the
      // gate must read that EFFECTIVE mode: reading the raw `Merge` default left the picker stuck in a
      // `Create` it could not leave, with the setting on and doing nothing.
      mockSelectFolder.mockResolvedValue(chosenFolder);
      mockOpenSplitNoteNameModal.mockResolvedValue({ action: SplitNoteNameAction.Create, name: 'typed name' });
      const sourceFile = createMockSourceFile();
      const editor = createMockEditor();
      const resourceLockComponent = createMockResourceLockComponent();
      const app = createMockApp();
      const pluginSettingsComponent = createMockPluginSettingsComponent({
        defaultSplitTargetMode: SplitTargetMode.Merge,
        shouldAskBeforeSplitting: false,
        shouldChooseFolderBeforeNameWhenSplitting: true
      });

      const result = await prepareForSplitFile({
        app,
        canMergeIntoExistingNote: false,
        editor,
        pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent,
        sourceFile
      });

      expect(result).not.toBeNull();
      expect(mockOpenMinimizableModal.mock.calls).toHaveLength(0);
      expect(mockSelectFolder).toHaveBeenCalledTimes(1);
      expect(mockOpenSplitNoteNameModal).toHaveBeenCalledTimes(1);
      expect(capturedSplitItemSelectorParams?.splitTargetMode).toBe(SplitTargetMode.Create);
    });

    it('should stay out of the way of a heading-driven split', async () => {
      const sourceFile = createMockSourceFile();
      const editor = createMockEditor();
      const resourceLockComponent = createMockResourceLockComponent();
      const app = createMockApp();
      const pluginSettingsComponent = createMockPluginSettingsComponent({
        shouldAskBeforeSplitting: false,
        shouldChooseFolderBeforeNameWhenSplitting: true
      });

      const result = await prepareForSplitFile({ app, editor, heading: 'Heading', pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, shouldSkipModal: true, sourceFile });

      // That pass has both answers already; growing two prompts would be a regression of issue #143.
      expect(result).not.toBeNull();
      expect(mockSelectFolder).not.toHaveBeenCalled();
      expect(mockOpenSplitNoteNameModal).not.toHaveBeenCalled();
    });
  });

  /*
   * Issue #280: the pair above took the `Create` / `Merge` switch off the table, because the switch lives
   * in the picker the pair replaces. The name box now carries the two detours that gives it back.
   */
  describe('the name box\'s detours (issue #280)', () => {
    function createFolderThenNameSettings(): PluginSettingsComponent {
      return createMockPluginSettingsComponent({
        shouldAskBeforeSplitting: false,
        shouldChooseFolderBeforeNameWhenSplitting: true
      });
    }

    it('should hand the pass to the picker in Merge when the name box switches', async () => {
      // The whole point of the issue: with the setting on, a merge was unreachable without going back to
      // the settings tab. Asserted on the mode the ITEM SELECTOR is given, which is what actually decides
      // whether an existing note can be chosen — not on the modal's internal field.
      shouldAutoSelect = true;
      mockSelectFolder.mockResolvedValue(chosenFolder);
      mockOpenSplitNoteNameModal.mockResolvedValue({ action: SplitNoteNameAction.SwitchToMerge, name: 'typed name' });
      const sourceFile = createMockSourceFile();
      const editor = createMockEditor();
      const resourceLockComponent = createMockResourceLockComponent();
      const app = createMockApp();
      const pluginSettingsComponent = createFolderThenNameSettings();

      const promise = prepareForSplitFile({ app, editor, pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, sourceFile });
      await vi.advanceTimersByTimeAsync(0);
      const result = await promise;

      expect(result).not.toBeNull();
      expect(capturedSplitItemSelectorParams?.splitTargetMode).toBe(SplitTargetMode.Merge);
      // The pair is abandoned, so the folder it chose must NOT be forced on the picker's own resolution.
      expect(capturedSplitItemSelectorParams?.targetParentFolderOverride).toBeNull();
      expect(mockOpenMinimizableModal.mock.calls.length).toBeGreaterThan(0);
    });

    it('should not reach Merge on a flow that has nothing to merge', async () => {
      // `Create empty note at cursor...` (issue #244). The button is disabled there, but the refusal has to
      // hold in the flow too: a disabled control is a statement, not a guarantee.
      shouldAutoSelect = true;
      mockSelectFolder.mockResolvedValue(chosenFolder);
      mockOpenSplitNoteNameModal.mockResolvedValue({ action: SplitNoteNameAction.SwitchToMerge, name: 'typed name' });
      const sourceFile = createMockSourceFile();
      const editor = createMockEditor();
      const resourceLockComponent = createMockResourceLockComponent();
      const app = createMockApp();
      const pluginSettingsComponent = createFolderThenNameSettings();

      const promise = prepareForSplitFile({
        app,
        canMergeIntoExistingNote: false,
        editor,
        pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent,
        sourceFile
      });
      await vi.advanceTimersByTimeAsync(0);
      const result = await promise;

      expect(result).not.toBeNull();
      expect(capturedSplitItemSelectorParams?.splitTargetMode).toBe(SplitTargetMode.Create);
    });

    it('should tell the name box whether merging is available at all', async () => {
      mockSelectFolder.mockResolvedValue(chosenFolder);
      mockOpenSplitNoteNameModal.mockResolvedValue({ action: SplitNoteNameAction.Create, name: 'typed name' });
      const sourceFile = createMockSourceFile();
      const editor = createMockEditor();
      const resourceLockComponent = createMockResourceLockComponent();
      const app = createMockApp();
      const pluginSettingsComponent = createFolderThenNameSettings();

      await prepareForSplitFile({
        app,
        canMergeIntoExistingNote: false,
        editor,
        pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent,
        sourceFile
      });

      expect(mockOpenSplitNoteNameModal.mock.calls[0]?.[0].canMergeIntoExistingNote).toBe(false);
      expect(mockOpenSplitNoteNameModal.mock.calls[0]?.[0].folderPath).toBe(chosenFolder.path);
    });

    it('should reopen the folder prompt, keeping what was typed, on Change target folder', async () => {
      const otherFolder = castTo<TFolder>({ getParentPrefix: () => 'other-folder/', path: 'other-folder' });
      mockSelectFolder.mockResolvedValueOnce(chosenFolder).mockResolvedValueOnce(otherFolder);
      mockOpenSplitNoteNameModal
        .mockResolvedValueOnce({ action: SplitNoteNameAction.ChangeFolder, name: 'edited name' })
        .mockResolvedValueOnce({ action: SplitNoteNameAction.Create, name: 'edited name' });
      const sourceFile = createMockSourceFile();
      const editor = createMockEditor();
      const resourceLockComponent = createMockResourceLockComponent();
      const app = createMockApp();
      const pluginSettingsComponent = createFolderThenNameSettings();

      const result = await prepareForSplitFile({ app, editor, pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, sourceFile });

      expect(result).not.toBeNull();
      expect(mockSelectFolder).toHaveBeenCalledTimes(2);
      // The name typed before the detour is what the box reopens holding — losing it is what makes a
      // "let me just change the folder" into a retype.
      expect(mockOpenSplitNoteNameModal.mock.calls[1]?.[0].defaultValue).toBe('edited name');
      expect(mockOpenSplitNoteNameModal.mock.calls[1]?.[0].folderPath).toBe(otherFolder.path);
      expect(capturedSplitItemSelectorParams?.targetParentFolderOverride).toBe(otherFolder);
    });

    it('should abandon the split when the reopened folder prompt is dismissed', async () => {
      mockSelectFolder.mockResolvedValueOnce(chosenFolder).mockResolvedValueOnce(null);
      mockOpenSplitNoteNameModal.mockResolvedValue({ action: SplitNoteNameAction.ChangeFolder, name: 'typed name' });
      const sourceFile = createMockSourceFile();
      const editor = createMockEditor();
      const resourceLockComponent = createMockResourceLockComponent();
      const app = createMockApp();
      const pluginSettingsComponent = createFolderThenNameSettings();

      const result = await prepareForSplitFile({ app, editor, pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, sourceFile });

      expect(result).toBeNull();
      expect(mockOpenSplitNoteNameModal).toHaveBeenCalledTimes(1);
    });
  });

  /*
   * Issue #297: the folder prompt is the first thing an extract shows with the setting on, and it had no
   * switch, so a merge cost an arbitrary folder choice to reach the name box's `Switch to merge`. And the
   * picker that `Merge` leads to has to come back to the pair when its switch is flipped to `Create`.
   */
  describe('the create/merge switch before the folder (issue #297)', () => {
    function createFolderThenNameSettings(defaultSplitTargetMode = SplitTargetMode.Create): PluginSettingsComponent {
      return createMockPluginSettingsComponent({
        defaultSplitTargetMode,
        shouldAskBeforeSplitting: false,
        shouldChooseFolderBeforeNameWhenSplitting: true
      });
    }

    it('should hand the pass to the picker in Merge when the folder prompt switches, without asking for a name', async () => {
      shouldAutoSelect = true;
      mockSelectFolderForNewNote.mockResolvedValue({ kind: 'switch-to-merge' });
      const sourceFile = createMockSourceFile();
      const editor = createMockEditor();
      const resourceLockComponent = createMockResourceLockComponent();
      const app = createMockApp();
      const pluginSettingsComponent = createFolderThenNameSettings();

      const promise = prepareForSplitFile({ app, editor, pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, sourceFile });
      await vi.advanceTimersByTimeAsync(0);
      const result = await promise;

      expect(result).not.toBeNull();
      expect(mockSelectFolderForNewNote).toHaveBeenCalledTimes(1);
      expect(mockOpenSplitNoteNameModal).not.toHaveBeenCalled();
      expect(mockOpenMinimizableModal.mock.calls).toHaveLength(1);
      expect(capturedSplitItemSelectorParams?.splitTargetMode).toBe(SplitTargetMode.Merge);
      expect(capturedSplitItemSelectorParams?.targetParentFolderOverride).toBeNull();
    });

    it('should tell the folder prompt whether merging is available at all', async () => {
      mockSelectFolder.mockResolvedValue(chosenFolder);
      mockOpenSplitNoteNameModal.mockResolvedValue({ action: SplitNoteNameAction.Create, name: 'typed name' });
      const sourceFile = createMockSourceFile();
      const editor = createMockEditor();
      const resourceLockComponent = createMockResourceLockComponent();
      const app = createMockApp();

      await prepareForSplitFile({ app, editor, pluginNoticeComponent, pluginSettingsComponent: createFolderThenNameSettings(), resourceLockComponent, sourceFile });
      await prepareForSplitFile({
        app,
        canMergeIntoExistingNote: false,
        editor,
        pluginNoticeComponent,
        pluginSettingsComponent: createFolderThenNameSettings(),
        resourceLockComponent,
        sourceFile
      });

      expect(mockSelectFolderForNewNote.mock.calls[0]?.[0].canMergeIntoExistingNote).toBe(true);
      expect(mockSelectFolderForNewNote.mock.calls[1]?.[0].canMergeIntoExistingNote).toBe(false);
    });

    it('should come back to the folder and the name when the picker\'s switch asks for Create', async () => {
      // A merge is remembered as the default (issue #245), after which the pair no longer applies and the
      // picker opens in `Merge`. Flipping it to `Create` there must not let the creation be typed into the
      // picker's box — the one thing the setting exists to take away.
      autoSwitchToFolderThenNameName = 'typed name';
      mockSelectFolder.mockResolvedValue(chosenFolder);
      mockOpenSplitNoteNameModal.mockResolvedValue({ action: SplitNoteNameAction.Create, name: 'typed name' });
      const sourceFile = createMockSourceFile();
      const editor = createMockEditor();
      const resourceLockComponent = createMockResourceLockComponent();
      const app = createMockApp();
      const pluginSettingsComponent = createFolderThenNameSettings(SplitTargetMode.Merge);

      const promise = prepareForSplitFile({ app, editor, pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, sourceFile });
      await vi.advanceTimersByTimeAsync(0);
      const result = await promise;

      expect(result).not.toBeNull();
      expect(mockOpenMinimizableModal.mock.calls).toHaveLength(1);
      expect(mockSelectFolderForNewNote).toHaveBeenCalledTimes(1);
      expect(mockOpenSplitNoteNameModal.mock.calls[0]?.[0].defaultValue).toBe('typed name');
      expect(capturedSplitItemSelectorParams?.splitTargetMode).toBe(SplitTargetMode.Create);
      expect(capturedSplitItemSelectorParams?.targetParentFolderOverride).toBe(chosenFolder);
    });

    it('should tell the picker to come back only while the setting is on', async () => {
      shouldAutoSelect = true;
      const sourceFile = createMockSourceFile();
      const editor = createMockEditor();
      const resourceLockComponent = createMockResourceLockComponent();
      const app = createMockApp();

      for (const shouldChooseFolderBeforeNameWhenSplitting of [true, false]) {
        const promise = prepareForSplitFile({
          app,
          editor,
          pluginNoticeComponent,
          pluginSettingsComponent: createMockPluginSettingsComponent({
            defaultSplitTargetMode: SplitTargetMode.Merge,
            shouldAskBeforeSplitting: false,
            shouldChooseFolderBeforeNameWhenSplitting
          }),
          resourceLockComponent,
          sourceFile
        });
        await vi.advanceTimersByTimeAsync(0);
        await promise;
      }

      const flags = mockOpenMinimizableModal.mock.calls.map(
        ([modal]) => castTo<WithReturnToFolderThenNameFlag>(modal).shouldReturnToFolderThenNameOnCreate
      );
      expect(flags).toEqual([true, false]);
    });
  });

  describe('remembering the last split target mode (issues #245, #264)', () => {
    // What the picker WROTE, by replaying the `editAndSave` callback against a settings stand-in. The
    // component mock resolves without applying the edit, so the value has to be read out of the callback.
    async function applyRememberedMode(pluginSettingsComponent: PluginSettingsComponent): Promise<null | SplitTargetMode> {
      const editAndSave = vi.mocked(pluginSettingsComponent.editAndSave);
      const editor = editAndSave.mock.calls[0]?.[0];
      if (!editor) {
        return null;
      }
      const settingsToEdit = { defaultSplitTargetMode: SplitTargetMode.Create };
      await editor(castTo<PluginSettings>(settingsToEdit));
      return settingsToEdit.defaultSplitTargetMode;
    }

    it('should save the mode the target was chosen in', async () => {
      shouldAutoSelect = true;
      const sourceFile = createMockSourceFile();
      const editor = createMockEditor();
      const resourceLockComponent = createMockResourceLockComponent();
      const app = createMockApp();
      const pluginSettingsComponent = createMockPluginSettingsComponent({
        defaultSplitTargetMode: SplitTargetMode.Merge
      });

      const promise = prepareForSplitFile({ app, editor, pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, sourceFile });
      await vi.advanceTimersByTimeAsync(0);
      const result = await promise;

      expect(result).not.toBeNull();
      expect(pluginSettingsComponent.editAndSave).toHaveBeenCalledTimes(1);
      expect(await applyRememberedMode(pluginSettingsComponent)).toBe(SplitTargetMode.Merge);
    });

    it('should save nothing when the picker never opened', async () => {
      // A heading-driven split SYNTHESIZES `Create` for its heading-named note without ever showing a
      // switch, so saving it would reset a `Merge` default from a screen the user never saw.
      const sourceFile = createMockSourceFile();
      const editor = createMockEditor();
      const resourceLockComponent = createMockResourceLockComponent();
      const app = createMockApp();
      const pluginSettingsComponent = createMockPluginSettingsComponent({
        defaultSplitTargetMode: SplitTargetMode.Merge
      });

      const result = await prepareForSplitFile({
        app,
        editor,
        heading: 'Heading',
        pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent,
        shouldSkipModal: true,
        sourceFile
      });

      expect(result).not.toBeNull();
      expect(pluginSettingsComponent.editAndSave).not.toHaveBeenCalled();
    });

    it('should save nothing when the flow cannot merge at all', async () => {
      // `Create empty note at cursor...` forces `Create` because it has nothing to merge (issue #244).
      // That is the flow's constraint, not the user's answer, so it must not overwrite their `Merge`.
      shouldAutoSelect = true;
      const sourceFile = createMockSourceFile();
      const editor = createMockEditor();
      const resourceLockComponent = createMockResourceLockComponent();
      const app = createMockApp();
      const pluginSettingsComponent = createMockPluginSettingsComponent({
        defaultSplitTargetMode: SplitTargetMode.Merge
      });

      const promise = prepareForSplitFile({
        app,
        canMergeIntoExistingNote: false,
        editor,
        pluginNoticeComponent,
        pluginSettingsComponent,
        resourceLockComponent,
        sourceFile
      });
      await vi.advanceTimersByTimeAsync(0);
      const result = await promise;

      expect(result).not.toBeNull();
      expect(capturedSplitItemSelectorParams?.splitTargetMode).toBe(SplitTargetMode.Create);
      expect(pluginSettingsComponent.editAndSave).not.toHaveBeenCalled();
    });
  });

  it('should cancel and unlock when the lock is aborted while the modal is open', async () => {
    const sourceFile = createMockSourceFile();
    const editor = createMockEditor();
    const resourceLockComponent = createMockResourceLockComponent();
    const app = createMockApp();
    const pluginSettingsComponent = createMockPluginSettingsComponent();

    const promise = prepareForSplitFile({ app, editor, pluginNoticeComponent, pluginSettingsComponent, resourceLockComponent, sourceFile });
    // Simulate the user unlocking: abort the controller the lock was registered with.
    const abortController = vi.mocked(resourceLockComponent.lockForPath).mock.calls[0]?.[0]?.abortController;
    expect(abortController).toBeInstanceOf(AbortController);
    abortController?.abort();
    await vi.advanceTimersByTimeAsync(0);
    const result = await promise;
    expect(result).toBeNull();
    expect(resourceLockComponent.unlockForPath).toHaveBeenCalledWith(sourceFile);
  });
});
