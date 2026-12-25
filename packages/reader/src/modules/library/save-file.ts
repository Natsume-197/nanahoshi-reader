/** Leaves a file among the downloads. */
export function saveFile(blob: Blob, filename: string) {
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = filename;
	link.click();
	// The download reads it after this returns, and there is no telling when.
	setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
