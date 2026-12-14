/**
 * A comment's attached GIF, handed from the MAIN world to the ISOLATED one.
 *
 * YouTube renders the attachment as `ytw-comment-image-attachment-view-model`
 * next to the comment's `#content-text`. Its `<img>` only gets a `src` once it
 * scrolls into view, but the full URL and size are on the element's
 * `rawProps.data` — a JS property only the MAIN world can read. So the page
 * bridge copies them onto the element as a data attribute (attributes, unlike
 * properties, are visible to both worlds) and the content script reads that.
 *
 * The attribute is page-writable, so decoding validates everything: only an
 * https URL on YouTube's own image hosts gets through.
 */
import type { CommentMedia } from '../core';

export const ATTACHMENT_SELECTOR = 'ytw-comment-image-attachment-view-model';
export const MEDIA_ATTRIBUTE = 'data-ytph-media';

/** YouTube serves comment attachments from `i.ytimg.com`; the rest are its other image CDNs. */
const TRUSTED_HOSTS = ['ytimg.com', 'ggpht.com', 'googleusercontent.com'] as const;

export function isTrustedMediaUrl(url: string): boolean {
	const parsed = attempt(() => new URL(url));
	if (!parsed) return false;
	const host = parsed.hostname;
	return (
		parsed.protocol === 'https:' &&
		TRUSTED_HOSTS.some((trusted) => host === trusted || host.endsWith(`.${trusted}`))
	);
}

export const encodeMedia = (media: CommentMedia): string => JSON.stringify(media);

export function decodeMedia(value: string | null | undefined): CommentMedia | undefined {
	if (!value) return undefined;
	const raw = attempt((): unknown => JSON.parse(value));
	if (typeof raw !== 'object' || raw === null) return undefined;
	const { url, width, height } = raw as Record<string, unknown>;
	if (typeof url !== 'string' || !isTrustedMediaUrl(url)) return undefined;
	return { url, width: positiveOr(width, 0), height: positiveOr(height, 0) };
}

function attempt<T>(fn: () => T): T | undefined {
	try {
		return fn();
	} catch {
		return undefined;
	}
}

const positiveOr = (value: unknown, fallback: number): number =>
	typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
