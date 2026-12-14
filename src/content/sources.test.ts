// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CommentInput } from '../core';
import { ATTACHMENT_SELECTOR, MEDIA_ATTRIBUTE } from '../shared/comment-media';
import { onContentMessage } from '../shared/protocol';
import { watchComments } from './sources';

beforeEach(() => {
	vi.useFakeTimers();
});
afterEach(() => {
	vi.useRealTimers();
	document.body.innerHTML = '';
});

function mountSection(): HTMLElement {
	const comments = document.createElement('ytd-comments');
	comments.id = 'comments';
	const contents = document.createElement('div');
	contents.id = 'contents';
	comments.appendChild(contents);
	document.body.appendChild(comments);
	return contents;
}

function addThread(contents: HTMLElement, ...nodes: (Node | string)[]): void {
	const thread = document.createElement('ytd-comment-thread-renderer');
	const content = document.createElement('div');
	content.id = 'content-text';
	content.append(...nodes);
	thread.appendChild(content);
	contents.appendChild(thread);
}

/** Reports comment texts only; see `watchRaw` for the GIFs. */
const watch = (signal = new AbortController().signal) => {
	const onChange = vi.fn<(texts: readonly string[]) => void>();
	watchComments(signal, (comments) => {
		onChange(comments.map((comment) => comment.text));
	});
	return onChange;
};

const watchRaw = () => {
	const onChange = vi.fn<(comments: readonly CommentInput[]) => void>();
	watchComments(new AbortController().signal, onChange);
	return onChange;
};

const GIF_URL = 'https://i.ytimg.com/c_exp/Ugw/IMx_webp_animated_original_aspect_ratio.webp?rs=x';

/** A thread in YouTube's current layout: comment (text + attachment), then replies. */
function addGifThread(
	contents: HTMLElement,
	text: string,
	gifOn: 'comment' | 'reply' | 'none' = 'comment',
): HTMLElement {
	const thread = document.createElement('ytd-comment-thread-renderer');
	const comment = (body: string, withGif: boolean): HTMLElement => {
		const vm = document.createElement('ytd-comment-view-model');
		const content = document.createElement('div');
		content.id = 'content';
		const textEl = document.createElement('div');
		textEl.id = 'content-text';
		textEl.textContent = body;
		content.appendChild(textEl);
		if (withGif) content.appendChild(document.createElement(ATTACHMENT_SELECTOR));
		vm.appendChild(content);
		return vm;
	};
	const replies = document.createElement('div');
	replies.id = 'replies';
	replies.appendChild(comment('a reply', gifOn === 'reply'));
	thread.append(comment(text, gifOn === 'comment'), replies);
	contents.appendChild(thread);
	return thread;
}

/** Stands in for the MAIN-world bridge: tags attachments when asked. */
function fakeBridge(value: string): () => void {
	return onContentMessage((message) => {
		if (message.kind !== 'tag-comment-media') return;
		for (const el of document.querySelectorAll(ATTACHMENT_SELECTOR)) {
			el.setAttribute(MEDIA_ATTRIBUTE, value);
		}
	});
}

describe('watchComments', () => {
	it('reports the stabilised, non-empty comment texts', async () => {
		const contents = mountSection();
		for (const text of ['great video 10:00 the best part', '  ', 'nice 12:30 chapter']) {
			addThread(contents, text);
		}

		const onChange = watch();
		await vi.advanceTimersByTimeAsync(3000);

		expect(onChange.mock.calls).toEqual([
			[['great video 10:00 the best part', 'nice 12:30 chapter']],
		]);
	});

	it('stays silent when comments never load', async () => {
		mountSection();
		const onChange = watch();
		await vi.advanceTimersByTimeAsync(30_000);
		expect(onChange).not.toHaveBeenCalled();
	});

	it('picks up comments that load after the first batch settled', async () => {
		const contents = mountSection();
		addThread(contents, 'first');
		const onChange = watch();
		await vi.advanceTimersByTimeAsync(3000);

		// e.g. the user scrolls down and YouTube loads the next page.
		addThread(contents, '4:20 late but important');
		await vi.advanceTimersByTimeAsync(1000);

		expect(onChange).toHaveBeenLastCalledWith(['first', '4:20 late but important']);
	});

	it('picks up comments that only load after the nudge gave up', async () => {
		const contents = mountSection();
		const onChange = watch();
		await vi.advanceTimersByTimeAsync(30_000);

		addThread(contents, '1:00 finally');
		await vi.advanceTimersByTimeAsync(1000);

		expect(onChange.mock.calls).toEqual([[['1:00 finally']]]);
	});

	it('ignores mutations that leave the text unchanged', async () => {
		const contents = mountSection();
		addThread(contents, 'only one');
		const onChange = watch();
		await vi.advanceTimersByTimeAsync(3000);

		contents.appendChild(document.createElement('span'));
		await vi.advanceTimersByTimeAsync(1000);

		expect(onChange).toHaveBeenCalledOnce();
	});

	it('stops once aborted', async () => {
		const contents = mountSection();
		addThread(contents, 'first');
		const abort = new AbortController();
		const onChange = watch(abort.signal);
		await vi.advanceTimersByTimeAsync(3000);

		abort.abort();
		addThread(contents, 'after navigation');
		await vi.advanceTimersByTimeAsync(1000);

		expect(onChange).toHaveBeenCalledOnce();
	});

	it('reads emoji rendered as <img alt> (YouTube drops them from textContent)', async () => {
		addThread(mountSection(), '3:30 ', Object.assign(new Image(), { alt: '😂' }));
		const onChange = watch();
		await vi.advanceTimersByTimeAsync(3000);
		expect(onChange).toHaveBeenCalledWith(['3:30 😂']);
	});

	it('keeps the comments it has seen when the section is re-sorted', async () => {
		const contents = mountSection();
		addThread(contents, '0:00 pinned chapter list');
		addThread(contents, 'nice');
		const onChange = watch();
		await vi.advanceTimersByTimeAsync(3000);

		// "Newest first": YouTube swaps the list out for different threads.
		contents.replaceChildren();
		addThread(contents, 'first!');
		addThread(contents, '2:00 newest');
		addThread(contents, 'spam');
		await vi.advanceTimersByTimeAsync(1000);

		expect(onChange).toHaveBeenLastCalledWith([
			'0:00 pinned chapter list',
			'nice',
			'first!',
			'2:00 newest',
			'spam',
		]);
	});

	it("attaches a comment's GIF, tagged by the page bridge just before reading", async () => {
		const off = fakeBridge(JSON.stringify({ url: GIF_URL, width: 498, height: 280 }));
		const contents = mountSection();
		addGifThread(contents, '3:45 the drop');
		addGifThread(contents, '5:00 no gif here', 'none');
		const onChange = watchRaw();
		await vi.advanceTimersByTimeAsync(3000);
		off();

		expect(onChange).toHaveBeenCalledWith([
			{ text: '3:45 the drop', media: { url: GIF_URL, width: 498, height: 280 } },
			{ text: '5:00 no gif here' },
		]);
	});

	it("doesn't give a comment its reply's GIF", async () => {
		const off = fakeBridge(JSON.stringify({ url: GIF_URL, width: 1, height: 1 }));
		addGifThread(mountSection(), '3:45 the drop', 'reply');
		const onChange = watchRaw();
		await vi.advanceTimersByTimeAsync(3000);
		off();

		expect(onChange).toHaveBeenCalledWith([{ text: '3:45 the drop' }]);
	});

	it('drops a GIF whose URL is not on YouTube’s image hosts', async () => {
		const off = fakeBridge(JSON.stringify({ url: 'https://evil.example/x.gif' }));
		addGifThread(mountSection(), '3:45 the drop');
		const onChange = watchRaw();
		await vi.advanceTimersByTimeAsync(3000);
		off();

		expect(onChange).toHaveBeenCalledWith([{ text: '3:45 the drop' }]);
	});

	it('restores the nudged section style as soon as it is aborted', async () => {
		const contents = mountSection();
		const section = contents.parentElement!;
		section.setAttribute('style', 'margin: 1px;');
		const abort = new AbortController();
		watch(abort.signal);
		await vi.advanceTimersByTimeAsync(100);
		expect(section.getAttribute('style')).toContain('visibility: hidden');

		abort.abort();
		expect(section.getAttribute('style')).toBe('margin: 1px;');

		// The next video's session nudges and restores the real original.
		const next = new AbortController();
		watch(next.signal);
		await vi.advanceTimersByTimeAsync(100);
		next.abort();
		expect(section.getAttribute('style')).toBe('margin: 1px;');
	});
});
