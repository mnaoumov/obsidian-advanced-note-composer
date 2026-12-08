/**
 * @file
 *
 * Records the README's hero film: `Split note by headings recursively...` turning a note's heading
 * hierarchy into a folder tree, one note per heading, with the confirmation dialog previewing the tree first.
 *
 * It writes PNG frames and a manifest into `demo-films/split-recursively/` through `startFilm()`.
 * `npm run capture:films` then encodes them into `images/films/` with `encode-demo-films`. The frames are
 * ignored by git; the GIF, the MP4 and the poster are committed.
 *
 * **The film ends on the frame it began with**, so the GIF does not jump when it repeats: the last step
 * deletes the folders the split created, writes the note back, and opens it again in a fresh tab with every
 * other tab closed, since a tab that has shown another note keeps a lit back arrow. `encode-demo-films
 * --loop=fail` refuses the film otherwise.
 *
 * Excluded from `npm run test:integration` by its file name, and routed by file to the `capture-films:desktop`
 * project in `scripts/vitest-config.ts`.
 */

import { startFilm } from '@mnaoumov/obsidian-dev-toolkit/demo-films/film-recorder';
import { join } from 'node:path';
import process from 'node:process';
import {
  applyObsidianTheme,
  captureObsidianScreenshot,
  evalInObsidian,
  pollInObsidian,
  readPngDimensions
} from 'obsidian-integration-testing';
import { getTemporaryVault } from 'obsidian-integration-testing/vitest-global-setup-plugin';
import {
  beforeAll,
  describe,
  expect,
  it
} from 'vitest';

/**
 * The file explorer view, reduced to the call that expands the folders holding a file.
 */
interface FileExplorerView {
  readonly revealInFolder: (this: void, file: unknown) => void;
}

/**
 * The README film shape: 1200x720 CSS pixels, shown at width 600.
 */
const WIDTH_IN_PIXELS = 1200;
const HEIGHT_IN_PIXELS = 720;

const FILMS_DIRECTORY = join(process.cwd(), 'demo-films');
const FILM_NAME = 'split-recursively';

const PLUGIN_ID = 'advanced-note-composer';
const NOTE_PATH = 'Roadmap.md';

/**
 * The notes the split creates, deepest first, so the film can wait for the last one and the reset can delete
 * the folders that hold them.
 */
const CREATED_NOTE_PATHS = [
  'Goals/Release/Release.md',
  'Goals/Adoption/Adoption.md',
  'Goals/Goals.md',
  'Timeline/Timeline.md',
  'Risks/Risks.md'
];

const CREATED_FOLDER_PATHS = ['Goals', 'Timeline', 'Risks'];

const NOTE_CONTENT = '## Goals\n\nShip the first release this quarter.\n\n'
  + '### Release\n\nTag 1.0 and publish the release notes.\n\n'
  + '### Adoption\n\nReach the first thousand users.\n\n'
  + '## Timeline\n\nDesign in June, build in July, review in August.\n\n'
  + '## Risks\n\nThe integration is the long pole, and it is not started.\n';

/**
 * A render settle: a poll can say the state behind a frame has arrived, never that its pixels have.
 */
const SETTLE_DELAY_IN_MILLISECONDS = 1500;

const WAIT_TIMEOUT_IN_MILLISECONDS = 20_000;

const CONFIRM_TITLE = 'Split note recursively';

beforeAll(async () => {
  const vault = getTemporaryVault();
  vault.populate({ [NOTE_PATH]: NOTE_CONTENT });
  await vault.syncToDevice();
  await applyObsidianTheme({ theme: 'dark', vaultPath: vaultPath() });
});

describe('desktop demo film', () => {
  it('split-recursively - split a note into a folder tree, one note per heading', async () => {
    await openNote();

    const film = await startFilm({ filmsFolder: FILMS_DIRECTORY, name: FILM_NAME, theme: 'dark' });

    await film.shot(await shoot(), { caption: 'A note with nested headings', hold: 1.5 });

    await openConfirmation();
    await film.shot(await shoot(), { caption: 'Split note by headings recursively: the tree, previewed', hold: 2.5 });

    await confirmSplit();
    await film.shot(await shoot(), { caption: 'One folder and one note per heading, linked in place', hold: 2.5 });

    await openNestedNote();
    await film.shot(await shoot(), { caption: 'Each note keeps its own sub-headings, as links', hold: 2 });

    await resetVault();
    await openNote();
    await film.shot(await shoot(), { caption: 'A note with nested headings', hold: 0.5 });

    const manifest = await film.finish();
    expect(manifest.frames).toHaveLength(5);
  });
});

/**
 * Clicks the confirmation dialog's `Split` button and waits until every note of the tree exists, then expands
 * the tree in the file explorer and gives the focus back to the note.
 */
async function confirmSplit(): Promise<void> {
  await pollInObsidian({
    input: { confirmTitle: CONFIRM_TITLE, createdNotePaths: CREATED_NOTE_PATHS },
    poll({ app, createdNotePaths }): number {
      return createdNotePaths.filter((path) => app.vault.getFileByPath(path) !== null).length;
    },
    start({ confirmTitle }): void {
      const modalEl = [...document.querySelectorAll('.modal')]
        .find((el) => el.querySelector('.modal-title')?.textContent === confirmTitle);
      const buttonEl = [...(modalEl?.querySelectorAll<HTMLButtonElement>(':scope .modal-button-container button') ?? [])]
        .find((el) => el.textContent === 'Split');
      if (!buttonEl) {
        throw new Error('The confirmation dialog has no Split button.');
      }
      buttonEl.click();
    },
    timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
    timeoutMessage: 'the recursive split never created every note of the tree',
    until: (count: number): boolean => count === CREATED_NOTE_PATHS.length,
    vaultPath: vaultPath()
  });

  await evalInObsidian({
    async callback({ app, notePath, obsidianModule, settleDelayInMilliseconds }): Promise<void> {
      // The split is recorded in the background after the last note appears; let it finish writing the source.
      await sleep(settleDelayInMilliseconds);
      const explorerLeaf = app.workspace.getLeavesOfType('file-explorer')[0];
      const explorerView = explorerLeaf?.view as FileExplorerView | undefined;
      for (const path of ['Goals/Release/Release.md', 'Goals/Adoption/Adoption.md', 'Timeline/Timeline.md', 'Risks/Risks.md']) {
        const file = app.vault.getFileByPath(path);
        if (file) {
          explorerView?.revealInFolder(file);
        }
      }

      await sleep(settleDelayInMilliseconds);
      const noteLeaf = app.workspace.getLeavesOfType('markdown')
        .find((leaf) => leaf.view instanceof obsidianModule.MarkdownView && leaf.view.file?.path === notePath);
      if (noteLeaf) {
        app.workspace.setActiveLeaf(noteLeaf, { focus: true });
      }
    },
    input: { notePath: NOTE_PATH, settleDelayInMilliseconds: SETTLE_DELAY_IN_MILLISECONDS },
    vaultPath: vaultPath()
  });
  await settle();
}

/**
 * Runs `Split note by headings recursively...` on the note and waits for its confirmation dialog.
 */
async function openConfirmation(): Promise<void> {
  await pollInObsidian({
    input: { confirmTitle: CONFIRM_TITLE, pluginId: PLUGIN_ID },
    poll({ confirmTitle }): boolean {
      return [...document.querySelectorAll('.modal-title')].some((el) => el.textContent === confirmTitle);
    },
    start({ app, pluginId }): void {
      app.commands.executeCommandById(`${pluginId}:split-note-by-headings-recursively`);
    },
    timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
    timeoutMessage: 'the recursive split never asked for a confirmation',
    until: (isOpen: boolean): boolean => isOpen,
    vaultPath: vaultPath()
  });
  await settle();
}

/**
 * Opens `Goals/Goals.md`, the note the top heading became, in the same tab.
 */
async function openNestedNote(): Promise<void> {
  await pollInObsidian({
    input: { nestedNotePath: 'Goals/Goals.md' },
    poll({ app }): string {
      return app.workspace.getActiveFile()?.path ?? '';
    },
    async start({ app, nestedNotePath }): Promise<void> {
      const file = app.vault.getFileByPath(nestedNotePath);
      if (!file) {
        throw new Error(`Note is missing from the vault: ${nestedNotePath}`);
      }
      await app.workspace.getLeaf(false).openFile(file, { active: true });
    },
    timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
    timeoutMessage: 'the nested note never opened',
    until: (path: string): boolean => path === 'Goals/Goals.md',
    vaultPath: vaultPath()
  });
  await settle();
}

/**
 * Closes every modal and every tab, shows the file explorer, and opens the note in a fresh tab with the cursor
 * at its start, so the first and the last frame are the same picture.
 */
async function openNote(): Promise<void> {
  await pollInObsidian({
    input: { notePath: NOTE_PATH },
    poll({ app }): string {
      return app.workspace.getActiveFile()?.path ?? '';
    },
    async start({ app, lib: { useVaultConfig }, notePath }): Promise<void> {
      for (const noticeEl of document.querySelectorAll('.notice')) {
        noticeEl.detach();
      }

      app.workspace.rightSplit.collapse();
      app.workspace.leftSplit.expand();
      // The inline title would repeat the top heading of every note the split creates.
      // Not restored: the capture vault is thrown away, and the setting has to hold for every frame.
      await useVaultConfig({ values: { showInlineTitle: false } });
      app.updateInlineTitleDisplay();
      const explorerLeaf = app.workspace.getLeavesOfType('file-explorer')[0];
      if (explorerLeaf) {
        await app.workspace.revealLeaf(explorerLeaf);
        // Expanding the tree turns the explorer's Expand all button into Collapse all; put it back.
        const collapseAllEl = explorerLeaf.view.containerEl.querySelector<HTMLElement>('.nav-action-button[aria-label="Collapse all"]');
        collapseAllEl?.click();
      }

      const noteLeaf = app.workspace.getLeaf('tab');
      const staleLeaves: typeof noteLeaf[] = [];
      app.workspace.iterateRootLeaves((leaf) => {
        if (leaf !== noteLeaf) {
          staleLeaves.push(leaf);
        }
      });
      for (const staleLeaf of staleLeaves) {
        staleLeaf.detach();
      }

      const file = app.vault.getFileByPath(notePath);
      if (!file) {
        throw new Error(`Note is missing from the vault: ${notePath}`);
      }
      await noteLeaf.openFile(file, { active: true, state: { mode: 'source', source: false } });
      app.workspace.setActiveLeaf(noteLeaf, { focus: true });
      // On a body line, so no heading shows its Markdown marks.
      const BODY_LINE = 2;
      app.workspace.activeEditor?.editor?.setCursor(BODY_LINE, 0);
    },
    timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
    timeoutMessage: 'the note never opened',
    until: (path: string): boolean => path === NOTE_PATH,
    vaultPath: vaultPath()
  });
  await settle();
}

/**
 * Deletes the folders the split created and writes the note back as it was.
 */
async function resetVault(): Promise<void> {
  await evalInObsidian({
    async callback({ app, createdFolderPaths, lib: { waitUntil }, noteContent, notePath, waitTimeoutInMilliseconds }): Promise<void> {
      for (const folderPath of createdFolderPaths) {
        const folder = app.vault.getFolderByPath(folderPath);
        if (folder) {
          await app.vault.delete(folder, true);
        }
      }

      const file = app.vault.getFileByPath(notePath);
      if (!file) {
        throw new Error(`Note is missing from the vault: ${notePath}`);
      }
      await app.vault.modify(file, noteContent);

      await waitUntil({
        message: 'the split folders to be deleted',
        predicate: () => createdFolderPaths.every((folderPath) => app.vault.getFolderByPath(folderPath) === null),
        timeoutInMilliseconds: waitTimeoutInMilliseconds
      });
    },
    input: {
      createdFolderPaths: CREATED_FOLDER_PATHS,
      noteContent: NOTE_CONTENT,
      notePath: NOTE_PATH,
      waitTimeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS
    },
    vaultPath: vaultPath()
  });
}

async function settle(): Promise<void> {
  await evalInObsidian({
    async callback({ settleDelayInMilliseconds }): Promise<void> {
      await sleep(settleDelayInMilliseconds);
    },
    input: { settleDelayInMilliseconds: SETTLE_DELAY_IN_MILLISECONDS },
    vaultPath: vaultPath()
  });
}

async function shoot(): Promise<Uint8Array> {
  const bytes = await captureObsidianScreenshot({
    heightInPixels: HEIGHT_IN_PIXELS,
    vaultPath: vaultPath(),
    widthInPixels: WIDTH_IN_PIXELS
  });

  expect(readPngDimensions(bytes)).toStrictEqual({
    heightInPixels: HEIGHT_IN_PIXELS,
    widthInPixels: WIDTH_IN_PIXELS
  });

  return bytes;
}

function vaultPath(): string {
  return getTemporaryVault().path;
}
