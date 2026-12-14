/**
 * @file
 *
 * Hides the menu items the built-in `Note composer` core plugin adds, while `Replace the built-in Note composer` is on.
 *
 * Read from Obsidian `1.16.0`: the core plugin's `onEnable` registers `workspace.on('file-menu', this.onFileMenu, this)`,
 * and the same for `files-menu` and `editor-menu`, so each of its menu listeners is an `EventsEntry` whose `ctx` is the
 * core plugin instance. That `ctx` is what tells them apart from every other plugin's listener on the same event.
 *
 * Two halves, because the function is captured when the listener is registered: the entries already registered get a
 * no-op `fn`, and the instance's own methods are shadowed by a no-op, so a core plugin re-enabled while the replacement
 * is active registers the no-op too. Restoring removes the shadow and points every entry back at the real method.
 */

import type {
  App,
  Events
} from 'obsidian';

import { noop } from '@mnaoumov/typescript-lib/function';
import { InternalPluginName } from '@obsidian-typings/obsidian-public-latest/implementations';

/**
 * The workspace menu events the core plugin listens to, each with the instance method it registers.
 */
export const CORE_NOTE_COMPOSER_MENU_LISTENERS = [
  { eventName: 'editor-menu', methodName: 'onEditorMenu' },
  { eventName: 'file-menu', methodName: 'onFileMenu' },
  { eventName: 'files-menu', methodName: 'onFilesMenu' }
] as const;

/**
 * Hides the core `Note composer` menu items until the returned function runs.
 *
 * @param app - The Obsidian app instance.
 * @returns A function that brings the menu items back.
 */
export function hideCoreNoteComposerMenus(app: App): () => void {
  const instance: unknown = app.internalPlugins.getPluginById(InternalPluginName.NoteComposer)?.instance;
  if (typeof instance !== 'object' || instance === null) {
    return noop;
  }

  const restorers: (() => void)[] = [];
  for (const { eventName, methodName } of CORE_NOTE_COMPOSER_MENU_LISTENERS) {
    const original: unknown = Reflect.get(instance, methodName);
    if (typeof original !== 'function') {
      // A version without this listener has nothing to hide.
      continue;
    }

    const hasOwnMethod = Object.hasOwn(instance, methodName);
    // An own property shadows the prototype method, so a later `onEnable` registers the no-op.
    Reflect.set(instance, methodName, noop);
    setListenerFunctions(app.workspace, eventName, instance, noop);
    restorers.push(() => {
      if (hasOwnMethod) {
        Reflect.set(instance, methodName, original);
      } else {
        Reflect.deleteProperty(instance, methodName);
      }
      // Also covers a listener the core plugin registered while hidden.
      setListenerFunctions(app.workspace, eventName, instance, original as (...data: unknown[]) => unknown);
    });
  }

  return (): void => {
    for (const restore of restorers) {
      restore();
    }
  };
}

function setListenerFunctions(events: Events, eventName: string, context: object, listener: (...data: unknown[]) => unknown): void {
  for (const entry of events._[eventName] ?? []) {
    if (entry.ctx === context) {
      // eslint-disable-next-line unicorn/name-replacements -- `fn` is the name Obsidian's `EventsEntry` gives it.
      entry.fn = listener;
    }
  }
}
