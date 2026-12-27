import {
	SessionsProvider,
	StatsPage,
	type StatsView,
} from "@nanahoshi/reader/modules/statistics";
import { useMountEffect } from "@nanahoshi/ui/hooks/use-mount-effect";
import { useState } from "react";
import { type Go, statisticsAddress } from "./address";
import { InnerPage } from "./inner-page";
import { place } from "./place";
import { sessionOptions } from "./sessions";

export default function Statistics({
	view,
	go,
	replace,
}: {
	/** Nothing while nobody has chosen one. */
	view: StatsView | "";
	go: Go;
	replace: Go;
}) {
	const [options] = useState(() => sessionOptions(go));
	const [hasAudio, setHasAudio] = useState<boolean>();
	useMountEffect(() => {
		void place
			.list()
			.then((books) =>
				setHasAudio(books.some(({ audio, listening }) => audio || listening)),
			);
	});
	if (hasAudio === undefined) return null;
	return (
		<InnerPage go={go}>
			<SessionsProvider {...options}>
				<StatsPage
					// The page around it is already as wide as it may be.
					className="max-w-none!"
					// There is nothing to choose for those who only read.
					view={view || (hasAudio ? "all" : "reading")}
					onViewChange={
						hasAudio || view
							? (view) => replace(statisticsAddress(view))
							: undefined
					}
				/>
			</SessionsProvider>
		</InnerPage>
	);
}
