/** Leaves the web on this device, to open it without a connection. */
export async function keepForOffline() {
	// Browsers only offer it over https or on this same computer.
	if (!("serviceWorker" in navigator)) return;
	try {
		await navigator.serviceWorker.register("/service-worker.js");
		const { active } = await navigator.serviceWorker.ready;
		// What the first visit downloads while there is nobody to keep it yet,
		// also what is still on its way by now.
		new PerformanceObserver((list) => {
			const missed = (list.getEntries() as PerformanceResourceTiming[])
				.filter(({ workerStart }) => !workerStart)
				.map(({ name }) => name);
			if (missed.length) active?.postMessage(missed);
		}).observe({ type: "resource", buffered: true });
	} catch (error) {
		console.error(error);
	}
}
