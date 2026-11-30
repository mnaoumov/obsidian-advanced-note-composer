import type {
  HeadingCache,
  Plugin,
  TFile
} from 'obsidian';

import { publishPluginApi } from '@mnaoumov/obsidian-lib/plugin/plugin-api';
import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import { ensureNonNullable } from '@mnaoumov/typescript-lib/type-guards';
import { strictProxy } from '@mnaoumov/typescript-test-toolkit/strict-proxy';
import { Component } from 'obsidian';
import { App } from 'obsidian-test-mocks/obsidian';
import {
  afterEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import type {
  AdvancedMetadataCacheApi,
  HeadingTimes
} from './advanced-metadata-cache.ts';

import {
  ADVANCED_METADATA_CACHE_PLUGIN_ID,
  checkIsBlockMetadataAvailable,
  readHeadingTimes
} from './advanced-metadata-cache.ts';

/**
 * The registry is looked up by plugin id alone, so an empty strict proxy is the whole app these calls need.
 */
const app = strictProxy<ReturnType<App['asOriginalType__']>>({});

/**
 * A real file, because the provider's own contract validates the argument with `instanceof`.
 */
const NOTE_FILE = castTo<TFile>(App.createConfigured__().vault.createSync__('note.md', ''));

const HEADINGS = [heading('A', 0), heading('B', 3)];

const TIMES: HeadingTimes[] = [
  { created: 1, heading: 'A', level: 1, line: 0, modified: 2, seen: 3 },
  { created: null, heading: 'B', level: 1, line: 3, modified: null, seen: null }
];

const providerComponents: Component[] = [];

afterEach(() => {
  // The registry lives on the realm global, so a record left published would answer the next test.
  for (const component of providerComponents.splice(0)) {
    component.unload();
  }
});

function heading(text: string, line: number): HeadingCache {
  return castTo<HeadingCache>({ heading: text, level: 1, position: { start: { line } } });
}

/**
 * Publishes a stand-in `Advanced Metadata Cache` API, exactly as that plugin does.
 *
 * @param apiVersion - The contract version to publish under.
 * @param times - What `getHeadingTimes` answers.
 * @returns The `getHeadingTimes` spy.
 */
function publish(apiVersion: string, times: HeadingTimes[]): ReturnType<typeof vi.fn<AdvancedMetadataCacheApi['getHeadingTimes']>> {
  const getHeadingTimes = vi.fn<AdvancedMetadataCacheApi['getHeadingTimes']>().mockReturnValue(times);
  const component = new Component();
  component.load();
  providerComponents.push(component);
  publishPluginApi({
    api: { getHeadingTimes },
    apiVersion,
    component,
    plugin: castTo<Plugin>({ manifest: { id: ADVANCED_METADATA_CACHE_PLUGIN_ID } })
  });
  return getHeadingTimes;
}

describe('checkIsBlockMetadataAvailable', () => {
  function publishBlockMetadata(apiVersion: string, answer: [] | null): void {
    const component = new Component();
    component.load();
    providerComponents.push(component);
    publishPluginApi({
      api: { getBlockMetadata: vi.fn().mockReturnValue(answer) },
      apiVersion,
      component,
      plugin: castTo<Plugin>({ manifest: { id: ADVANCED_METADATA_CACHE_PLUGIN_ID } })
    });
  }

  it('should be available while the Block metadata module is on', () => {
    publishBlockMetadata('1.16.0', []);
    expect(checkIsBlockMetadataAvailable(app)).toBe(true);
  });

  it('should not be available while the Block metadata module is off', () => {
    publishBlockMetadata('1.16.0', null);
    expect(checkIsBlockMetadataAvailable(app)).toBe(false);
  });

  it('should not be available when the contract predates getBlockMetadata', () => {
    publishBlockMetadata('1.15.0', []);
    expect(checkIsBlockMetadataAvailable(app)).toBe(false);
  });

  it('should not be available when nothing is published', () => {
    expect(checkIsBlockMetadataAvailable(app)).toBe(false);
  });
});

describe('readHeadingTimes', () => {
  it('should return the published times when they describe the same headings', () => {
    const getHeadingTimes = publish('1.2.0', TIMES);

    expect(readHeadingTimes({ app, file: NOTE_FILE, headings: HEADINGS })).toEqual(TIMES);
    expect(getHeadingTimes).toHaveBeenCalledWith(NOTE_FILE);
  });

  it('should return null when nothing is published', () => {
    expect(readHeadingTimes({ app, file: NOTE_FILE, headings: HEADINGS })).toBeNull();
  });

  it('should return null when the published contract predates getHeadingTimes', () => {
    publish('1.1.0', TIMES);

    expect(readHeadingTimes({ app, file: NOTE_FILE, headings: HEADINGS })).toBeNull();
  });

  it('should return null for a note with no headings, without asking', () => {
    const getHeadingTimes = publish('1.2.0', []);

    expect(readHeadingTimes({ app, file: NOTE_FILE, headings: [] })).toBeNull();
    expect(getHeadingTimes).not.toHaveBeenCalled();
  });

  it('should return null when the Headings module is off', () => {
    // The module answers an empty list while it is off.
    publish('1.2.0', []);

    expect(readHeadingTimes({ app, file: NOTE_FILE, headings: HEADINGS })).toBeNull();
  });

  it('should return null when the times came from another parse of the note', () => {
    publish('1.2.0', [ensureNonNullable(TIMES[0]), { ...ensureNonNullable(TIMES[1]), line: 4 }]);
    expect(readHeadingTimes({ app, file: NOTE_FILE, headings: HEADINGS })).toBeNull();
  });

  it('should return null when a heading text differs', () => {
    publish('1.2.0', [ensureNonNullable(TIMES[0]), { ...ensureNonNullable(TIMES[1]), heading: 'C' }]);
    expect(readHeadingTimes({ app, file: NOTE_FILE, headings: HEADINGS })).toBeNull();
  });
});
