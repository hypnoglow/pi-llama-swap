/**
 * Central JSON transport for bounded llama-swap discovery requests.
 */

const REQUEST_TIMEOUT_MS = 5_000;

/** Failure category produced by the central JSON transport. */
export type HttpErrorKind = "network" | "response" | "json";

/** Error raised by the central JSON transport. */
export class LlamaSwapHttpError extends Error {
	/** URL that failed. */
	readonly url: string;
	/** Failure category. */
	readonly kind: HttpErrorKind;
	/** HTTP status when the server responded. */
	readonly status?: number;
	/** HTTP status text when the server responded. */
	readonly statusText?: string;
	/** Response body when the server responded with a non-2xx status. */
	readonly body?: string;

	/**
	 * @param message - Failure description.
	 * @param options - Failure details.
	 */
	constructor(
		message: string,
		options: {
			url: string;
			kind: HttpErrorKind;
			status?: number;
			statusText?: string;
			body?: string;
			cause?: unknown;
		},
	) {
		super(message, { cause: options.cause });
		this.name = "LlamaSwapHttpError";
		this.url = options.url;
		this.kind = options.kind;
		this.status = options.status;
		this.statusText = options.statusText;
		this.body = options.body;
	}
}

/**
 * Combines an optional caller signal with the extension request timeout.
 * @param signal - Optional caller-owned cancellation signal.
 * @returns Signal that aborts when either input signal or the timeout fires.
 */
function requestSignal(signal?: AbortSignal): AbortSignal {
	const timeoutSignal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
	return signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
}

/**
 * Builds JSON request headers and optionally adds llama-swap authentication.
 * @param apiKey - Optional Bearer token.
 * @returns Request headers.
 */
function jsonHeaders(apiKey?: string): Record<string, string> {
	return {
		Accept: "application/json",
		...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
	};
}

/** Options for a JSON request to llama-swap. */
export interface FetchJsonOptions {
	/** Optional Bearer token. */
	apiKey?: string;
	/** Optional caller-owned cancellation signal. */
	signal?: AbortSignal;
}

/**
 * Performs a bounded GET request and parses a JSON response.
 * @param url - Absolute URL to request.
 * @param options - Optional authentication and cancellation settings.
 * @returns Parsed JSON payload.
 * @throws {LlamaSwapHttpError} When transport, HTTP, or JSON parsing fails.
 */
export async function fetchJson<T>(url: string, options: FetchJsonOptions = {}): Promise<T> {
	let response: Response;
	try {
		response = await fetch(url, {
			method: "GET",
			headers: jsonHeaders(options.apiKey),
			signal: requestSignal(options.signal),
		});
	} catch (cause) {
		const message = cause instanceof Error ? cause.message : String(cause);
		throw new LlamaSwapHttpError(message, { url, kind: "network", cause });
	}

	if (!response.ok) {
		const body = await response.text().catch(() => "");
		throw new LlamaSwapHttpError("HTTP request failed", {
			url,
			kind: "response",
			status: response.status,
			statusText: response.statusText,
			body,
		});
	}

	try {
		return (await response.json()) as T;
	} catch (cause) {
		throw new LlamaSwapHttpError("Invalid JSON response", { url, kind: "json", cause });
	}
}
