import { type ReactNode, useId } from "react";
import { m } from "../../i18n/paraglide/messages";
import type { ReaderTheme } from "../../presentation/settings";
import {
	QuickSettingsRow,
	readerMix,
	Segmented,
	ThemedOption,
	ThemedSelect,
	Toggle,
} from "../../ui/controls/reader-controls";
import type { DictionarySetting } from "./messages";
import {
	COLOR_STYLES,
	type ColorStyle,
	lookOf,
	type Meaning,
} from "./word-colors";

const STYLE_NAMES = {
	background: m["words.style_background"],
	underline: m["words.style_underline"],
	text: m["words.style_text"],
};
/** More than these do not fit side by side. */
const MOST_IN_A_ROW = 3;

/** The section of the dictionary in the settings of the reader. */
export function WordsSettings({
	theme,
	on,
	onToggle,
	need,
	colors,
	furigana,
	own,
	onOwn,
}: {
	theme: ReaderTheme;
	/** Whether a tapped word is looked up. */
	on: boolean;
	onToggle(on: boolean): void;
	/** In place of the colours, what is missing for them. */
	need?: ReactNode;
	/** Without it, the dictionary has none. */
	colors?: {
		on: boolean;
		onToggle(on: boolean): void;
		style: ColorStyle;
		onStyle(style: ColorStyle): void;
		meanings: Meaning[];
		hidden: string[];
		onColor(id: string, isShown: boolean): void;
	};
	/** Without it, nobody knows which words need none. */
	furigana?: { on: boolean; onToggle(on: boolean): void };
	/** The ones that only the dictionary understands. */
	own: DictionarySetting[];
	onOwn(id: string, value: string | boolean): void;
}) {
	const toggle = (
		label: string,
		value: boolean,
		onChange: (on: boolean) => void,
	) => (
		<QuickSettingsRow label={label}>
			<Toggle
				theme={theme}
				ariaLabel={label}
				value={value}
				onChange={onChange}
			/>
		</QuickSettingsRow>
	);
	const ownRows = (about: DictionarySetting["about"]) =>
		own
			.filter((setting) => setting.about === about)
			.map((setting) => (
				<OwnSetting
					key={setting.id}
					theme={theme}
					setting={setting}
					onChange={(value) => onOwn(setting.id, value)}
				/>
			));
	const touching = (
		<>
			{toggle(m["words.setting"](), on, onToggle)}
			{on && ownRows("word")}
		</>
	);
	// One group alone needs no heading: the section is called like the dictionary.
	if (!colors && !furigana && !need) return touching;
	return (
		<div className="flex min-w-0 flex-col gap-8">
			<Group title={m["words.touching"]()}>{touching}</Group>
			{need && (
				<Group title={m["words.colors_heading"]()}>
					<div className="flex flex-col items-start gap-1">
						<span className="font-medium text-sm">{m["words.colors"]()}</span>
						{need}
					</div>
				</Group>
			)}
			{colors && (
				<Group title={m["words.colors_heading"]()}>
					{toggle(m["words.colors"](), colors.on, colors.onToggle)}
					{colors.on && (
						<>
							{colors.meanings.length > 0 && (
								<fieldset
									aria-label={m["words.colors_heading"]()}
									className="flex min-w-0 flex-wrap gap-2"
								>
									{colors.meanings.map(({ id, name, color }) => {
										const isShown = !colors.hidden.includes(id);
										return (
											<button
												key={id}
												type="button"
												aria-pressed={isShown}
												className="h-10 cursor-pointer rounded-lg px-3 font-medium text-sm outline-none transition-[background-color,color,scale] duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 active:scale-[0.96] sm:h-8"
												style={{
													boxShadow: `inset 0 0 0 1px ${readerMix(theme, 10)}`,
													...(isShown
														? lookOf(color, colors.style)
														: { color: readerMix(theme, 62) }),
												}}
												onClick={() => colors.onColor(id, !isShown)}
											>
												{name}
											</button>
										);
									})}
								</fieldset>
							)}
							<QuickSettingsRow label={m["words.colors_style"]()}>
								<div className="w-64 max-w-full">
									<Segmented
										theme={theme}
										ariaLabel={m["words.colors_style"]()}
										options={COLOR_STYLES.map((id) => ({
											id,
											text: STYLE_NAMES[id](),
										}))}
										selected={colors.style}
										onSelect={colors.onStyle}
									/>
								</div>
							</QuickSettingsRow>
							{ownRows("colors")}
						</>
					)}
				</Group>
			)}
			{furigana && (
				<Group title={m["words.furigana"]()}>
					{toggle(m["words.furigana_known"](), furigana.on, furigana.onToggle)}
					{!colors?.on && (
						<p className="text-sm opacity-60">{m["words.furigana_note"]()}</p>
					)}
				</Group>
			)}
		</div>
	);
}

function Group({ title, children }: { title: string; children: ReactNode }) {
	const heading = useId();
	return (
		<section aria-labelledby={heading} className="flex min-w-0 flex-col gap-4">
			<h3
				id={heading}
				className="font-semibold text-xs uppercase tracking-wider opacity-60"
			>
				{title}
			</h3>
			{children}
		</section>
	);
}

function OwnSetting({
	theme,
	setting: { name, value, choices },
	onChange,
}: {
	theme: ReaderTheme;
	setting: DictionarySetting;
	onChange(value: string | boolean): void;
}) {
	return (
		<QuickSettingsRow label={name}>
			{!choices ? (
				<Toggle
					theme={theme}
					ariaLabel={name}
					value={value === true}
					onChange={onChange}
				/>
			) : (
				<div className="w-64 max-w-full">
					{choices.length > MOST_IN_A_ROW ? (
						<ThemedSelect
							theme={theme}
							ariaLabel={name}
							value={String(value)}
							onChange={onChange}
						>
							{choices.map((choice) => (
								<ThemedOption
									key={choice.value}
									theme={theme}
									value={choice.value}
								>
									{choice.name}
								</ThemedOption>
							))}
						</ThemedSelect>
					) : (
						<Segmented
							theme={theme}
							ariaLabel={name}
							options={choices.map(({ value, name }) => ({
								id: value,
								text: name,
							}))}
							selected={String(value)}
							onSelect={onChange}
						/>
					)}
				</div>
			)}
		</QuickSettingsRow>
	);
}
