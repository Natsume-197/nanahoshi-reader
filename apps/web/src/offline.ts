/** Leaves the web on this device, to open it without a connection. */
export async function keepForOffline() {
	// Browsers only offer it over https or on this same computer.
	if (!("serviceWorker" in navigator)) return;
	try {
		await navigator.serviceWorker.register("/service-worker.js");
		const { active } = await navigator.serviceWorker.ready;
		// What the first visit downloaded before there was anybody to keep it.
		active?.postMessage(
			performance.getEntriesByType("resource").map(({ name }) => name),
		);
	} catch (error) {
		console.error(error);
	}
}
