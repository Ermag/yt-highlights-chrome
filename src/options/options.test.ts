// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeChrome } from '../test-support/fake-chrome';
import { DEFAULT_SETTINGS, getSettings } from '../content/store';
import { SECTIONS, mountOptions } from './options';

const HTML = readFileSync(resolve(import.meta.dirname, 'options.html'), 'utf8');
const body = HTML.slice(HTML.indexOf('<body>') + 6, HTML.indexOf('</body>'));

const flush = () => new Promise((r) => setTimeout(r, 0));
const input = (name: string) => document.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
const label = (name: string) => document.querySelector(`label[for="${name}"]`)?.textContent;

let stop: (() => void) | undefined;

beforeEach(() => {
	document.body.innerHTML = body;
});

afterEach(() => {
	stop?.();
	stop = undefined;
	vi.unstubAllGlobals();
	document.body.innerHTML = '';
});

describe('mountOptions', () => {
	it('has exactly one switch per setting', async () => {
		vi.stubGlobal('chrome', fakeChrome());
		stop = await mountOptions();

		const names = [...document.querySelectorAll<HTMLInputElement>('input.switch')].map(
			(el) => el.name,
		);
		expect(names.toSorted()).toEqual(Object.keys(DEFAULT_SETTINGS).toSorted());
		expect(SECTIONS.flatMap((s) => s.switches.map((sw) => sw.key))).toEqual(names);
	});

	it('shows the stored settings once loaded, with defaults for missing ones', async () => {
		const chrome = fakeChrome();
		await chrome.storage.local.set({ settings: { enabled: false, showLabel: false } });
		vi.stubGlobal('chrome', chrome);

		const pending = mountOptions();
		expect(input('enabled').disabled).toBe(true);
		stop = await pending;

		expect(input('enabled').checked).toBe(false);
		expect(input('showLabel').checked).toBe(false);
		expect(input('showNav').checked).toBe(true);
		expect(input('showGifs').checked).toBe(true);
		expect([...document.querySelectorAll('input:disabled')]).toEqual([]);
	});

	it('saves a switch as soon as it changes, leaving the others alone', async () => {
		vi.stubGlobal('chrome', fakeChrome());
		stop = await mountOptions();

		input('showCount').click();
		await flush();
		expect(await getSettings()).toEqual({ ...DEFAULT_SETTINGS, showCount: false });

		input('useDescription').click();
		await flush();
		expect(await getSettings()).toEqual({
			...DEFAULT_SETTINGS,
			showCount: false,
			useDescription: false,
		});
	});

	it('makes Comment GIFs unavailable while comments are off, keeping its value', async () => {
		vi.stubGlobal('chrome', fakeChrome());
		stop = await mountOptions();

		input('useComments').click();
		await flush();
		expect(input('showGifs').disabled).toBe(true);
		expect(input('showGifs').checked).toBe(true);
		expect(input('showGifs').closest('.row')?.classList.contains('unavailable')).toBe(true);

		input('useComments').click();
		await flush();
		expect(input('showGifs').disabled).toBe(false);
	});

	it('follows changes made elsewhere (e.g. the player toggle) while open', async () => {
		const chrome = fakeChrome();
		vi.stubGlobal('chrome', chrome);
		stop = await mountOptions();

		await chrome.storage.local.set({ settings: { ...DEFAULT_SETTINGS, enabled: false } });
		expect(input('enabled').checked).toBe(false);
	});

	it('labels every switch and groups them under headings, localized', async () => {
		const chrome = fakeChrome();
		vi.stubGlobal('chrome', {
			...chrome,
			i18n: {
				getMessage: (key: string) => (key === 'settingGifs' ? 'GIFs de comentarios' : ''),
			},
			runtime: { getManifest: () => ({ name: 'Highlights for YouTube', version: '9.9.9' }) },
		});
		stop = await mountOptions();

		for (const name of Object.keys(DEFAULT_SETTINGS)) {
			expect(label(name)?.trim()).toBeTruthy();
			const hintId = input(name).getAttribute('aria-describedby');
			if (hintId) expect(document.getElementById(hintId)?.textContent).toBeTruthy();
		}
		expect([...document.querySelectorAll('h2')].map((h) => h.textContent)).toEqual([
			'Player controls',
			'Find timestamps in',
		]);
		expect(label('showGifs')).toBe('GIFs de comentarios');
		// Missing translations fall back to English.
		expect(label('enabled')).toBe('Show highlights');
		expect(document.querySelector('[data-version]')?.textContent).toBe('v9.9.9');
		expect(document.title).toBe('Highlights for YouTube');
	});

	it('still renders defaults outside the extension (no chrome API)', async () => {
		vi.stubGlobal('chrome', undefined);
		stop = await mountOptions();
		expect(input('enabled').checked).toBe(true);
		expect(input('useComments').checked).toBe(true);
	});
});
