/**
 * Lifecycle orchestration for the ISOLATED world.
 *
 * One {@link Session} per `/watch` video: follow the player state (via the MAIN
 * bridge) and the comments, rebuild highlights whenever either changes, keep the
 * UI in sync with playback, and tear everything down on navigation.
 */
import { buildHighlights, type CommentInput, type Highlight } from '../core';
import { noop, throttle, waitFor } from '../shared/async';
import { onPageMessage, sendToPage, type PlayerState } from '../shared/protocol';
import { scrollToSourceComment } from './comments';
import { createControls, type Controls } from './controls';
import {
	SELECTORS,
	getCurrentTime,
	getVideoElement,
	query,
	queryAll,
	waitForElement,
	watchVideoId,
} from './dom';
import { createMarkers, type Markers } from './markers';
import { mountSettingsMenuItem, type SettingsMenuItem } from './settings-menu';
import { watchComments } from './sources';
import {
	DEFAULT_SETTINGS,
	getSettings,
	onSettingsChanged,
	setEnabled,
	type Settings,
} from './store';
import { createTooltip, type Tooltip } from './tooltip';

interface Session {
	readonly videoId: string;
	/** Kicks off the async work. Separate from construction so that replies the
	 *  bridge sends synchronously already find this session installed. */
	start: () => void;
	onPlayerState: (state: PlayerState) => void;
	onSettingsChange: () => void;
	dispose: () => void;
}

/** Re-reads of the page state after it first reports ready (see `usePageState`). */
const FOLLOW_UP_QUERY_MS = [1000, 3000];

let session: Session | null = null;
let latestState: PlayerState | null = null;
let settings: Settings = DEFAULT_SETTINGS;

/** Starts following the page. Resolves to a stop function (used by tests). */
export async function start(): Promise<() => void> {
	settings = await getSettings();

	const offSettings = onSettingsChanged((next) => {
		settings = next;
		session?.onSettingsChange();
	});

	const sync = (): void => {
		const videoId = watchVideoId();
		if (videoId === session?.videoId) return;
		session?.dispose();
		session = videoId ? createSession(videoId) : null;
		session?.start();
	};

	const offPage = onPageMessage((message) => {
		latestState = message.kind === 'player-state' ? message.state : null;
		// Backstop for a missed navigation event: any bridge push re-checks the URL.
		sync();
		if (message.kind === 'player-state' && session?.videoId === message.state.videoId) {
			session.onPlayerState(message.state);
		}
	});

	// `sync` is idempotent, so listen broadly: navigate-start tears the old video's
	// overlay down as soon as the URL changes (back/forward), the others catch up.
	const navigationEvents = ['yt-navigate-start', 'yt-navigate-finish', 'yt-page-data-updated'];
	for (const type of navigationEvents) document.addEventListener(type, sync);
	sync();

	return () => {
		offSettings();
		offPage();
		for (const type of navigationEvents) document.removeEventListener(type, sync);
		session?.dispose();
		session = null;
		latestState = null;
		settings = DEFAULT_SETTINGS;
	};
}

/**
 * Highlights are a pure function of two inputs — the page state (description,
 * native-chapter flag, duration) and the comments — so the session just keeps
 * the freshest of each and re-renders whenever the result changes.
 * Nothing is decided once and frozen: a late comment batch, a corrected duration
 * (e.g. after an ad) or a chapter panel that rendered late all flow through.
 */
function createSession(videoId: string): Session {
	const abort = new AbortController();
	const { signal } = abort;

	let tooltip: Tooltip | null = null;
	let markers: Markers | null = null;
	let controls: Controls | null = null;
	let menuItem: SettingsMenuItem | null = null;
	let settingsMenu: Element | null = null;

	// Latest page state for this video whose DOM-derived fields can be trusted.
	let page: PlayerState | null = null;
	let comments: readonly CommentInput[] = [];
	let watchingComments = false;
	let followingUp = false;
	// Set when the page never reported ready in time: take what the player has.
	let acceptUnready = false;
	let renderedKey: string | null = null;

	const onSeek = (seconds: number): void => {
		sendToPage({ kind: 'seek', seconds });
	};
	const onToggle = (): void => {
		void setEnabled(!settings.enabled);
	};

	// The settings-menu item can be switched off on the settings page.
	const syncMenuItem = (): void => {
		if (settings.showMenuItem && settingsMenu && !menuItem) {
			menuItem = mountSettingsMenuItem(settingsMenu, { checked: settings.enabled, onToggle });
		} else if (!settings.showMenuItem && menuItem) {
			menuItem.destroy();
			menuItem = null;
		}
	};

	const applySettings = (): void => {
		markers?.setVisible(settings.enabled);
		controls?.setEnabledState(settings.enabled);
		controls?.setParts({
			nav: settings.showNav,
			label: settings.showLabel,
			count: settings.showCount,
		});
		syncMenuItem();
		menuItem?.setChecked(settings.enabled);
	};

	// YouTube can rebuild the player chrome (ads, layout switches); re-attach
	// rather than vanish. Cheap enough to run on every time tick. Never after
	// dispose — that would resurrect this video's overlay on the next one.
	const keepMounted = (): void => {
		if (signal.aborted) return;
		mountIfDetached(SELECTORS.progressBar, markers?.element);
		mountIfDetached(SELECTORS.leftControls, controls?.element);
	};

	const render = (highlights: readonly Highlight[], durationSeconds: number): void => {
		tooltip ??= createTooltip();

		// Markers need highlights and a known duration to plot; the toggle mounts
		// regardless, so the extension still reads as present (see controls.ts).
		markers?.destroy();
		markers =
			highlights.length > 0 && durationSeconds > 0
				? createMarkers({
						highlights,
						durationSeconds,
						onSeek,
						tooltip,
						progressBarWidthPx: query(SELECTORS.progressBar)?.getBoundingClientRect()
							.width,
						showMedia: () => settings.showGifs,
					})
				: null;

		// Swapping the controls out from under the pointer/keyboard: a removed node
		// never gets mouseleave/blur, so hide the tooltip here and carry focus over.
		const previous = controls;
		const focusIndex = previous
			? focusableIn(previous.element).findIndex((el) => el === document.activeElement)
			: -1;
		tooltip.hide();
		controls = createControls({
			highlights,
			onSeek,
			onToggle,
			onLabelActivate: scrollToSourceComment,
			tooltip,
		});
		if (previous?.element.isConnected) previous.element.replaceWith(controls.element);
		previous?.destroy();
		if (focusIndex >= 0) focusableIn(controls.element)[focusIndex]?.focus();

		keepMounted();
		applySettings();
		controls.update(getCurrentTime());
	};

	const refresh = (): void => {
		if (!page || signal.aborted) return;
		const highlights = buildHighlights({
			// YouTube already puts description timestamps on the bar as chapters.
			description: settings.useDescription && !page.hasNativeChapters ? page.description : '',
			comments: settings.useComments ? comments : [],
			durationSeconds: page.durationSeconds,
		});
		const key = `${page.durationSeconds}|${JSON.stringify(highlights)}`;
		if (key === renderedKey) return;
		renderedKey = key;
		render(highlights, page.durationSeconds);
	};

	// Comments are page DOM as well: only read them once it is this video's (a
	// page state has arrived), and not at all while they're switched off. Once
	// started, watching carries on; switching comments off just ignores them.
	const watchCommentsIfWanted = (): void => {
		if (watchingComments || !page || !settings.useComments) return;
		watchingComments = true;
		watchComments(signal, (next) => {
			comments = next;
			// The description / chapter panels may have settled meanwhile; the
			// bridge answers synchronously, so this lands before `refresh`.
			sendToPage({ kind: 'query-player' });
			refresh();
		});
	};

	const usePageState = (state: PlayerState): void => {
		// A later 0 means "unknown right now" (e.g. mid-roll ad), not a new length:
		// keep the last known one rather than tearing the markers down.
		page =
			state.durationSeconds > 0 || !page
				? state
				: { ...state, durationSeconds: page.durationSeconds };
		if (!followingUp) {
			followingUp = true;
			// The chapter panels can render just after the page reports ready, and
			// nothing else may push afterwards (e.g. comments disabled): re-read.
			for (const delayMs of FOLLOW_UP_QUERY_MS) {
				const timer = setTimeout(() => {
					sendToPage({ kind: 'query-player' });
				}, delayMs);
				signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
			}
		}
		watchCommentsIfWanted();
		refresh();
	};

	return {
		videoId,
		start: () => {
			// The settings-menu toggle mirrors the star button, so (unless switched off
			// on the settings page) it mounts on every /watch page — independent of
			// whether this particular video has any highlights.
			void waitForElement(SELECTORS.settingsMenu, { signal, timeoutMs: 20_000 })
				.then((menu) => {
					if (signal.aborted) return;
					settingsMenu = menu;
					syncMenuItem();
				})
				.catch(noop);

			attachTimeUpdates((seconds) => {
				keepMounted();
				controls?.update(seconds);
			}, signal);

			// Ready states usually arrive as bridge pushes (→ onPlayerState); poll as
			// a backstop, and after the timeout settle for whatever the player has.
			void waitFor(
				() => {
					if (latestState?.videoId === videoId && latestState.pageReady)
						return latestState;
					sendToPage({ kind: 'query-player' });
					return null;
				},
				{ signal, intervalMs: 500, timeoutMs: 15_000 },
			)
				.catch(() => {
					if (signal.aborted || latestState?.videoId !== videoId) return null;
					acceptUnready = true;
					return latestState;
				})
				.then((state) => {
					if (state) usePageState(state);
				});
		},
		onPlayerState: (state) => {
			if (state.pageReady || acceptUnready) usePageState(state);
		},
		onSettingsChange: () => {
			applySettings();
			watchCommentsIfWanted();
			refresh();
		},
		dispose: () => {
			abort.abort();
			markers?.destroy();
			controls?.destroy();
			menuItem?.destroy();
			tooltip?.destroy();
			markers = null;
			controls = null;
			menuItem = null;
			tooltip = null;
		},
	};
}

const focusableIn = (root: Element): readonly HTMLElement[] =>
	queryAll<HTMLElement>('button, [tabindex]', root);

function mountIfDetached(selector: string, node: Element | undefined): void {
	if (node && !node.isConnected) query(selector)?.appendChild(node);
}

function attachTimeUpdates(onTick: (seconds: number) => void, signal: AbortSignal): () => void {
	const video = getVideoElement();
	// The throttle's trailing call can land after abort; it must not tick then.
	const handler = throttle(() => {
		if (!signal.aborted) onTick(getCurrentTime());
	}, 500);
	video?.addEventListener('timeupdate', handler);
	// Backstop for scrubbing while paused (no `timeupdate` fires then).
	const interval = setInterval(() => {
		onTick(getCurrentTime());
	}, 1000);

	const cleanup = (): void => {
		video?.removeEventListener('timeupdate', handler);
		clearInterval(interval);
	};
	signal.addEventListener('abort', cleanup, { once: true });
	return cleanup;
}
