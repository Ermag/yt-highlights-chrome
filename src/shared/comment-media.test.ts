import { describe, expect, it } from 'vitest';
import { decodeMedia, encodeMedia, isTrustedMediaUrl } from './comment-media';

describe('isTrustedMediaUrl', () => {
	it.each([
		'https://i.ytimg.com/c_exp/Ugw/IMx_webp_animated.webp?sqp=a&rs=b',
		'https://yt3.ggpht.com/x.gif',
		'https://lh3.googleusercontent.com/x',
	])('accepts %s', (url) => {
		expect(isTrustedMediaUrl(url)).toBe(true);
	});

	it.each([
		'http://i.ytimg.com/x.webp',
		'https://ytimg.com.evil.example/x.webp',
		'https://evilytimg.com/x.webp',
		'javascript:alert(1)',
		'data:image/gif;base64,R0lGOD',
		'not a url',
	])('rejects %s', (url) => {
		expect(isTrustedMediaUrl(url)).toBe(false);
	});
});

describe('decodeMedia', () => {
	const media = { url: 'https://i.ytimg.com/a.webp', width: 498, height: 280 };

	it('round-trips', () => {
		expect(decodeMedia(encodeMedia(media))).toEqual(media);
	});

	it('treats a bad size as unknown', () => {
		expect(decodeMedia(JSON.stringify({ url: media.url, width: -1, height: 'x' }))).toEqual({
			url: media.url,
			width: 0,
			height: 0,
		});
	});

	it.each([null, undefined, '', '{', '"str"', 'null', '{"url":"https://evil.example/x"}'])(
		'rejects %s',
		(value) => {
			expect(decodeMedia(value)).toBeUndefined();
		},
	);
});
