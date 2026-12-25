import {
	QueryClient,
	QueryClientContext,
	QueryClientProvider,
} from "@tanstack/react-query";
import { type ReactNode, useContext, useState } from "react";

/** The host's query client, or one of our own when it does not use any. */
export function SharedQueryClient({ children }: { children: ReactNode }) {
	const shared = useContext(QueryClientContext);
	const [own] = useState(() => (shared ? undefined : new QueryClient()));
	return own ? (
		<QueryClientProvider client={own}>{children}</QueryClientProvider>
	) : (
		children
	);
}
