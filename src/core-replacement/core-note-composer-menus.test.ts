/* eslint-disable unicorn/name-replacements -- `ctx` and `fn` are the names Obsidian's `EventsEntry` gives them. */
import type { App } from 'obsidian';

import { noop } from '@mnaoumov/typescript-lib/function';
import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import {
  describe,
  expect,
  it
} from 'vitest';

import {
  CORE_NOTE_COMPOSER_MENU_LISTENERS,
  hideCoreNoteComposerMenus
} from './core-note-composer-menus.ts';

interface EntryStub {
  readonly ctx: unknown;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- The code under test swaps Obsidian's `fn`.
  fn: (...data: unknown[]) => unknown;
}

interface Fixture {
  readonly app: App;
  readonly entries: Record<string, EntryStub[]>;
  readonly instance: CoreNoteComposerStub;
  readonly otherListener: EntryStub;
}

class CoreNoteComposerStub {
  public onEditorMenu(): string {
    return 'core editor menu';
  }

  public onFileMenu(): string {
    return 'core file menu';
  }

  public onFilesMenu(): string {
    return 'core files menu';
  }
}

describe('hideCoreNoteComposerMenus', () => {
  it('should silence the core listeners and leave other listeners alone', () => {
    const { app, entries, otherListener } = createFixture();

    hideCoreNoteComposerMenus(app);

    for (const { eventName } of CORE_NOTE_COMPOSER_MENU_LISTENERS) {
      expect(entries[eventName]?.[0]?.fn()).toBeUndefined();
    }
    expect(otherListener.fn()).toBe('other');
  });

  it('should make a core plugin re-enabled while hidden register a silent listener', () => {
    const { app, instance } = createFixture();

    hideCoreNoteComposerMenus(app);

    expect(instance.onFileMenu()).toBeUndefined();
    expect(instance.onFilesMenu()).toBeUndefined();
    expect(instance.onEditorMenu()).toBeUndefined();
  });

  it('should bring the core listeners back, including one registered while hidden', () => {
    const { app, entries, instance } = createFixture();

    const show = hideCoreNoteComposerMenus(app);
    entries['file-menu']?.push({ ctx: instance, fn: instance.onFileMenu.bind(instance) });
    show();

    expect(entries['editor-menu']?.[0]?.fn.call(instance)).toBe('core editor menu');
    expect(entries['files-menu']?.[0]?.fn.call(instance)).toBe('core files menu');
    expect(entries['file-menu']?.filter((entry) => entry.ctx === instance).map((entry) => entry.fn.call(instance))).toEqual(['core file menu', 'core file menu']);
    expect(Object.keys(instance)).toEqual([]);
  });

  it('should put back a menu method the instance holds as its own property', () => {
    const instance = { onFileMenu: (): string => 'own file menu' };
    const entry: EntryStub = { ctx: instance, fn: instance.onFileMenu };
    const app = castTo<App>({
      internalPlugins: { getPluginById: (): unknown => ({ instance }) },
      workspace: { _: { 'file-menu': [entry] } }
    });

    const show = hideCoreNoteComposerMenus(app);
    expect(entry.fn()).toBeUndefined();
    show();

    expect(entry.fn()).toBe('own file menu');
    expect(instance.onFileMenu()).toBe('own file menu');
    expect(Object.keys(instance)).toEqual(['onFileMenu']);
  });

  it('should skip a menu method this Obsidian version does not have', () => {
    const instance = {};
    const app = castTo<App>({
      internalPlugins: { getPluginById: (): unknown => ({ instance }) },
      workspace: { _: {} }
    });

    const show = hideCoreNoteComposerMenus(app);
    expect(Object.keys(instance)).toEqual([]);
    show();
    expect(Object.keys(instance)).toEqual([]);
  });

  it('should do nothing while the core plugin has no instance', () => {
    const app = castTo<App>({
      internalPlugins: { getPluginById: (): null => null },
      workspace: { _: {} }
    });

    expect(hideCoreNoteComposerMenus(app)).toBe(noop);
  });

  it('should cope with a menu event nobody listens to', () => {
    const instance = new CoreNoteComposerStub();
    const app = castTo<App>({
      internalPlugins: { getPluginById: (): unknown => ({ instance }) },
      workspace: { _: {} }
    });

    const show = hideCoreNoteComposerMenus(app);
    show();

    expect(instance.onFileMenu()).toBe('core file menu');
  });
});

function createFixture(): Fixture {
  const instance = new CoreNoteComposerStub();
  const otherListener: EntryStub = { ctx: {}, fn: (): string => 'other' };
  const entries: Record<string, EntryStub[]> = {
    'editor-menu': [{ ctx: instance, fn: instance.onEditorMenu.bind(instance) }],
    'file-menu': [{ ctx: instance, fn: instance.onFileMenu.bind(instance) }, otherListener],
    'files-menu': [{ ctx: instance, fn: instance.onFilesMenu.bind(instance) }]
  };
  const app = castTo<App>({
    internalPlugins: {
      getPluginById: (id: string): unknown => id === 'note-composer' ? { instance } : null
    },
    workspace: { _: entries }
  });
  return { app, entries, instance, otherListener };
}
/* eslint-enable unicorn/name-replacements -- Closes the directive at the top. */
