// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { MEDIA_ATTRIBUTE } from '../shared/comment-media';
import { readAttachment, tagCommentMedia } from './comment-media';

afterEach(() => {
	document.body.innerHTML = '';
});

const URL_A = 'https://i.ytimg.com/c_exp/Ugw/IMa_webp_animated_original_aspect_ratio.webp?rs=a';
const URL_B = 'https://i.ytimg.com/c_exp/Ugw/IMb_webp_animated_original_aspect_ratio.webp?rs=b';

/** The shape seen live on YouTube (Dec 2026), trimmed. */
const componentData = (url: string) => ({
	width: 498,
	height: 280,
	aspectRatio: 1.78,
	image: {
		sources: [{ url, width: 498, height: 280 }],
		imageFormatHint: 'IMAGE_FORMAT_ANIMATED_WEBP',
	},
	externalImageId: 'IMa',
});

function attachment(data?: unknown, imgSrc?: string): Element {
	const el = document.createElement('ytw-comment-image-attachment-view-model');
	if (data !== undefined) Object.assign(el, { rawProps: { data } });
	const img = document.createElement('img');
	if (imgSrc) img.setAttribute('src', imgSrc);
	el.appendChild(img);
	return el;
}

function commentsSection(...attachments: Element[]): HTMLElement {
	const section = document.createElement('ytd-comments');
	section.id = 'comments';
	section.append(...attachments);
	document.body.appendChild(section);
	return section;
}

describe('readAttachment', () => {
	it("reads the URL and size from YouTube's component data, before the image loads", () => {
		expect(readAttachment(attachment(componentData(URL_A)))).toEqual({
			url: URL_A,
			width: 498,
			height: 280,
		});
	});

	it('accepts the data as a getter function', () => {
		expect(readAttachment(attachment(() => componentData(URL_A)))?.url).toBe(URL_A);
	});

	it('falls back to the loaded <img> when the component data is missing', () => {
		expect(readAttachment(attachment(undefined, URL_B))?.url).toBe(URL_B);
	});

	it('ignores URLs off YouTube’s image hosts', () => {
		expect(readAttachment(attachment(componentData('https://evil.example/x.gif')))).toBeNull();
		expect(readAttachment(attachment(undefined, 'https://evil.example/x.gif'))).toBeNull();
	});

	it('survives a throwing getter', () => {
		const data = () => {
			throw new Error('boom');
		};
		expect(readAttachment(attachment(data))).toBeNull();
	});
});

describe('tagCommentMedia', () => {
	it('tags each attachment, and re-tags a recycled element', () => {
		const el = attachment(componentData(URL_A));
		commentsSection(el, attachment());
		tagCommentMedia();
		expect(JSON.parse(el.getAttribute(MEDIA_ATTRIBUTE) ?? '{}')).toMatchObject({ url: URL_A });

		// YouTube reuses the element for another comment.
		Object.assign(el, { rawProps: { data: componentData(URL_B) } });
		tagCommentMedia();
		expect(JSON.parse(el.getAttribute(MEDIA_ATTRIBUTE) ?? '{}')).toMatchObject({ url: URL_B });

		Object.assign(el, { rawProps: {} });
		tagCommentMedia();
		expect(el.hasAttribute(MEDIA_ATTRIBUTE)).toBe(false);
	});

	it('leaves attachments outside the comments section alone', () => {
		commentsSection();
		const elsewhere = attachment(componentData(URL_A));
		document.body.appendChild(elsewhere);
		tagCommentMedia();
		expect(elsewhere.hasAttribute(MEDIA_ATTRIBUTE)).toBe(false);
	});
});
