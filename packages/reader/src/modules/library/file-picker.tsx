import { type ComponentProps, type ReactNode, useId } from "react";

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
	const id = useId();
	return (
		<label htmlFor={id} className={className}>
			{children}
			<FileInput
				id={id}
				className="sr-only"
				aria-label={label}
				onFiles={onFiles}
			/>
		</label>
	);
}

/** No `accept`: phones grey out the comics, which they do not know. */
export function FileInput({
	onFiles,
	...props
}: { onFiles: (files: File[]) => void } & ComponentProps<"input">) {
	return (
		<input
			{...props}
			type="file"
			multiple
			onChange={(event) => {
				const files = [...(event.currentTarget.files ?? [])];
				// So choosing the same file again counts as a choice.
				event.currentTarget.value = "";
				if (files.length) onFiles(files);
			}}
		/>
	);
}
