import { evalInObsidian } from 'obsidian-integration-testing';
import { getTemporaryVault } from 'obsidian-integration-testing/vitest-global-setup-plugin';
import {
  describe,
  expect,
  it
} from 'vitest';

interface ReleaseNotesPluginView {
  readonly pluginSettingsComponent?: ReleaseNotesSettingsCarrier;
}

interface ReleaseNotesSettings {
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Test setup and callbacks reassign this shared fixture state.
  releaseNotesShown: readonly string[];
}

interface ReleaseNotesSettingsCarrier {
  readonly editAndSave: (editor: (settings: ReleaseNotesSettings) => void) => Promise<void>;
  readonly settings: ReleaseNotesSettings;
}

const PLUGIN_ID = 'advanced-note-composer';
const PLUGIN_NAME = 'Advanced Note Composer';

// Issue #293: with the plugin enabled by on-demand-plugins, the release notes came back on every restart.
// That loader enables the plugin AFTER the workspace layout is ready, so `ReleaseNotesComponent`'s
// layout-ready handler fires one tick after load -- while the settings are still being read from `data.json`.
// It then saw the DEFAULT, empty `releaseNotesShown` and announced every note again. Re-enabling the plugin from
// here is the same shape: the layout is long ready by then.
describe('release notes on a late enable (issue #293)', () => {
  it('announces the notes once and not again on the next late enable', async () => {
    const result = await evalInObsidian({
      async callback({ app, lib: { waitUntil }, pluginId, pluginName }) {
        const SETTLE_DELAY_IN_MILLISECONDS = 2000;
        const WAIT_TIMEOUT_IN_MILLISECONDS = 7000;
        // Longer than the 2 s the update notice waits for other plugins, on top of the load itself.
        const NOTICE_SETTLE_DELAY_IN_MILLISECONDS = 5000;
        const NOTE_COMPOSER_PLUGIN_ID = 'note-composer';

        // The 3.0.0 note exists only while the core plugin is on, so this makes the set of notes the full one.
        const wasNoteComposerEnabled = !!app.internalPlugins.getEnabledPluginById(NOTE_COMPOSER_PLUGIN_ID);
        if (!wasNoteComposerEnabled) {
          await app.internalPlugins.getPluginById(NOTE_COMPOSER_PLUGIN_ID)?.enable(false);
        }

        try {
          await getSettingsComponent().editAndSave((settings) => {
            settings.releaseNotesShown = [];
          });

          // The first late enable is the positive control: nothing was shown yet, so the notes must be announced.
          // Without it, a component that never announced anything would pass the second half.
          await reEnable();
          await waitUntil({
            message: 'the update notice did not announce the release notes',
            predicate: () => findWhatsNewButtons().length > 0,
            timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS
          });
          const firstEntryCount = findWhatsNewButtons().length;
          const modalCountBeforeClick = activeDocument.querySelectorAll('.modal-container').length;
          // Only the release notes open a modal; a plain changelog entry would open the browser.
          const title = await openAndCloseReleaseNotes();
          const shownAfterFirst = [...getSettingsComponent().settings.releaseNotesShown];

          await reEnable();
          await sleep(NOTICE_SETTLE_DELAY_IN_MILLISECONDS);
          const secondEntryCount = findWhatsNewButtons().length;
          const shownAfterSecond = [...getSettingsComponent().settings.releaseNotesShown];

          return {
            firstEntryCount,
            modalCountBeforeClick,
            secondEntryCount,
            shownAfterFirst,
            shownAfterSecond,
            title
          };
        } finally {
          if (!wasNoteComposerEnabled) {
            app.internalPlugins.getPluginById(NOTE_COMPOSER_PLUGIN_ID)?.disable(false);
          }
        }

        // `pluginSettingsComponent` is protected on `PluginBase`, so it is reached through a structural view
        // rather than the plugin's own type.
        function getSettingsComponent(): ReleaseNotesSettingsCarrier {
          const plugin = app.plugins.getPlugin(pluginId) as null | ReleaseNotesPluginView;
          const pluginSettingsComponent = plugin?.pluginSettingsComponent;
          if (!pluginSettingsComponent) {
            throw new Error('The plugin settings component was not found.');
          }
          return pluginSettingsComponent;
        }

        async function reEnable(): Promise<void> {
          await app.plugins.disablePlugin(pluginId);
          await sleep(SETTLE_DELAY_IN_MILLISECONDS);
          await app.plugins.enablePlugin(pluginId);
        }

        function findWhatsNewButtons(): HTMLButtonElement[] {
          return [...activeDocument.querySelectorAll<HTMLElement>('.notice')]
            .filter((noticeEl) => noticeEl.textContent.includes(`${pluginName} updated to`))
            .flatMap((noticeEl) => [...noticeEl.querySelectorAll('button')])
            .filter((buttonEl) => buttonEl.textContent === 'What\'s new');
        }

        async function openAndCloseReleaseNotes(): Promise<string> {
          findWhatsNewButtons()[0]?.click();
          await waitUntil({
            message: 'What\'s new did not open the release notes',
            predicate: () => activeDocument.querySelector(':scope .modal-container .modal-title') !== null,
            timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS
          });
          const openedTitle = activeDocument.querySelector(':scope .modal-container .modal-title')?.textContent ?? '';
          // Only ever dismissed through its own OK button: detaching the container would leave Obsidian's modal
          // stack believing it is still open.
          activeDocument.querySelector<HTMLElement>(':scope .modal-container .mod-cta')?.click();
          return openedTitle;
        }
      },
      input: { pluginId: PLUGIN_ID, pluginName: PLUGIN_NAME },
      vaultPath: getTemporaryVault().path
    });

    expect({
      firstEntryCount: result.firstEntryCount,
      modalCountBeforeClick: result.modalCountBeforeClick,
      secondEntryCount: result.secondEntryCount,
      shownAfterSecond: result.shownAfterSecond,
      title: result.title
    }).toEqual({
      firstEntryCount: 1,
      modalCountBeforeClick: 0,
      secondEntryCount: 0,
      shownAfterSecond: result.shownAfterFirst,
      title: 'Advanced Note Composer release notes'
    });
    expect(result.shownAfterFirst).not.toEqual([]);
  });
});
