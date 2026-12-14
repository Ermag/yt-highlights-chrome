/**
 * The settings page (options.html): builds one switch per setting from
 * {@link SECTIONS}, then keeps them in step with the store. Changes save as
 * they're made, and reach open YouTube tabs through `chrome.storage.onChanged`.
 * The page follows the store too, so it stays right when the player's own
 * toggle flips a setting meanwhile.
 */
import { extensionName, t, type MessageKey } from '../content/i18n';
import { getSettings, onSettingsChanged, updateSettings, type Settings } from '../content/store';

type SettingKey = keyof Settings;

interface SwitchSpec {
	readonly key: SettingKey;
	readonly title: MessageKey;
	readonly hint?: MessageKey;
	/** Only meaningful while this other setting is on; shown unavailable otherwise. */
	readonly requires?: SettingKey;
}

interface Section {
	readonly heading?: MessageKey;
	readonly switches: readonly SwitchSpec[];
}

export const SECTIONS: readonly Section[] = [
	{
		switches: [{ key: 'enabled', title: 'settingHighlights', hint: 'settingHighlightsHint' }],
	},
	{
		heading: 'settingsPlayerControls',
		switches: [
			{ key: 'showNav', title: 'settingNav' },
			{ key: 'showLabel', title: 'settingLabel' },
			{ key: 'showCount', title: 'settingCount' },
			{ key: 'showMenuItem', title: 'settingMenuItem' },
		],
	},
	{
		heading: 'settingsSources',
		switches: [
			{ key: 'useDescription', title: 'settingDescription', hint: 'settingDescriptionHint' },
			{ key: 'useComments', title: 'settingComments' },
			{
				key: 'showGifs',
				title: 'settingGifs',
				hint: 'settingGifsHint',
				requires: 'useComments',
			},
		],
	},
];

interface Bound {
	readonly spec: SwitchSpec;
	readonly row: HTMLElement;
	readonly input: HTMLInputElement;
}

/** Resolves to a function that stops following the store (used by tests). */
export async function mountOptions(root: Document = document): Promise<() => void> {
	localize(root);

	const container = root.querySelector('[data-settings]');
	const bound = container ? SECTIONS.flatMap((section) => buildSection(container, section)) : [];

	const render = (settings: Settings): void => {
		for (const { spec, row, input } of bound) {
			input.checked = settings[spec.key];
			const unavailable = spec.requires !== undefined && !settings[spec.requires];
			input.disabled = unavailable;
			row.classList.toggle('unavailable', unavailable);
		}
	};

	for (const { spec, input } of bound) {
		input.addEventListener('change', () => {
			const patch: Partial<Settings> = { [spec.key]: input.checked };
			void updateSettings(patch);
		});
	}

	// Subscribe first: a change landing while the initial read is in flight
	// would otherwise be lost.
	const off = onSettingsChanged(render);
	render(await getSettings());
	return off;
}

function buildSection(container: Element, section: Section): readonly Bound[] {
	const element = document.createElement('section');
	element.className = 'section';
	if (section.heading) {
		const heading = document.createElement('h2');
		heading.className = 'heading';
		heading.textContent = t(section.heading);
		element.appendChild(heading);
	}
	const bound = section.switches.map((spec) => buildSwitch(element, spec));
	container.appendChild(element);
	return bound;
}

function buildSwitch(parent: Element, spec: SwitchSpec): Bound {
	const row = document.createElement('div');
	row.className = 'row';

	const text = document.createElement('div');
	text.className = 'text';
	const label = document.createElement('label');
	label.className = 'title';
	label.htmlFor = spec.key;
	label.textContent = t(spec.title);
	text.appendChild(label);

	const input = document.createElement('input');
	input.className = 'switch';
	input.type = 'checkbox';
	input.id = spec.key;
	input.name = spec.key;
	input.setAttribute('role', 'switch');
	// Until the stored settings have loaded.
	input.disabled = true;

	if (spec.hint) {
		const hint = document.createElement('p');
		hint.className = 'hint';
		hint.id = `${spec.key}-hint`;
		hint.textContent = t(spec.hint);
		text.appendChild(hint);
		input.setAttribute('aria-describedby', hint.id);
	}

	row.append(text, input);
	parent.appendChild(row);
	return { spec, row, input };
}

function localize(root: Document): void {
	const name = extensionName();
	root.title = name;
	for (const el of root.querySelectorAll('[data-extension-name]')) el.textContent = name;

	const version = globalThis.chrome?.runtime?.getManifest?.().version;
	const footer = root.querySelector('[data-version]');
	if (footer && version) footer.textContent = `v${version}`;
}
