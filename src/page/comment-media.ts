/**
 * Copies each comment GIF's URL and size from YouTube's component data onto
 * the attachment element as an attribute the content script can read. MAIN
 * world only — see src/shared/comment-media.ts for why.
 */
import type { CommentMedia } from '../core';
import {
	ATTACHMENT_SELECTOR,
	MEDIA_ATTRIBUTE,
	encodeMedia,
	isTrustedMediaUrl,
} from '../shared/comment-media';

interface ImageSource {
	readonly url?: unknown;
	readonly width?: unknown;
	readonly height?: unknown;
}

/** The parts of `rawProps.data` we read; everything is checked before use. */
interface AttachmentData {
	readonly width?: unknown;
	readonly height?: unknown;
	readonly image?: { readonly sources?: readonly ImageSource[] };
}

interface AttachmentElement extends Element {
	readonly rawProps?: { readonly data?: AttachmentData | (() => AttachmentData) };
}

const COMMENTS_SELECTOR = 'ytd-comments#comments';

/**
 * (Re-)tags every attachment in the comments section. Always rewrites: YouTube
 * recycles comment elements when the section re-sorts, so an old tag may
 * describe another comment's GIF by now.
 */
export function tagCommentMedia(root: ParentNode = document): void {
	const section = root.querySelector(COMMENTS_SELECTOR) ?? root;
	for (const element of section.querySelectorAll<AttachmentElement>(ATTACHMENT_SELECTOR)) {
		const media = readAttachment(element);
		if (media) element.setAttribute(MEDIA_ATTRIBUTE, encodeMedia(media));
		else element.removeAttribute(MEDIA_ATTRIBUTE);
	}
}

export function readAttachment(element: AttachmentElement): CommentMedia | null {
	return fromComponentData(element) ?? fromRenderedImage(element);
}

function fromComponentData(element: AttachmentElement): CommentMedia | null {
	let data: AttachmentData | undefined;
	try {
		const raw = element.rawProps?.data;
		data = typeof raw === 'function' ? raw() : raw;
	} catch {
		return null;
	}
	const source = data?.image?.sources?.find((candidate) => typeof candidate.url === 'string');
	const url = source?.url;
	if (typeof url !== 'string' || !isTrustedMediaUrl(url)) return null;
	return {
		url,
		width: dimension(data?.width) || dimension(source?.width),
		height: dimension(data?.height) || dimension(source?.height),
	};
}

/** Fallback if YouTube moves its component data: the `<img>`, once it has loaded. */
function fromRenderedImage(element: Element): CommentMedia | null {
	const img = element.querySelector('img');
	const url = img?.getAttribute('src');
	if (!img || !url || !isTrustedMediaUrl(url)) return null;
	return { url, width: img.naturalWidth || 0, height: img.naturalHeight || 0 };
}

const dimension = (value: unknown): number =>
	typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
