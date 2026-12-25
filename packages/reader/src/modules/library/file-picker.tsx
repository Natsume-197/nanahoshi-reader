import type { ReactNode } from "react";

/** A label around it opens the device's own file picker. */
export function FilePicker({
	label,
	className,
	onFiles,
	children,
}: {
	label: string;
	className: string;
	onFiles: (files: File[]) => void;
	children: ReactNode;
}) {
	return (
		<label className={className}>
			{children}
			{/* No `accept`: phones grey out the comics, which they do not know. */}
			<input
				type="file"
				multiple
				className="sr-only"
				aria-label={label}
				onChange={(event) => {
					const files = [...(event.currentTarget.files ?? [])];
					// So choosing the same file again counts as a choice.
					event.currentTarget.value = "";
					if (files.length) onFiles(files);
				}}
			/>
		</label>
	);
}
