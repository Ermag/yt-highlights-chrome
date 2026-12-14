/**
 * Top-level pure builder: raw text in, sorted `Highlight[]` out.
 *
 * Unlike v3 this needs *either* a description *or* comments (not both), drops
 * timestamps past the video's end, and keys on seconds so `5:00` / `05:00` merge.
 */
import { mergeEntries } from './dedupe';
import { extractEntries } from './parse';
import type { CommentInput, Highlight, RawEntry } from './types';

export interface HighlightInput {
	readonly description?: string;
	/** Plain text, or text plus the comment's attached GIF. */
	readonly comments?: readonly (string | CommentInput)[];
	/** Video length in seconds. `<= 0` means unknown — skips the upper-bound filter. */
	readonly durationSeconds?: number;
	/** Safety cap against spam timestamp lists. Earliest are kept. */
	readonly maxHighlights?: number;
}

export function buildHighlights(input: HighlightInput): readonly Highlight[] {
	const { description = '', comments = [], durationSeconds = 0, maxHighlights = 100 } = input;

	const withinVideo = (seconds: number): boolean =>
		seconds >= 0 && (durationSeconds <= 0 || seconds <= durationSeconds);

	const entries = [
		...extractEntries(description, 'description'),
		...comments.flatMap(commentEntries),
	].filter((entry) => withinVideo(entry.seconds));

	const highlights = mergeEntries(entries);
	return highlights.length > maxHighlights ? highlights.slice(0, maxHighlights) : highlights;
}

/**
 * A comment's entries, carrying its GIF only when the comment points at a single
 * moment: with several timestamps there's no telling which one the GIF is about.
 */
function commentEntries(comment: string | CommentInput): readonly RawEntry[] {
	if (typeof comment === 'string') return extractEntries(comment, 'comment');
	const { text, media } = comment;
	const entries = extractEntries(text, 'comment');
	if (!media || new Set(entries.map((entry) => entry.seconds)).size !== 1) return entries;
	return entries.map((entry) => ({ ...entry, media }));
}
