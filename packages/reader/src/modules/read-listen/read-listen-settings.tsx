import { m } from "../../i18n/paraglide/messages";
import type { OpenBook } from "../../reader-module";
import {
	QuickSettingsRow,
	Segmented,
	Toggle,
} from "../../ui/controls/reader-controls";

/** Its rows in the layout settings, shown while the mode is on. */
export function ReadListenSettings({
	theme,
	renderer,
	settings,
	changeSettings,
}: Pick<OpenBook, "theme" | "renderer" | "settings" | "changeSettings">) {
	return (
		<>
			{renderer === "text-focus" && (
				<QuickSettingsRow label={m["reader_settings.line_by_line_audio"]()}>
					<Toggle
						theme={theme}
						value={settings.focusPauseAudioAfterLine}
						onChange={(focusPauseAudioAfterLine) =>
							changeSettings({ focusPauseAudioAfterLine })
						}
					/>
				</QuickSettingsRow>
			)}
			<QuickSettingsRow
				label={m["reader_settings.read_listen_highlight_mode"]()}
			>
				<div className="w-40">
					<Segmented
						theme={theme}
						ariaLabel={m["reader_settings.read_listen_highlight_mode"]()}
						options={[
							{
								id: "sentence",
								text: m["reader_settings.read_listen_highlight_sentence"](),
							},
							{
								id: "word",
								text: m["reader_settings.read_listen_highlight_word"](),
							},
						]}
						selected={settings.readListenHighlightMode}
						onSelect={(readListenHighlightMode) =>
							changeSettings({ readListenHighlightMode })
						}
					/>
				</div>
			</QuickSettingsRow>
		</>
	);
}
