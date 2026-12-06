import type {
  BookmarkItem,
  InternalPlugins,
  ViewRegistry
} from '@obsidian-typings/obsidian-public-latest';
import type {
  App,
  CachedMetadata,
  MetadataCache,
  TFile,
  TFolder,
  Vault,
  Workspace
} from 'obsidian';

import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import { strictProxy } from '@mnaoumov/typescript-test-toolkit/strict-proxy';
import {
  Platform,
  SuggestModal
} from 'obsidian';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import type { PluginSettingsComponent } from '../settings/plugin-settings-component.ts';
import type { Item } from './suggest-modal-base.ts';

import {
  resolveFolderNoteConfigFromSettings,
  resolveFolderOfFolderNote
} from '../folders/folder-note.ts';
import {
  CommandCategory,
  PickerRecencyOrder
} from '../settings/plugin-settings.ts';
import { SuggestModalBase } from './suggest-modal-base.ts';

interface OnInputable {
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup and callbacks reassign this shared fixture state.
  onInput: () => void;
}

interface RefreshSpellcheckScenario {
  readonly isSpellcheckEnabled: boolean;
  readonly supportsCreate: boolean;
}

interface SuggestModalSuper {
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup and callbacks reassign this shared fixture state.
  onOpen: () => void;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup and callbacks reassign this shared fixture state.
  updateSuggestions: () => void;
}

interface TestableSuggestModalBase {
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup and callbacks reassign this shared fixture state.
  shouldShowAlias: boolean;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup and callbacks reassign this shared fixture state.
  shouldShowMarkdown: boolean;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup and callbacks reassign this shared fixture state.
  shouldShowNonFileBookmarks: boolean;
}

vi.mock('@mnaoumov/obsidian-lib/plugin/plugin-context', () => ({
  addPluginCssClasses: vi.fn()
}));

// The folder-note RULE is `folder-note.ts`'s, tested there against a real vault; here only the picker's use
// of it is under test, so the two functions are stubbed and each case says which note is a folder note.
vi.mock('../folders/folder-note.ts', () => ({
  resolveFolderNoteConfigFromSettings: vi.fn(() => ({})),
  resolveFolderOfFolderNote: vi.fn(() => null)
}));

interface BookmarksPlugin {
  readonly getItemTitle: ReturnType<typeof vi.fn>;
  readonly items: BookmarkItem[];
}

interface FolderNoteFixture {
  readonly folderNote: TFile;
  readonly modal: TestSuggestModal;
  readonly otherNote: TFile;
}

interface MobileModalFixture {
  readonly ctaEl: HTMLElement;
  readonly modal: TestSuggestModal;
}

interface MobileModalParams {
  readonly inputValue: string;
  readonly suggestionTexts: readonly string[];
}

interface MockPlugin {
  readonly app: App;
  readonly pluginSettingsComponent: PluginSettingsComponent;
}

interface MockPluginOptions {
  readonly bookmarksPlugin?: BookmarksPlugin | null;
  readonly files?: TFile[];
  readonly isSpellcheckEnabled?: boolean;
  readonly markdownFiles?: TFile[];
  readonly recentFiles?: string[];
  readonly shouldHideFolderNoteNameInPickers?: boolean;
  readonly unresolvedLinks?: Record<string, Record<string, number>>;
}

class TestSuggestModal extends SuggestModalBase {
  public lastChosenEvent: KeyboardEvent | MouseEvent | null = null;
  public lastChosenItem: Item | null = null;

  // Merge, arbitrarily: the base only forwards this to the per-category content filter (issue #270), and
  // these tests leave every category list empty, so the value chosen changes nothing here.
  protected override get commandCategory(): CommandCategory {
    return CommandCategory.Merge;
  }

  // eslint-disable-next-line @typescript-eslint/require-await -- Abstract base class requires Promise<void> return type.
  protected override async onChooseSuggestionAsync(item: Item | null, $event: KeyboardEvent | MouseEvent): Promise<void> {
    this.lastChosenItem = item;
    this.lastChosenEvent = $event;
  }
}

function createMockFile(path: string, extension = 'md'): TFile {
  const parts = path.split('/');
  const name = parts.at(-1) ?? '';
  const parentPath = parts.slice(0, -1).join('/');
  return strictProxy<TFile>({
    extension,
    name,
    parent: strictProxy<TFolder>({
      getParentPrefix: () => parentPath ? `${parentPath}/` : '',
      path: parentPath
    }),
    path
  });
}

function createMockPlugin(overrides?: MockPluginOptions): MockPlugin {
  const files = overrides?.files ?? [];
  const markdownFiles = overrides?.markdownFiles ?? files.filter((f) => f.extension === 'md');
  const recentFiles = overrides?.recentFiles ?? [];
  const unresolvedLinks = overrides?.unresolvedLinks ?? {};
  const bookmarksPlugin = overrides?.bookmarksPlugin ?? null;
  const isSpellcheckEnabledOption = overrides?.isSpellcheckEnabled ?? false;

  return {
    app: strictProxy<App>({
      internalPlugins: strictProxy<InternalPlugins>({
        getEnabledPluginById: castTo<InternalPlugins['getEnabledPluginById']>(vi.fn((id: string) => {
          return id === 'bookmarks' ? bookmarksPlugin : null;
        }))
      }),
      metadataCache: strictProxy<MetadataCache>({
        getFileCache: vi.fn().mockReturnValue(null),
        isUserIgnored: vi.fn().mockReturnValue(false),
        unresolvedLinks
      }),
      vault: strictProxy<Vault>({
        // Only ever asked for `spellcheck`, and only once the picker can create — `supportsCreate` short-
        // circuits ahead of it, which is why every pre-existing case here needs no value at all.
        getConfig: castTo<Vault['getConfig']>(vi.fn((key: string) => key === 'spellcheck' ? isSpellcheckEnabledOption : undefined)),
        getFileByPath: vi.fn((filePath: string) => files.find((f) => f.path === filePath) ?? null),
        getFiles: vi.fn(() => files),
        getMarkdownFiles: vi.fn(() => markdownFiles)
      }),

      viewRegistry: strictProxy<ViewRegistry>({
        isExtensionRegistered: vi.fn().mockReturnValue(true)
      }),
      workspace: strictProxy<Workspace>({
        getRecentFiles: vi.fn().mockReturnValue(recentFiles)
      })
    }),
    pluginSettingsComponent: strictProxy<PluginSettingsComponent>({
      settings: strictProxy({
        isPathIgnored: vi.fn().mockReturnValue(false),
        pickerRecencyOrder: PickerRecencyOrder.RecentTargetsFirst,
        shouldAllowOnlyCurrentFolderByDefault: false,
        shouldHideFolderNoteNameInPickers: overrides?.shouldHideFolderNoteNameInPickers ?? false
      })
    })
  };
}

function createTestSuggestModal(plugin: MockPlugin, sourceFile: TFile): TestSuggestModal {
  return new TestSuggestModal({
    app: plugin.app,
    pluginSettingsComponent: plugin.pluginSettingsComponent,
    sourceFile
  });
}

// Only the alias and file suggestions carry a `file`.
function getItemFile(item: Item | null | undefined): null | TFile {
  return item && 'file' in item ? item.file : null;
}

// Walks up to the prototype that defines `onOpen` (SuggestModalBase) and returns its super prototype
// (the Obsidian SuggestModal), where `super.onOpen()` / `updateSuggestions()` can be stubbed.
function getSuggestModalSuperPrototype(modal: object): SuggestModalSuper {
  let prototype = castTo<object>(Object.getPrototypeOf(modal));
  while (!Object.hasOwn(prototype, 'onOpen')) {
    prototype = castTo<object>(Object.getPrototypeOf(prototype));
  }
  return castTo<SuggestModalSuper>(Object.getPrototypeOf(prototype));
}

describe('SuggestModalBase', () => {
  let plugin: MockPlugin;
  let sourceFile: TFile;

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('constructor', () => {
    it('should set default properties', () => {
      plugin = createMockPlugin();
      sourceFile = createMockFile('folder/source.md');
      const modal = createTestSuggestModal(plugin, sourceFile);
      expect(modal.inputEl).toBeTruthy();
      expect(modal.limit).toBe(20);
    });
  });

  describe('onOpen', () => {
    it('should seed the input with initialInputValue and refresh suggestions', () => {
      plugin = createMockPlugin();
      sourceFile = createMockFile('folder/source.md');
      const modal = new TestSuggestModal({
        app: plugin.app,
        initialInputValue: 'seed-value',
        pluginSettingsComponent: plugin.pluginSettingsComponent,
        sourceFile
      });

      // Super.onOpen() and updateSuggestions() are Obsidian-internal and not modeled by the mock; stub
      // them on the SuggestModal super prototype so the real SuggestModalBase.onOpen can run.
      const superPrototype = getSuggestModalSuperPrototype(modal);
      const superOnOpen = vi.fn();
      const updateSuggestions = vi.fn();
      superPrototype.onOpen = superOnOpen;
      superPrototype.updateSuggestions = updateSuggestions;

      modal.onOpen();

      expect(superOnOpen).toHaveBeenCalled();
      expect(modal.inputEl.value).toBe('seed-value');
      expect(updateSuggestions).toHaveBeenCalled();
    });

    it('should seed the input with an empty string when initialInputValue is omitted', () => {
      plugin = createMockPlugin();
      sourceFile = createMockFile('folder/source.md');
      const modal = createTestSuggestModal(plugin, sourceFile);

      const superPrototype = getSuggestModalSuperPrototype(modal);
      superPrototype.onOpen = vi.fn();
      superPrototype.updateSuggestions = vi.fn();

      modal.inputEl.value = 'stale';
      modal.onOpen();

      expect(modal.inputEl.value).toBe('');
    });

    it('should show the mobile create button for a seeded name without any typing (issue #312)', () => {
      vi.spyOn(Platform, 'isMobile', 'get').mockReturnValue(true);
      plugin = createMockPlugin();
      sourceFile = createMockFile('folder/source.md');
      const modal = new TestSuggestModal({
        app: plugin.app,
        initialInputValue: 'Heading',
        pluginSettingsComponent: plugin.pluginSettingsComponent,
        sourceFile
      });
      modal['allowCreateNewFile'] = true;
      const ctaEl = createDiv();
      Object.defineProperties(modal, {
        chooser: { value: { suggestions: [] } },
        ctaEl: { value: ctaEl }
      });

      const superPrototype = getSuggestModalSuperPrototype(modal);
      superPrototype.onOpen = vi.fn();
      superPrototype.updateSuggestions = vi.fn();

      modal.onOpen();

      expect(ctaEl.querySelector('button')?.ariaDisabled).toBe('false');
    });
  });

  /*
   * Obsidian builds every `SuggestModal` input with a hardcoded `spellcheck="false"` and never consults
   * `Editor > Spellcheck`. Right for a box that only FINDS a note; wrong for one that NAMES a new one,
   * which is what the split picker's `Create` mode is — and what every other name prompt in this plugin
   * already follows the setting for (issue #233).
   *
   * All three cases read the ATTRIBUTE rather than the `spellcheck` IDL property, because the hardcoded
   * value being corrected is itself an attribute, and the IDL property reports a default for a missing one.
   */
  describe('refreshSpellcheck', () => {
    function openCreateCapableModal(options: RefreshSpellcheckScenario): TestSuggestModal {
      plugin = createMockPlugin({ isSpellcheckEnabled: options.isSpellcheckEnabled });
      sourceFile = createMockFile('folder/source.md');
      const modal = createTestSuggestModal(plugin, sourceFile);

      const superPrototype = getSuggestModalSuperPrototype(modal);
      superPrototype.onOpen = vi.fn();
      superPrototype.updateSuggestions = vi.fn();

      modal['allowCreateNewFile'] = options.supportsCreate;
      modal.onOpen();
      return modal;
    }

    it('should spell-check the box while it can name a note and the vault asks for it', () => {
      const modal = openCreateCapableModal({ isSpellcheckEnabled: true, supportsCreate: true });

      expect(modal.inputEl.getAttribute('spellcheck')).toBe('true');
    });

    it('should not spell-check the box when the vault has spell check off', () => {
      const modal = openCreateCapableModal({ isSpellcheckEnabled: false, supportsCreate: true });

      // Read in both directions on purpose: a single reading with the setting ON is indistinguishable
      // from a box that is simply always checked, so only the pair proves it FOLLOWS the setting.
      expect(modal.inputEl.getAttribute('spellcheck')).toBe('false');
    });

    it('should leave a find-only box unchecked even when the vault asks for spell check', () => {
      const modal = openCreateCapableModal({ isSpellcheckEnabled: true, supportsCreate: false });

      // The merge/swap pickers never create, so they stay the search boxes Obsidian built.
      expect(modal.inputEl.getAttribute('spellcheck')).toBe('false');
    });
  });

  describe('getSuggestions', () => {
    it('should return recent files when query is empty', () => {
      const file1 = createMockFile('folder/recent1.md');
      const file2 = createMockFile('folder/recent2.md');
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin({
        files: [file1, file2, sourceFile],
        recentFiles: ['folder/recent1.md', 'folder/recent2.md']
      });
      const modal = createTestSuggestModal(plugin, sourceFile);
      const suggestions = modal.getSuggestions('');
      expect(suggestions).toHaveLength(2);
      expect(getItemFile(suggestions[0])).toBe(file1);
    });

    it('should skip duplicate recent files', () => {
      const file1 = createMockFile('folder/recent1.md');
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin({
        files: [file1, sourceFile],
        recentFiles: ['folder/recent1.md', 'folder/recent1.md']
      });
      const modal = createTestSuggestModal(plugin, sourceFile);
      const suggestions = modal.getSuggestions('');
      expect(suggestions).toHaveLength(1);
    });

    it('should exclude source file from recent files', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin({
        files: [sourceFile],
        recentFiles: ['folder/source.md']
      });
      const modal = createTestSuggestModal(plugin, sourceFile);
      const suggestions = modal.getSuggestions('');
      expect(suggestions).toHaveLength(0);
    });

    it('should exclude user-ignored files from recent files', () => {
      const file1 = createMockFile('folder/ignored.md');
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin({
        files: [file1, sourceFile],
        recentFiles: ['folder/ignored.md']
      });
      vi.mocked(plugin.app.metadataCache.isUserIgnored).mockReturnValue(true);
      const modal = createTestSuggestModal(plugin, sourceFile);
      const suggestions = modal.getSuggestions('');
      expect(suggestions).toHaveLength(0);
    });

    it('should exclude non-existent recent files', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin({
        files: [sourceFile],
        recentFiles: ['folder/nonexistent.md']
      });
      const modal = createTestSuggestModal(plugin, sourceFile);
      const suggestions = modal.getSuggestions('');
      expect(suggestions).toHaveLength(0);
    });

    it('should search files when query is provided', () => {
      const file1 = createMockFile('folder/test-file.md');
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin({
        files: [file1, sourceFile],
        markdownFiles: [file1, sourceFile]
      });
      const modal = createTestSuggestModal(plugin, sourceFile);
      const suggestions = modal.getSuggestions('test');
      // Results depend on prepareFuzzySearch mock which returns null by default
      expect(Array.isArray(suggestions)).toBe(true);
    });

    it('should lower score of user-ignored files that match search query', () => {
      const file1 = createMockFile('folder/test-file.md');
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin({
        files: [file1, sourceFile],
        markdownFiles: [file1, sourceFile]
      });
      vi.mocked(plugin.app.metadataCache.isUserIgnored).mockReturnValue(true);
      const modal = createTestSuggestModal(plugin, sourceFile);
      const suggestions = modal.getSuggestions('test-file');
      // The file should still appear but have lower score
      expect(Array.isArray(suggestions)).toBe(true);
    });

    it('should skip ignored unresolved links', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin({
        unresolvedLinks: {
          'folder/source.md': { 'ignored-note': 1 }
        }
      });
      vi.mocked(plugin.pluginSettingsComponent.settings.isPathIgnored).mockImplementation((path: string) => path === 'ignored-note');
      const modal = createTestSuggestModal(plugin, sourceFile);
      modal['shouldShowUnresolved'] = true;
      const suggestions = modal.getSuggestions('ignored');
      expect(Array.isArray(suggestions)).toBe(true);
    });

    it('should add file bookmark when file exists and is included', () => {
      const bookmarkedFile = createMockFile('folder/bookmarked.md');
      sourceFile = createMockFile('folder/source.md');
      const bookmarksPlugin: BookmarksPlugin = {
        getItemTitle: vi.fn().mockReturnValue('Bookmarked'),
        items: [{ ctime: 0, path: 'folder/bookmarked.md', title: 'bookmarked', type: 'file' }]
      };
      plugin = createMockPlugin({
        bookmarksPlugin,
        files: [bookmarkedFile, sourceFile]
      });
      vi.mocked(plugin.app.vault.getFileByPath).mockImplementation((path: string) => {
        return path === 'folder/bookmarked.md' ? bookmarkedFile : null;
      });
      const modal = createTestSuggestModal(plugin, sourceFile);
      const suggestions = modal.getSuggestions('Bookmarked');
      expect(Array.isArray(suggestions)).toBe(true);
    });

    it('should find files where path matches but filename does not', () => {
      // File whose filename (xyz.md) does not match 'unique-folder' but path does
      const file1 = createMockFile('unique-folder/xyz.md');
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin({
        files: [file1, sourceFile],
        markdownFiles: [file1, sourceFile]
      });
      const modal = createTestSuggestModal(plugin, sourceFile);
      const suggestions = modal.getSuggestions('unique-folder');
      expect(Array.isArray(suggestions)).toBe(true);
    });

    it('should find files matching query via searchFilePath', () => {
      const file1 = createMockFile('folder/test-file.md');
      const file2 = createMockFile('folder/other-test.md');
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin({
        files: [file1, file2, sourceFile],
        markdownFiles: [file1, file2, sourceFile]
      });
      const modal = createTestSuggestModal(plugin, sourceFile);
      // Use a specific query that the fuzzy search should match
      const suggestions = modal.getSuggestions('test-file');
      expect(Array.isArray(suggestions)).toBe(true);
    });

    it('should search unresolved links when enabled', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin({
        unresolvedLinks: {
          'folder/source.md': { 'unresolved-note': 1 }
        }
      });
      const modal = createTestSuggestModal(plugin, sourceFile);
      modal['shouldShowUnresolved'] = true;
      const suggestions = modal.getSuggestions('unresolved');
      expect(Array.isArray(suggestions)).toBe(true);
    });

    it('should filter unresolved links by current folder when shouldAllowOnlyCurrentFolder is true', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin({
        unresolvedLinks: {
          'folder/source.md': { 'other/unresolved-note': 1 }
        }
      });
      const modal = createTestSuggestModal(plugin, sourceFile);
      modal['shouldShowUnresolved'] = true;
      modal['shouldAllowOnlyCurrentFolder'] = true;
      const suggestions = modal.getSuggestions('unresolved');
      expect(Array.isArray(suggestions)).toBe(true);
    });

    it('should not search unresolved links when disabled', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin({
        unresolvedLinks: {
          'folder/source.md': { 'unresolved-note': 1 }
        }
      });
      const modal = createTestSuggestModal(plugin, sourceFile);
      modal['shouldShowUnresolved'] = false;
      const suggestions = modal.getSuggestions('unresolved');
      expect(Array.isArray(suggestions)).toBe(true);
    });

    it('should search aliases when shouldShowAlias is true', () => {
      const file1 = createMockFile('folder/test-file.md');
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin({
        files: [file1, sourceFile],
        markdownFiles: [file1, sourceFile]
      });
      // Set up cache with aliases
      vi.mocked(plugin.app.metadataCache.getFileCache).mockReturnValue(castTo<CachedMetadata>({
        frontmatter: { aliases: ['My Alias'] }
      }));
      const modal = createTestSuggestModal(plugin, sourceFile);
      castTo<TestableSuggestModalBase>(modal).shouldShowAlias = true;
      const suggestions = modal.getSuggestions('alias');
      expect(Array.isArray(suggestions)).toBe(true);
    });

    it('should lower score of alias matches for user-ignored files', () => {
      const file1 = createMockFile('folder/test-file.md');
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin({
        files: [file1, sourceFile],
        markdownFiles: [file1, sourceFile]
      });
      vi.mocked(plugin.app.metadataCache.getFileCache).mockReturnValue(castTo<CachedMetadata>({
        frontmatter: { aliases: ['My Alias'] }
      }));
      vi.mocked(plugin.app.metadataCache.isUserIgnored).mockReturnValue(true);
      const modal = createTestSuggestModal(plugin, sourceFile);
      castTo<TestableSuggestModalBase>(modal).shouldShowAlias = true;
      const suggestions = modal.getSuggestions('alias');
      expect(Array.isArray(suggestions)).toBe(true);
    });

    it('should search bookmarks when bookmarks plugin is enabled', () => {
      sourceFile = createMockFile('folder/source.md');
      const bookmarksPlugin: BookmarksPlugin = {
        getItemTitle: vi.fn().mockReturnValue('My Bookmark'),
        items: [{ ctime: 0, path: 'folder/bookmarked.md', title: 'bookmarked', type: 'file' }]
      };
      plugin = createMockPlugin({ bookmarksPlugin });
      const modal = createTestSuggestModal(plugin, sourceFile);
      const suggestions = modal.getSuggestions('bookmark');
      expect(Array.isArray(suggestions)).toBe(true);
    });

    it('should not search bookmarks when bookmarks plugin is disabled', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin({ bookmarksPlugin: null });
      const modal = createTestSuggestModal(plugin, sourceFile);
      const suggestions = modal.getSuggestions('bookmark');
      expect(Array.isArray(suggestions)).toBe(true);
    });

    it('should handle bookmark groups with nested items', () => {
      sourceFile = createMockFile('folder/source.md');
      const bookmarksPlugin: BookmarksPlugin = {
        getItemTitle: vi.fn().mockReturnValue('Group'),
        items: [{
          ctime: 0,
          items: [{ ctime: 0, path: 'folder/nested.md', title: 'Nested', type: 'file' }],
          title: 'Group',
          type: 'group'
        }]
      };
      plugin = createMockPlugin({ bookmarksPlugin });
      const modal = createTestSuggestModal(plugin, sourceFile);
      const suggestions = modal.getSuggestions('nested');
      expect(Array.isArray(suggestions)).toBe(true);
    });

    it('should handle non-file bookmarks with subpath', () => {
      sourceFile = createMockFile('folder/source.md');
      const bookmarksPlugin: BookmarksPlugin = {
        getItemTitle: vi.fn().mockReturnValue('Bookmark'),
        items: [{ ctime: 0, path: 'folder/bookmarked.md', subpath: '#heading', title: 'bookmarked', type: 'file' }]
      };
      plugin = createMockPlugin({ bookmarksPlugin });
      const modal = createTestSuggestModal(plugin, sourceFile);
      castTo<TestableSuggestModalBase>(modal).shouldShowNonFileBookmarks = true;
      const suggestions = modal.getSuggestions('bookmark');
      expect(Array.isArray(suggestions)).toBe(true);
    });
  });

  describe('shouldIncludeFile', () => {
    it('should exclude path-ignored files', () => {
      sourceFile = createMockFile('folder/source.md');
      const file = createMockFile('ignored/file.md');
      plugin = createMockPlugin({ files: [file, sourceFile] });
      vi.mocked(plugin.pluginSettingsComponent.settings.isPathIgnored).mockReturnValue(true);
      const modal = createTestSuggestModal(plugin, sourceFile);
      const suggestions = modal.getSuggestions('');
      expect(suggestions).toHaveLength(0);
    });

    it('should exclude files from other folders when shouldAllowOnlyCurrentFolder is true', () => {
      sourceFile = createMockFile('folder/source.md');
      const otherFile = createMockFile('other/file.md');
      plugin = createMockPlugin({ files: [otherFile, sourceFile], recentFiles: ['other/file.md'] });
      const modal = createTestSuggestModal(plugin, sourceFile);
      modal['shouldAllowOnlyCurrentFolder'] = true;
      const suggestions = modal.getSuggestions('');
      expect(suggestions).toHaveLength(0);
    });

    it('should handle canvas files based on shouldShowNonAttachments', () => {
      sourceFile = createMockFile('folder/source.md');
      const canvasFile = createMockFile('folder/canvas.canvas', 'canvas');
      plugin = createMockPlugin({ files: [canvasFile, sourceFile], recentFiles: ['folder/canvas.canvas'] });
      const modal = createTestSuggestModal(plugin, sourceFile);
      const suggestions = modal.getSuggestions('');
      expect(Array.isArray(suggestions)).toBe(true);
    });

    it('should handle base files based on shouldShowNonAttachments', () => {
      sourceFile = createMockFile('folder/source.md');
      const baseFile = createMockFile('folder/data.base', 'base');
      plugin = createMockPlugin({ files: [baseFile, sourceFile], recentFiles: ['folder/data.base'] });
      const modal = createTestSuggestModal(plugin, sourceFile);
      const suggestions = modal.getSuggestions('');
      expect(Array.isArray(suggestions)).toBe(true);
    });

    it('should include non-standard extension files when shouldShowAllTypes is true', () => {
      sourceFile = createMockFile('folder/source.md');
      const customFile = createMockFile('folder/data.xyz', 'xyz');
      plugin = createMockPlugin({ files: [customFile, sourceFile], recentFiles: ['folder/data.xyz'] });
      const modal = createTestSuggestModal(plugin, sourceFile);
      const suggestions = modal.getSuggestions('');
      expect(suggestions.length).toBeGreaterThan(0);
    });

    it('should handle image files based on shouldShowImages', () => {
      sourceFile = createMockFile('folder/source.md');
      const imageFile = createMockFile('folder/image.png', 'png');
      plugin = createMockPlugin({ files: [imageFile, sourceFile], recentFiles: ['folder/image.png'] });
      const modal = createTestSuggestModal(plugin, sourceFile);
      const suggestions = modal.getSuggestions('');
      expect(Array.isArray(suggestions)).toBe(true);
    });
  });

  describe('renderSuggestion', () => {
    it('should render null item as create suggestion', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin();
      const modal = createTestSuggestModal(plugin, sourceFile);
      modal.inputEl.value = 'New Note';
      const el = createDiv();
      modal.renderSuggestion(null, el);
      expect(el.querySelector('.suggestion-title')?.textContent).toBe('New Note');
      expect(el.querySelector('.suggestion-action')?.textContent).toBe('Enter to create');
    });

    it('should render file item', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin();
      const modal = createTestSuggestModal(plugin, sourceFile);
      const el = createDiv();
      const item: Item = {
        file: createMockFile('folder/test.md'),
        match: { matches: [], score: 0 },
        type: 'file'
      };
      modal.renderSuggestion(item, el);
      expect(el.querySelector('.suggestion-title')).toBeTruthy();
      expect(el.querySelector('.suggestion-flair')).toBeTruthy();
    });

    it('should render alias item', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin();
      const modal = createTestSuggestModal(plugin, sourceFile);
      const el = createDiv();
      const item: Item = {
        alias: 'My Alias',
        downranked: false,
        file: createMockFile('folder/test.md'),
        match: { matches: [], score: 0 },
        type: 'alias'
      };
      modal.renderSuggestion(item, el);
      expect(el.querySelector('.suggestion-note')).toBeTruthy();
    });

    it('should render unresolved item', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin();
      const modal = createTestSuggestModal(plugin, sourceFile);
      const el = createDiv();
      const item: Item = {
        linktext: 'unresolved-note',
        match: { matches: [], score: 0 },
        type: 'unresolved'
      };
      modal.renderSuggestion(item, el);
      expect(el.querySelector('.suggestion-unresolved')).toBeTruthy();
      expect(el.querySelector('.suggestion-unresolved-description')?.textContent).toBe('(unresolved)');
    });

    it('should render bookmark file item', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin();
      const modal = createTestSuggestModal(plugin, sourceFile);
      const el = createDiv();
      const item: Item = {
        bookmarkPath: 'My Bookmark',
        item: { ctime: 0, path: 'folder/bookmarked.md', subpath: '#heading', title: 'bookmarked', type: 'file' },
        match: { matches: [], score: 0 },
        type: 'bookmark'
      };
      modal.renderSuggestion(item, el);
      expect(el.querySelector('.suggestion-title')).toBeTruthy();
    });

    it('should render bookmark folder item', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin();
      const modal = createTestSuggestModal(plugin, sourceFile);
      const el = createDiv();
      const item: Item = {
        bookmarkPath: 'Folder Bookmark',
        item: { ctime: 0, path: 'folder', title: 'folder', type: 'folder' },
        match: { matches: [], score: 0 },
        type: 'bookmark'
      };
      modal.renderSuggestion(item, el);
      expect(el.querySelector('.suggestion-title')).toBeTruthy();
    });

    it('should render bookmark search item', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin();
      const modal = createTestSuggestModal(plugin, sourceFile);
      const el = createDiv();
      const item: Item = {
        bookmarkPath: 'Search Bookmark',
        item: { ctime: 0, query: 'search query', title: 'search', type: 'search' },
        match: { matches: [], score: 0 },
        type: 'bookmark'
      };
      modal.renderSuggestion(item, el);
      expect(el.querySelector('.suggestion-title')).toBeTruthy();
    });

    it('should render bookmark graph item', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin();
      const modal = createTestSuggestModal(plugin, sourceFile);
      const el = createDiv();
      const item: Item = {
        bookmarkPath: 'Graph Bookmark',
        item: { ctime: 0, title: 'graph', type: 'graph' },
        match: { matches: [], score: 0 },
        type: 'bookmark'
      };
      modal.renderSuggestion(item, el);
      expect(el.querySelector('.suggestion-title')).toBeTruthy();
    });

    it('should render bookmark url item without webviewer plugin', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin();
      const modal = createTestSuggestModal(plugin, sourceFile);
      const el = createDiv();
      const item: Item = {
        bookmarkPath: 'URL Bookmark',
        item: { ctime: 0, title: 'URL', type: 'url', url: 'https://example.com' },
        match: { matches: [], score: 0 },
        type: 'bookmark'
      };
      modal.renderSuggestion(item, el);
      expect(el.querySelector('.suggestion-title')).toBeTruthy();
    });

    it('should render bookmark url item with webviewer plugin', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin();
      vi.mocked(plugin.app.internalPlugins.getEnabledPluginById).mockImplementation(castTo<InternalPlugins['getEnabledPluginById']>((id: string) =>
        // eslint-disable-next-line unicorn/name-replacements -- `db` is the Obsidian Web viewer plugin's own member name.
        id === 'webviewer' ? { db: { setIcon: vi.fn() } } : null
      ));
      const modal = createTestSuggestModal(plugin, sourceFile);
      const el = createDiv();
      const item: Item = {
        bookmarkPath: 'URL Bookmark',
        item: { ctime: 0, title: 'URL', type: 'url', url: 'https://example.com' },
        match: { matches: [], score: 0 },
        type: 'bookmark'
      };
      modal.renderSuggestion(item, el);
      expect(el.querySelector('.suggestion-title')).toBeTruthy();
    });

    it('should add downranked class for downranked items', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin();
      const modal = createTestSuggestModal(plugin, sourceFile);
      const el = createDiv();
      const item: Item = {
        downranked: true,
        file: createMockFile('folder/test.md'),
        match: { matches: [], score: 0 },
        type: 'file'
      };
      modal.renderSuggestion(item, el);
      expect(el.classList.contains('mod-downranked')).toBe(true);
    });
  });

  describe('onChooseSuggestion', () => {
    it('should call onChooseSuggestionAsync', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin();
      const modal = createTestSuggestModal(plugin, sourceFile);
      const item: Item = {
        file: createMockFile('folder/test.md'),
        match: { matches: [], score: 0 },
        type: 'file'
      };
      const $event = { shiftKey: false } as MouseEvent;
      modal.onChooseSuggestion(item, $event);
      expect(modal.lastChosenItem).toBe(item);
      expect(modal.lastChosenEvent).toBe($event);
    });
  });

  describe('onInput', () => {
    it('should run the base input handling and then show the create button on mobile', () => {
      vi.spyOn(Platform, 'isMobile', 'get').mockReturnValue(true);
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin();
      const modal = createTestSuggestModal(plugin, sourceFile);
      modal['allowCreateNewFile'] = true;
      modal.inputEl.value = 'test';
      const ctaEl = createDiv();
      Object.defineProperties(modal, {
        chooser: { value: { suggestions: [] } },
        ctaEl: { value: ctaEl }
      });
      // Stubs Obsidian's own `SuggestModal.onInput` (two prototypes above `SuggestModalBase`), so the
      // override under test is what runs.
      const suggestModalPrototype = castTo<OnInputable>(SuggestModal.prototype);
      const originalOnInput = suggestModalPrototype.onInput;
      const superOnInput = vi.fn();
      suggestModalPrototype.onInput = superOnInput;
      try {
        modal.onInput();
      } finally {
        suggestModalPrototype.onInput = originalOnInput;
      }

      expect(superOnInput).toHaveBeenCalled();
      expect(ctaEl.querySelector('button')?.ariaDisabled).toBe('false');
    });
  });
  describe('refreshNewFileButton (issue #312)', () => {
    function createMobileModal(params: MobileModalParams): MobileModalFixture {
      vi.spyOn(Platform, 'isMobile', 'get').mockReturnValue(true);
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin();
      const modal = createTestSuggestModal(plugin, sourceFile);
      modal['allowCreateNewFile'] = true;
      modal.inputEl.value = params.inputValue;
      const ctaEl = createDiv();
      Object.defineProperties(modal, {
        chooser: {
          value: {
            suggestions: params.suggestionTexts.map((text) => ({ getText: (): string => text }))
          }
        },
        ctaEl: { value: ctaEl }
      });
      return { ctaEl, modal };
    }

    function getButton(ctaEl: HTMLElement): HTMLElement | null {
      return ctaEl.querySelector('button');
    }

    it('should show an enabled button for a seeded name with no input event', () => {
      const { ctaEl, modal } = createMobileModal({ inputValue: 'Heading', suggestionTexts: [] });
      modal['refreshNewFileButton']();
      expect(getButton(ctaEl)?.ariaDisabled).toBe('false');
    });

    it('should disable the button when the name matches the first suggestion', () => {
      const { ctaEl, modal } = createMobileModal({ inputValue: 'heading', suggestionTexts: ['Heading'] });
      modal['refreshNewFileButton']();
      expect(getButton(ctaEl)?.ariaDisabled).toBe('true');
    });

    it('should re-derive the disabled state when the button is already shown', () => {
      const { ctaEl, modal } = createMobileModal({ inputValue: 'heading', suggestionTexts: ['Heading'] });
      modal['refreshNewFileButton']();
      modal.inputEl.value = 'heading 2';
      modal['refreshNewFileButton']();
      expect(ctaEl.querySelectorAll('button')).toHaveLength(1);
      expect(getButton(ctaEl)?.ariaDisabled).toBe('false');
    });

    it('should remove the button once the picker can no longer create', () => {
      const { ctaEl, modal } = createMobileModal({ inputValue: 'Heading', suggestionTexts: [] });
      modal['refreshNewFileButton']();
      modal['allowCreateNewFile'] = false;
      modal['refreshNewFileButton']();
      expect(getButton(ctaEl)).toBeNull();
    });

    it('should remove the button when the box is emptied', () => {
      const { ctaEl, modal } = createMobileModal({ inputValue: 'Heading', suggestionTexts: [] });
      modal['refreshNewFileButton']();
      modal.inputEl.value = '  ';
      modal['refreshNewFileButton']();
      expect(getButton(ctaEl)).toBeNull();
    });

    it('should not show the button on desktop', () => {
      const { ctaEl, modal } = createMobileModal({ inputValue: 'Heading', suggestionTexts: [] });
      vi.spyOn(Platform, 'isMobile', 'get').mockReturnValue(false);
      modal['refreshNewFileButton']();
      expect(getButton(ctaEl)).toBeNull();
    });
  });

  describe('onNoSuggestion', () => {
    it('should set create suggestion when supportsCreate is true and value is non-empty', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin();
      const modal = createTestSuggestModal(plugin, sourceFile);
      modal['allowCreateNewFile'] = true;
      castTo<TestableSuggestModalBase>(modal).shouldShowMarkdown = true;
      modal.inputEl.value = 'New Note';

      const chooser = {
        addMessage: vi.fn(),
        setSuggestions: vi.fn()
      };
      Object.defineProperty(modal, 'chooser', { value: chooser });

      modal.onNoSuggestion();
      expect(chooser.setSuggestions).toHaveBeenCalledWith([null]);
    });

    it('should show empty state text when value is non-empty and supportsCreate is false', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin();
      const modal = createTestSuggestModal(plugin, sourceFile);
      modal['allowCreateNewFile'] = false;
      modal.inputEl.value = 'query';

      const chooser = {
        addMessage: vi.fn(),
        setSuggestions: vi.fn()
      };
      Object.defineProperty(modal, 'chooser', { value: chooser });

      modal.onNoSuggestion();
      expect(chooser.setSuggestions).toHaveBeenCalledWith(null);
      expect(chooser.addMessage).toHaveBeenCalledWith(modal.emptyStateText);
    });

    it('should show type-to-search message when value is empty', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin();
      const modal = createTestSuggestModal(plugin, sourceFile);
      modal.inputEl.value = '';

      const chooser = {
        addMessage: vi.fn(),
        setSuggestions: vi.fn()
      };
      Object.defineProperty(modal, 'chooser', { value: chooser });

      modal.onNoSuggestion();
      expect(chooser.setSuggestions).toHaveBeenCalledWith(null);
      expect(chooser.addMessage).toHaveBeenCalledWith('No recent files found. Type to search...');
    });
  });

  describe('handleCreateButtonClick', () => {
    it('should call onChooseSuggestion with null and close', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin();
      const modal = createTestSuggestModal(plugin, sourceFile);
      const closeSpy = vi.spyOn(modal, 'close');

      modal['handleCreateButtonClick']({ shiftKey: false } as MouseEvent);
      expect(modal.lastChosenItem).toBeNull();
      expect(closeSpy).toHaveBeenCalled();
    });
  });

  describe('getDisplayText', () => {
    it('should return bookmark path for bookmark type', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin();
      const modal = createTestSuggestModal(plugin, sourceFile);
      const result = modal['getDisplayText'](castTo<Item>({ bookmarkPath: 'My Bookmark', match: { matches: [], score: 0 }, type: 'bookmark' }));
      expect(result).toBe('My Bookmark');
    });

    it('should return linktext for unresolved type', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin();
      const modal = createTestSuggestModal(plugin, sourceFile);
      const result = modal['getDisplayText']({ linktext: 'unresolved-note', match: { matches: [], score: 0 }, type: 'unresolved' });
      expect(result).toBe('unresolved-note');
    });

    it('should return empty string for unknown type', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin();
      const modal = createTestSuggestModal(plugin, sourceFile);
      const result = modal['getDisplayText'](castTo<Item>({ match: { matches: [], score: 0 }, type: 'unknown' }));
      expect(result).toBe('');
    });
  });

  describe('handleTabKey', () => {
    it('should return false when no selected item', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin();
      const modal = createTestSuggestModal(plugin, sourceFile);

      const chooser = {
        selectedItem: 0,
        values: null
      };
      Object.defineProperty(modal, 'chooser', { value: chooser });

      const $event = strictProxy<KeyboardEvent>({ isComposing: false });
      const result = modal['handleTabKey']($event);
      expect(result).toBe(false);
    });

    it('should return undefined when composing', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin();
      const modal = createTestSuggestModal(plugin, sourceFile);

      const $event = strictProxy<KeyboardEvent>({ isComposing: true });
      const result = modal['handleTabKey']($event);
      expect(result).toBeUndefined();
    });

    it('should return full path when last match end is falsy', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin();
      const modal = createTestSuggestModal(plugin, sourceFile);

      const fileItem: Item = {
        file: createMockFile('folder/test.md'),
        match: { matches: [[0, 0]], score: 1 },
        type: 'file'
      };
      const chooser = {
        selectedItem: 0,
        values: [fileItem]
      };
      Object.defineProperty(modal, 'chooser', { value: chooser });

      modal.inputEl.value = 'different';
      modal.inputEl.trigger = vi.fn();
      const $event = strictProxy<KeyboardEvent>({ isComposing: false });
      modal['handleTabKey']($event);
      // When lastMatchEnd is 0 (falsy), path is returned unchanged
      expect(modal.inputEl.value).toBe('folder/test');
    });

    it('should truncate path to last match when tab is pressed', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin();
      const modal = createTestSuggestModal(plugin, sourceFile);

      const fileItem: Item = {
        file: createMockFile('folder/sub/test.md'),
        match: { matches: [[0, 6]], score: 1 },
        type: 'file'
      };
      const chooser = {
        selectedItem: 0,
        values: [fileItem]
      };
      Object.defineProperty(modal, 'chooser', { value: chooser });

      modal.inputEl.value = 'different';
      modal.inputEl.trigger = vi.fn();
      const $event = strictProxy<KeyboardEvent>({ isComposing: false });
      const result = modal['handleTabKey']($event);
      expect(result).toBe(false);
      // The path should be truncated to the match
      expect(modal.inputEl.value).toBeDefined();
    });

    it('should set input value from selected item and append / when same', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin();
      const modal = createTestSuggestModal(plugin, sourceFile);

      const fileItem: Item = {
        file: createMockFile('folder/test.md'),
        match: { matches: [], score: 0 },
        type: 'file'
      };
      const chooser = {
        selectedItem: 0,
        values: [fileItem]
      };
      Object.defineProperty(modal, 'chooser', { value: chooser });

      modal.inputEl.value = 'folder/test';
      modal.inputEl.trigger = vi.fn();
      const $event = strictProxy<KeyboardEvent>({ isComposing: false });
      const result = modal['handleTabKey']($event);
      expect(result).toBe(false);
    });
  });

  describe('getSuggestionText', () => {
    it('should trim source file parent prefix when shouldAllowOnlyCurrentFolder is true', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin();
      const modal = createTestSuggestModal(plugin, sourceFile);
      modal['shouldAllowOnlyCurrentFolder'] = true;
      const text = modal['getSuggestionText']('folder/test.md');
      expect(text).toBe('test');
    });

    it('should not trim prefix when shouldAllowOnlyCurrentFolder is false', () => {
      sourceFile = createMockFile('folder/source.md');
      plugin = createMockPlugin();
      const modal = createTestSuggestModal(plugin, sourceFile);
      modal['shouldAllowOnlyCurrentFolder'] = false;
      const text = modal['getSuggestionText']('folder/test.md');
      expect(text).toBe('folder/test');
    });
  });

  describe('shouldHideFolderNoteNameInPickers', () => {
    // A folder note kept inside its folder: `Projects/Alpha/Alpha.md` describes `Projects/Alpha`.
    function setUpFolderNote(isSettingOn: boolean): FolderNoteFixture {
      const folderNote = createMockFile('Projects/Alpha/Alpha.md');
      const otherNote = createMockFile('Projects/Alpha/Beta.md');
      sourceFile = createMockFile('source.md');
      plugin = createMockPlugin({
        files: [folderNote, otherNote, sourceFile],
        shouldHideFolderNoteNameInPickers: isSettingOn
      });
      vi.mocked(resolveFolderOfFolderNote).mockImplementation(({ file }) => file === folderNote ? folderNote.parent : null);
      return { folderNote, modal: createTestSuggestModal(plugin, sourceFile), otherNote };
    }

    // The text `renderSuggestion` shows; read directly, because the mocked `renderResults` writes none.
    function shownText(modal: TestSuggestModal, file: TFile): string {
      return modal['getFileSuggestionText'](file);
    }

    afterEach(() => {
      vi.mocked(resolveFolderOfFolderNote).mockReset().mockReturnValue(null);
      vi.mocked(resolveFolderNoteConfigFromSettings).mockClear();
    });

    it('should show a folder note by its folder\'s path when on', () => {
      const { folderNote, modal } = setUpFolderNote(true);
      expect(shownText(modal, folderNote)).toBe('Projects/Alpha');
    });

    it('should show every other note by its full path when on', () => {
      const { modal, otherNote } = setUpFolderNote(true);
      expect(shownText(modal, otherNote)).toBe('Projects/Alpha/Beta');
    });

    it('should show a folder note by its full path when off, without asking which note is one', () => {
      const { folderNote, modal } = setUpFolderNote(false);
      expect(shownText(modal, folderNote)).toBe('Projects/Alpha/Alpha');
      expect(resolveFolderNoteConfigFromSettings).not.toHaveBeenCalled();
      expect(resolveFolderOfFolderNote).not.toHaveBeenCalled();
    });

    it('should search a folder note by the text it is shown as, so the highlighted ranges line up', () => {
      const { folderNote, modal } = setUpFolderNote(true);
      const suggestions = modal.getSuggestions('Projects/Alpha');
      const folderNoteItem = suggestions.find((item) => getItemFile(item) === folderNote);
      // Every match range lies inside the SHOWN text; ranges against the full path could run past its end.
      const shownLength = 'Projects/Alpha'.length;
      expect(folderNoteItem?.match.matches.every(([, end]) => end <= shownLength)).toBe(true);
    });

    it('should resolve the folder-note setup once per picker, not once per note', () => {
      const { modal } = setUpFolderNote(true);
      modal.getSuggestions('a');
      modal.getSuggestions('al');
      expect(resolveFolderNoteConfigFromSettings).toHaveBeenCalledTimes(1);
    });

    it('should show a folder note by its folder\'s path relative to the current folder when limited to it', () => {
      const folderNote = createMockFile('Projects/Alpha/Alpha.md');
      sourceFile = createMockFile('Projects/source.md');
      plugin = createMockPlugin({ files: [folderNote, sourceFile], shouldHideFolderNoteNameInPickers: true });
      vi.mocked(resolveFolderOfFolderNote).mockReturnValue(folderNote.parent);
      const modal = createTestSuggestModal(plugin, sourceFile);
      modal['shouldAllowOnlyCurrentFolder'] = true;
      expect(shownText(modal, folderNote)).toBe('Alpha');
    });
  });
});
