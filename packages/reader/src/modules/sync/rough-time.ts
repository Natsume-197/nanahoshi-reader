import { getLocale } from "../../i18n/paraglide/runtime";

const unit = (value: number, unit: "minute" | "hour" | "megabyte") =>
	new Intl.NumberFormat(getLocale(), { style: "unit", unit }).format(value);

/** "12 min", "1 h 20 min": a guess does not deserve any more detail. */
export function roughTime(seconds: number) {
	const minutes = Math.max(1, Math.round(seconds / 60));
	const rounded = minutes < 20 ? minutes : Math.round(minutes / 5) * 5;
	const hours = Math.floor(rounded / 60);
	const rest = rounded % 60;
	return [
		...(hours ? [unit(hours, "hour")] : []),
		...(rest || !hours ? [unit(rest, "minute")] : []),
	].join(" ");
}

export const roughSize = (bytes: number) =>
	unit(Math.max(1, Math.round(bytes / 1e6)), "megabyte");

export const percent = (share: number) =>
	new Intl.NumberFormat(getLocale(), { style: "percent" }).format(
		// It is not done until it is.
		Math.min(0.99, Math.floor(share * 100) / 100),
	);
