import { useRef } from "react";
import { useMountEffect } from "./use-mount-effect";

/**
 * Declaratively subscribe to a window event. The handler ref is kept
 * current so the listener never goes stale. With `capture` it hears before
 * anything on the page.
 */
export function useWindowEvent<K extends keyof WindowEventMap>(
	type: K,
	handler: (event: WindowEventMap[K]) => void,
	{ capture = false } = {},
) {
	const handlerRef = useRef(handler);
	handlerRef.current = handler;

	useMountEffect(() => {
		const listener = (event: WindowEventMap[K]) => handlerRef.current(event);
		window.addEventListener(type, listener, capture);
		return () => window.removeEventListener(type, listener, capture);
	});
}
