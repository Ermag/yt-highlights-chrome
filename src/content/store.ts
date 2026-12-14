/**
 * Persisted settings, in `chrome.storage.local` (v3 used the youtube.com-origin
 * `localStorage`, which leaked into YouTube's namespace). Degrades to defaults
 * when the storage API is unavailable (tests, non-extension contexts).
 */
import { noop } from '../shared/async';

export interface Settings {
	/** Highlights on or off: the player's star button and the settings page. */
	readonly enabled: boolean;
	/** Previous / next buttons in the player controls. */
	readonly showNav: boolean;
	/** The current highlight's label in the player controls. */
	readonly showLabel: boolean;
	/** The highlight count on the star button. */
	readonly showCount: boolean;
	/** Our item in the player's settings menu. */
	readonly showMenuItem: boolean;
	/** Read timestamps from the video description. */
	readonly useDescription: boolean;
	/** Read timestamps from the comments. */
	readonly useComments: boolean;
	/** Show a comment's GIF in its highlight's tooltip. */
	readonly showGifs: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
	enabled: true,
	showNav: true,
	showLabel: true,
	showCount: true,
	showMenuItem: true,
	useDescription: true,
	useComments: true,
	showGifs: true,
};
const KEY = 'settings';

const local = (): chrome.storage.StorageArea | undefined => globalThis.chrome?.storage?.local;

/** Take each stored setting that is a boolean; default the rest. Unknown keys drop. */
function coerce(value: unknown): Settings {
	if (typeof value !== 'object' || value === null) return DEFAULT_SETTINGS;
	const stored = value as Partial<Record<keyof Settings, unknown>>;
	const pick = (key: keyof Settings): boolean => {
		const saved = stored[key];
		return typeof saved === 'boolean' ? saved : DEFAULT_SETTINGS[key];
	};
	return {
		enabled: pick('enabled'),
		showNav: pick('showNav'),
		showLabel: pick('showLabel'),
		showCount: pick('showCount'),
		showMenuItem: pick('showMenuItem'),
		useDescription: pick('useDescription'),
		useComments: pick('useComments'),
		showGifs: pick('showGifs'),
	};
}

export async function getSettings(): Promise<Settings> {
	const area = local();
	if (!area) return DEFAULT_SETTINGS;
	const record: Record<string, unknown> = await area.get(KEY);
	return coerce(record[KEY]);
}

export async function updateSettings(patch: Partial<Settings>): Promise<void> {
	const area = local();
	if (!area) return;
	const current = await getSettings();
	await area.set({ [KEY]: { ...current, ...patch } });
}

export const setEnabled = (enabled: boolean): Promise<void> => updateSettings({ enabled });

export function onSettingsChanged(handler: (settings: Settings) => void): () => void {
	const storage = globalThis.chrome?.storage;
	if (!storage) return noop;

	const listener = (
		changes: Record<string, chrome.storage.StorageChange>,
		areaName: string,
	): void => {
		const change: { newValue?: unknown } | undefined = changes[KEY];
		if (areaName === 'local' && change) {
			handler(coerce(change.newValue));
		}
	};
	storage.onChanged.addListener(listener);
	return () => {
		storage.onChanged.removeListener(listener);
	};
}
