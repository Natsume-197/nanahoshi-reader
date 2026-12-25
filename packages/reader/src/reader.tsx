import type { ReactNode } from "react";
import { bindReaderHost, type ReaderHost } from "./host/reader-host";
import type { ReaderModule } from "./reader-module";
import { ReaderScreen, type ReaderScreenProps } from "./reader-screen";

export interface ReaderProps extends Omit<ReaderScreenProps, "modules"> {
	host: ReaderHost;
	modules?: ReaderModule[];
}

/** Fills the page with an open book, and with what its modules add to it. */
export function Reader({ host, modules = [], ...screen }: ReaderProps) {
	bindReaderHost(host);
	return modules.reduceRight<ReactNode>(
		(reader, module) => module.wrap?.(reader) ?? reader,
		<ReaderScreen
			key={modules.map((module) => module.id).join()}
			modules={modules}
			{...screen}
		/>,
	);
}
