/**
 * A single shared tooltip element. Text goes in via `textContent` only — this is
 * where v3's comment-driven XSS lived, via `innerHTML` into Tippy. The optional
 * comment GIF is an `<img>` whose URL was validated on the way in
 * (shared/comment-media.ts) and is checked again here.
 *
 * `show` waits `showDelayMs` before appearing (matching a native tooltip); `hide`
 * cancels any pending show.
 */
import type { CommentMedia } from '../core';
import { isTrustedMediaUrl } from '../shared/comment-media';

export interface Tooltip {
	show: (anchor: Element, lines: readonly string[], media?: CommentMedia) => void;
	hide: () => void;
	destroy: () => void;
}

const EDGE_GAP = 8;
const VIEWPORT_MARGIN = 4;
const DEFAULT_SHOW_DELAY_MS = 400;
/** A GIF is scaled down to fit this square, keeping its aspect ratio. */
const MEDIA_MAX_PX = 160;

export function createTooltip(
	parent: HTMLElement = document.body,
	showDelayMs: number = DEFAULT_SHOW_DELAY_MS,
): Tooltip {
	const element = document.createElement('div');
	element.className = 'ytph-tooltip';
	element.setAttribute('role', 'tooltip');
	element.hidden = true;
	parent.appendChild(element);

	let pending: ReturnType<typeof setTimeout> | undefined;

	function render(anchor: Element, lines: readonly string[], media?: CommentMedia): void {
		const text = lines.filter((line) => line.length > 0).join('\n');
		if (text === '') return;

		element.textContent = text;
		if (media && isTrustedMediaUrl(media.url)) {
			const img = mediaImage(media);
			// Without a known size the tooltip grows once the GIF arrives: re-place it.
			img.addEventListener('load', () => {
				if (!element.hidden && img.isConnected) place(anchor);
			});
			element.appendChild(img);
		}
		element.hidden = false;
		place(anchor);
	}

	function place(anchor: Element): void {
		const target = anchor.getBoundingClientRect();
		const self = element.getBoundingClientRect();
		const left = clamp(
			target.left + target.width / 2 - self.width / 2,
			VIEWPORT_MARGIN,
			window.innerWidth - self.width - VIEWPORT_MARGIN,
		);
		const above = target.top - self.height - EDGE_GAP;
		element.style.left = `${left}px`;
		element.style.top = `${above < VIEWPORT_MARGIN ? target.bottom + EDGE_GAP : above}px`;
	}

	function show(anchor: Element, lines: readonly string[], media?: CommentMedia): void {
		clearTimeout(pending);
		if (showDelayMs <= 0) {
			render(anchor, lines, media);
			return;
		}
		pending = setTimeout(() => {
			render(anchor, lines, media);
		}, showDelayMs);
	}

	function hide(): void {
		clearTimeout(pending);
		pending = undefined;
		element.hidden = true;
		// Drop the text and any GIF, so a hidden tooltip isn't still animating one.
		element.textContent = '';
	}

	function destroy(): void {
		clearTimeout(pending);
		element.remove();
	}

	return { show, hide, destroy };
}

function mediaImage(media: CommentMedia): HTMLImageElement {
	const img = document.createElement('img');
	img.className = 'ytph-tooltip-media';
	// Decorative: the tooltip's text already says what the moment is.
	img.alt = '';
	img.decoding = 'async';
	img.referrerPolicy = 'no-referrer';
	if (media.width > 0 && media.height > 0) {
		const scale = Math.min(1, MEDIA_MAX_PX / Math.max(media.width, media.height));
		img.width = Math.round(media.width * scale);
		img.height = Math.round(media.height * scale);
	} else {
		img.width = MEDIA_MAX_PX;
	}
	img.src = media.url;
	return img;
}

const clamp = (value: number, min: number, max: number): number =>
	Math.min(Math.max(value, min), Math.max(min, max));
