/**
 * @file
 *
 * Locates a row in this plugin's settings tab from inside an `evalInObsidian` closure.
 *
 * Since issues #220-#226 every section of the tab is a `SettingDefinitionPage`, so most rows are not in
 * the DOM until their page is opened — and while a page IS open, `settingTab.containerEl` is DETACHED and
 * still holds the top-level entries rather than the rows on screen. A test that queries `containerEl` for
 * a row therefore finds nothing, whatever it waits for.
 *
 * {@link findSettingItemInObsidian} hides both facts: it asks the tab's own declarations which page holds
 * the row, opens that one, and leaves it open so the caller can drive the row. Since issue #282 pages nest,
 * so what the declarations answer is a PATH of pages, opened one after another from the top level.
 *
 * It is passed into a closure through `evalInObsidian`'s `input` (functions are serialized with their
 * source, so it runs inside Obsidian) and must stay SELF-CONTAINED — an import or a module-scope constant
 * referenced from its body is not serialized with it, and would throw a `ReferenceError` in the renderer.
 */

import type {
  App,
  SettingDefinitionItem
} from 'obsidian';

/**
 * Params for {@link findSettingItemInObsidian}.
 */
export interface FindSettingItemInObsidianParams {
  /**
   * The Obsidian app.
   */
  readonly app: App;

  /**
   * The `name` of the row to find, exactly as the settings tab declares it.
   */
  readonly name: string;

  /**
   * The already-opened plugin settings tab.
   */
  readonly settingTab: NavigableSettingTab;
}

/**
 * The part of the settings tab {@link findSettingItemInObsidian} reads — narrow enough that a test can
 * pass whatever `app.setting.pluginTabs` gave it.
 */
export interface NavigableSettingTab {
  /**
   * The tab's own container, which holds the page entries even while a page is open.
   */
  readonly containerEl: HTMLElement;

  /**
   * The declared tree, which is what says WHICH page a row lives on.
   *
   * @returns The setting definitions.
   */
  readonly getSettingDefinitions: () => SettingDefinitionItem[];
}

/* v8 ignore start -- Serialized via toString() and executed inside Obsidian, not callable in unit tests. */
/**
 * Finds a settings row by name, opening the page that holds it when it is not already on screen.
 *
 * @param params - The params.
 * @returns The row element, or `null` when no page holds a row with that name.
 */
export async function findSettingItemInObsidian(params: FindSettingItemInObsidianParams): Promise<HTMLElement | null> {
  const { app, name, settingTab } = params;
  const RENDER_DELAY_IN_MILLISECONDS = 150;

  function findRow(rowName: string): HTMLElement | null {
    const modalEl = activeDocument.querySelector('.modal.mod-settings');
    const rows = [...(modalEl?.querySelectorAll<HTMLElement>(':scope .setting-item') ?? [])];
    return rows.find((row) => row.querySelector(':scope .setting-item-name')?.textContent === rowName) ?? null;
  }

  // Ask the declarations which pages lead to the row, rather than opening every page until it turns up: a
  // suite that flips several settings pays that walk on every single lookup, which is what timed out
  // `smart-cut-notice-settings` at 30 s. The answer is the page names from the top level down, empty for a
  // row that is on the top level itself, and `null` when nothing declares it.
  function findPagePath(items: SettingDefinitionItem[]): null | string[] {
    for (const item of items) {
      if (!('items' in item)) {
        if ('name' in item && item.name === name) {
          return [];
        }

        continue;
      }

      const innerPath = findPagePath(item.items ?? []);
      if (innerPath === null) {
        continue;
      }

      // A page carries a `name`; a group carries a `heading` instead, and opens nothing.
      return item.type === 'page' ? [item.name, ...innerPath] : innerPath;
    }

    return null;
  }

  // Start from the top level whatever an earlier lookup left open.
  while (app.setting.pageStack.length > 0) {
    app.setting.closePage();
    await sleep(RENDER_DELAY_IN_MILLISECONDS);
  }

  // The declared page wins over a row of the same name on the top level: `@mnaoumov/obsidian-lib`'s
  // `Commands and menus` section puts a show/hide row named after each context-menu command on the top
  // level, and a command's placement row on its own page carries that very name.
  const pagePath = findPagePath(settingTab.getSettingDefinitions());
  if (pagePath === null || pagePath.length === 0) {
    return findRow(name);
  }

  for (const pageName of pagePath) {
    // Looked up by name rather than kept as an element: navigating re-renders the tab and detaches it.
    const entry = findRow(pageName);
    if (!entry) {
      return null;
    }

    entry.click();
    await sleep(RENDER_DELAY_IN_MILLISECONDS);
  }

  return findRow(name);
}
/* v8 ignore stop */
