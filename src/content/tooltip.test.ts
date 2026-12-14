// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTooltip } from './tooltip';

afterEach(() => {
	document.body.innerHTML = '';
	vi.useRealTimers();
});

const anchorEl = (): HTMLElement => {
	const el = document.createElement('div');
	document.body.appendChild(el);
	return el;
};
const tipEl = () => document.querySelector<HTMLElement>('.ytph-tooltip');

describe('createTooltip', () => {
	it('renders lines as text, never as markup', () => {
		const tip = createTooltip(document.body, 0);
		tip.show(anchorEl(), ['0:00  <img src=x onerror=alert(1)>', 'safe line']);

		expect(tipEl()?.querySelector('img')).toBeNull();
		expect(tipEl()?.textContent).toBe('0:00  <img src=x onerror=alert(1)>\nsafe line');
		expect(tipEl()?.hidden).toBe(false);
	});

	it('ignores an all-empty line set', () => {
		const tip = createTooltip(document.body, 0);
		tip.show(anchorEl(), ['', '']);
		expect(tipEl()?.hidden).toBe(true);
	});

	it('hides and destroys', () => {
		const tip = createTooltip(document.body, 0);
		tip.show(anchorEl(), ['x']);
		tip.hide();
		expect(tipEl()?.hidden).toBe(true);
		tip.destroy();
		expect(tipEl()).toBeNull();
	});

	it('waits for the show delay, and hide cancels a pending show', () => {
		vi.useFakeTimers();
		const tip = createTooltip(document.body, 400);
		const anchor = anchorEl();

		tip.show(anchor, ['later']);
		vi.advanceTimersByTime(399);
		expect(tipEl()?.hidden).toBe(true);
		vi.advanceTimersByTime(1);
		expect(tipEl()?.hidden).toBe(false);

		tip.hide();
		tip.show(anchor, ['again']);
		tip.hide();
		vi.advanceTimersByTime(400);
		expect(tipEl()?.hidden).toBe(true);
	});

	describe('with a comment GIF', () => {
		const url = 'https://i.ytimg.com/c_exp/a.webp';

		it('shows the GIF under the text, scaled to fit', () => {
			const tip = createTooltip(document.body, 0);
			tip.show(anchorEl(), ['3:45  the drop'], { url, width: 498, height: 280 });

			const img = tipEl()?.querySelector('img');
			expect(img?.getAttribute('src')).toBe(url);
			expect(img?.alt).toBe('');
			expect([img?.width, img?.height]).toEqual([160, 90]);
			expect(tipEl()?.textContent).toBe('3:45  the drop');
		});

		it('keeps a small GIF at its own size, and sizes an unknown one by width', () => {
			const tip = createTooltip(document.body, 0);
			tip.show(anchorEl(), ['x'], { url, width: 100, height: 50 });
			expect(tipEl()?.querySelector('img')?.width).toBe(100);
			tip.show(anchorEl(), ['x'], { url, width: 0, height: 0 });
			expect(tipEl()?.querySelector('img')?.width).toBe(160);
		});

		it('refuses an untrusted URL', () => {
			const tip = createTooltip(document.body, 0);
			tip.show(anchorEl(), ['x'], { url: 'https://evil.example/x.gif', width: 1, height: 1 });
			expect(tipEl()?.querySelector('img')).toBeNull();
			expect(tipEl()?.hidden).toBe(false);
		});

		it('drops the GIF when hidden, and when the next tooltip has none', () => {
			const tip = createTooltip(document.body, 0);
			tip.show(anchorEl(), ['x'], { url, width: 1, height: 1 });
			tip.hide();
			expect(tipEl()?.querySelector('img')).toBeNull();

			tip.show(anchorEl(), ['x'], { url, width: 1, height: 1 });
			tip.show(anchorEl(), ['y']);
			expect(tipEl()?.querySelector('img')).toBeNull();
		});
	});
});
