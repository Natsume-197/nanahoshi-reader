import type { ReaderPosition } from "../../document/types";

export type DisableReadListenReaderOptions = {
	getCurrentPosition: () => ReaderPosition | undefined;
	rememberPosition: (position: ReaderPosition) => void;
	leaveMode: () => Promise<void>;
};

export type ResolveReadListenReaderPositionOptions = {
	livePosition: ReaderPosition | undefined;
	exploredCharCount: number;
	rememberedPosition: ReaderPosition | undefined;
	rememberedPlayheadSeconds?: number;
	currentPlayheadSeconds?: number;
	bookCharCount: number;
};

export type ReadListenReaderSessionStorage = Pick<
	Storage,
	"getItem" | "setItem"
>;

export type ReadListenReaderSession = {
	version: 1;
	pairUuid: string;
	ebookUuid: string;
	audiobookUuid: string;
	originHref: string;
	originHistoryIndex: number;
	entryPlayheadSeconds: number;
	position?: ReaderPosition;
	positionPlayheadSeconds?: number;
};

const SESSION_VERSION = 1;
const PLAYHEAD_RESUME_TOLERANCE_SECONDS = 1;
const sessionKey = (pairUuid: string) =>
	`nanahoshi-read-listen-reader:${pairUuid}`;

function browserSessionStorage(): ReadListenReaderSessionStorage | undefined {
	if (typeof window === "undefined") return undefined;
	try {
		return window.sessionStorage;
	} catch {
		return undefined;
	}
}

function validNumber(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value);
}

function validPosition(value: unknown): value is ReaderPosition {
	if (!value || typeof value !== "object") return false;
	const position = value as Partial<ReaderPosition>;
	return (
		validNumber(position.exploredCharCount) &&
		validNumber(position.progress) &&
		validNumber(position.modifiedAt)
	);
}

export function loadReadListenReaderSession({
	pairUuid,
	storage = browserSessionStorage(),
}: {
	pairUuid: string;
	storage?: ReadListenReaderSessionStorage;
}): ReadListenReaderSession | undefined {
	if (!storage) return undefined;
	try {
		const raw = storage.getItem(sessionKey(pairUuid));
		if (!raw) return undefined;
		const value = JSON.parse(raw) as Partial<ReadListenReaderSession>;
		if (
			value.version !== SESSION_VERSION ||
			value.pairUuid !== pairUuid ||
			typeof value.ebookUuid !== "string" ||
			typeof value.audiobookUuid !== "string" ||
			typeof value.originHref !== "string" ||
			!validNumber(value.originHistoryIndex) ||
			!validNumber(value.entryPlayheadSeconds) ||
			(value.position !== undefined && !validPosition(value.position)) ||
			(value.positionPlayheadSeconds !== undefined &&
				!validNumber(value.positionPlayheadSeconds))
		) {
			return undefined;
		}
		return value as ReadListenReaderSession;
	} catch {
		return undefined;
	}
}

export function rememberReadListenReaderEntry({
	pairUuid,
	ebookUuid,
	audiobookUuid,
	originHref,
	originHistoryIndex,
	playheadSeconds,
	storage = browserSessionStorage(),
}: {
	pairUuid: string;
	ebookUuid: string;
	audiobookUuid: string;
	originHref: string;
	originHistoryIndex: number;
	playheadSeconds: number;
	storage?: ReadListenReaderSessionStorage;
}) {
	if (!storage) return;
	const previous = loadReadListenReaderSession({ pairUuid, storage });
	const next: ReadListenReaderSession = {
		version: SESSION_VERSION,
		pairUuid,
		ebookUuid,
		audiobookUuid,
		originHref,
		originHistoryIndex,
		entryPlayheadSeconds: playheadSeconds,
		...(previous?.position ? { position: previous.position } : {}),
		...(previous?.positionPlayheadSeconds !== undefined
			? { positionPlayheadSeconds: previous.positionPlayheadSeconds }
			: {}),
	};
	try {
		storage.setItem(sessionKey(pairUuid), JSON.stringify(next));
	} catch {
		// Private browsing or a full quota must not block reader navigation.
	}
}

export function rememberReadListenReaderPosition({
	pairUuid,
	position,
	playheadSeconds,
	storage = browserSessionStorage(),
}: {
	pairUuid: string;
	position: ReaderPosition;
	playheadSeconds: number;
	storage?: ReadListenReaderSessionStorage;
}) {
	if (!storage) return;
	const current = loadReadListenReaderSession({ pairUuid, storage });
	if (!current) return;
	try {
		storage.setItem(
			sessionKey(pairUuid),
			JSON.stringify({
				...current,
				position,
				positionPlayheadSeconds: playheadSeconds,
			} satisfies ReadListenReaderSession),
		);
	} catch {
		// Session continuity is an enhancement; the live reader still works.
	}
}

export function resolveReadListenReaderPosition({
	livePosition,
	exploredCharCount,
	rememberedPosition,
	rememberedPlayheadSeconds,
	currentPlayheadSeconds,
	bookCharCount,
}: ResolveReadListenReaderPositionOptions): ReaderPosition | undefined {
	if (livePosition) return livePosition;
	if (exploredCharCount >= 0) {
		return {
			exploredCharCount,
			progress: bookCharCount ? exploredCharCount / bookCharCount : 0,
			modifiedAt: Date.now(),
		};
	}
	const playheadMoved =
		rememberedPlayheadSeconds !== undefined &&
		currentPlayheadSeconds !== undefined &&
		Math.abs(currentPlayheadSeconds - rememberedPlayheadSeconds) >
			PLAYHEAD_RESUME_TOLERANCE_SECONDS;
	return playheadMoved ? undefined : rememberedPosition;
}

export async function disableReadListenReader({
	getCurrentPosition,
	rememberPosition,
	leaveMode,
}: DisableReadListenReaderOptions): Promise<void> {
	const position = getCurrentPosition();
	if (position) rememberPosition(position);
	await leaveMode();
}
