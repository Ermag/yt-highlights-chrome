/**
 * `chrome.i18n` lookups with a built-in English fallback for contexts where the
 * extension i18n API is absent (unit tests, the preview simulation).
 */
const MESSAGES = {
	previousHighlight: 'Previous highlight',
	nextHighlight: 'Next highlight',
	toggleHighlights: 'Toggle highlights',
	showHighlights: 'Show highlights',
	hideHighlights: 'Hide highlights',
	noHighlights: 'No highlights in this video',
	openSourceComment: 'Go to comment',
	settingHighlights: 'Show highlights',
	settingHighlightsHint: 'Markers on the progress bar and highlight controls in the player.',
	settingGifs: 'Comment GIFs',
	settingGifsHint: 'Show the GIF from a timestamped comment when you hover its highlight.',
	settingsPlayerControls: 'Player controls',
	settingNav: 'Previous and next buttons',
	settingLabel: 'Current highlight name',
	settingCount: 'Highlight count on the star button',
	settingMenuItem: "Switch in the player's settings menu",
	settingsSources: 'Find timestamps in',
	settingDescription: 'Video description',
	settingDescriptionHint: 'Skipped when YouTube already shows chapters.',
	settingComments: 'Comments',
} as const;

export type MessageKey = keyof typeof MESSAGES;

export function t(key: MessageKey): string {
	const localized = globalThis.chrome?.i18n?.getMessage(key);
	return localized && localized.length > 0 ? localized : MESSAGES[key];
}

const DEFAULT_NAME = 'Highlights for YouTube';

/** The extension's display name — the manifest's `name`, so it matches the store listing. */
export function extensionName(): string {
	return globalThis.chrome?.runtime?.getManifest?.().name || DEFAULT_NAME;
}
