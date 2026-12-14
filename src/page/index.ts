/**
 * Page bridge — MAIN world, injected at `document_start`.
 *
 * The only code that touches YouTube's internals. Answers `query-player`,
 * performs `seek`, tags comment GIFs with their URLs, and pushes a fresh {@link PlayerState} whenever the SPA swaps
 * videos, the page DOM catches up, or the media element reports new metadata. Never touches the
 * extension's own UI — that is the content script's job.
 */
import { onContentMessage, sendToContent } from '../shared/protocol';
import { tagCommentMedia } from './comment-media';
import { readPlayerState, seek } from './player';

function pushPlayerState(): void {
	const state = readPlayerState();
	sendToContent(state ? { kind: 'player-state', state } : { kind: 'player-gone' });
}

onContentMessage((message) => {
	switch (message.kind) {
		case 'query-player':
			pushPlayerState();
			break;
		case 'seek':
			seek(message.seconds);
			break;
		case 'tag-comment-media':
			tagCommentMedia();
			break;
	}
});

// YouTube is a SPA: the player data and the <video> element change with no reload.
// `loadedmetadata` / `durationchange` don't bubble, so listen in the capture phase.
// `yt-page-data-updated` marks the watch-page DOM catching up (`pageReady`).
document.addEventListener('yt-navigate-finish', pushPlayerState);
document.addEventListener('yt-page-data-updated', pushPlayerState);
document.addEventListener('loadedmetadata', pushPlayerState, true);
document.addEventListener('durationchange', pushPlayerState, true);

console.debug('[ytph] page bridge ready');
