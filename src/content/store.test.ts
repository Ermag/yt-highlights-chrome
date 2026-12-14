import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeChrome } from '../test-support/fake-chrome';
import {
	DEFAULT_SETTINGS,
	getSettings,
	onSettingsChanged,
	setEnabled,
	updateSettings,
} from './store';

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('store', () => {
	it('returns defaults when chrome.storage is missing', async () => {
		vi.stubGlobal('chrome', undefined);
		expect(await getSettings()).toEqual(DEFAULT_SETTINGS);
	});

	it('round-trips the enabled flag', async () => {
		vi.stubGlobal('chrome', fakeChrome());
		expect(await getSettings()).toEqual(DEFAULT_SETTINGS);
		await setEnabled(false);
		expect(await getSettings()).toEqual({ ...DEFAULT_SETTINGS, enabled: false });
	});

	it('keeps the other settings when one changes', async () => {
		vi.stubGlobal('chrome', fakeChrome());
		await updateSettings({ showGifs: false });
		await setEnabled(false);
		expect(await getSettings()).toEqual({
			...DEFAULT_SETTINGS,
			enabled: false,
			showGifs: false,
		});
	});

	it('fills in defaults for settings saved before they existed', async () => {
		const chrome = fakeChrome();
		await chrome.storage.local.set({ settings: { enabled: false } });
		vi.stubGlobal('chrome', chrome);
		expect(await getSettings()).toEqual({ ...DEFAULT_SETTINGS, enabled: false });
	});

	it('ignores stored values of the wrong type and unknown keys', async () => {
		const chrome = fakeChrome();
		await chrome.storage.local.set({
			settings: { showNav: 'no', bogus: true, showLabel: false },
		});
		vi.stubGlobal('chrome', chrome);
		expect(await getSettings()).toEqual({ ...DEFAULT_SETTINGS, showLabel: false });
	});

	it('defaults to everything on', () => {
		expect(Object.values(DEFAULT_SETTINGS).every((value) => value)).toBe(true);
	});

	it('notifies listeners on change and stops after unsubscribe', async () => {
		vi.stubGlobal('chrome', fakeChrome());
		const seen: boolean[] = [];
		const off = onSettingsChanged((s) => seen.push(s.enabled));

		await setEnabled(false);
		await setEnabled(true);
		off();
		await setEnabled(false);

		expect(seen).toEqual([false, true]);
	});
});
