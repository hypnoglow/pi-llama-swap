/**
 * HTTP client for llama-swap OpenAI-compatible API.
 */

import type { OpenAIModelEntry, OpenAIModelsListResponse } from "./types.js";
import { fetchJson, LlamaSwapHttpError } from "./http.js";

/** Error thrown when llama-swap API request fails. */
export class LlamaSwapClientError extends Error {
	/** HTTP status when the server responded with an error. */
	readonly status?: number;

	/**
	 * @param message - Human-readable error description.
	 * @param status - Optional HTTP status code.
	 */
	constructor(message: string, status?: number) {
		super(message);
		this.name = "LlamaSwapClientError";
		this.status = status;
	}
}

/**
 * Fetches the model list from llama-swap (`GET {baseUrl}/models`).
 * @param baseUrl - OpenAI API base URL ending in `/v1`.
 * @param apiKey - Optional Bearer token.
 * @param signal - Optional abort signal.
 * @returns Array of model entries from the `data` field.
 * @throws {LlamaSwapClientError} On network or non-2xx responses.
 */
export async function fetchModels(
	baseUrl: string,
	apiKey?: string,
	signal?: AbortSignal,
): Promise<OpenAIModelEntry[]> {
	const url = `${baseUrl.replace(/\/$/, "")}/models`;

	try {
		const payload = await fetchJson<OpenAIModelsListResponse>(url, { apiKey, signal });

		if (!payload || !Array.isArray(payload.data)) {
			throw new LlamaSwapClientError("Unexpected /v1/models response: missing data array");
		}

		return payload.data;
	} catch (err) {
		if (err instanceof LlamaSwapClientError) throw err;
		if (err instanceof LlamaSwapHttpError) {
			if (err.kind === "response") {
				const hint =
					err.status === 401
						? " Set apiKey in ~/.pi/agent/pi-llama-swap.json or LLAMA_SWAP_API_KEY."
						: "";
				throw new LlamaSwapClientError(
					`llama-swap returned ${err.status} ${err.statusText}${err.body ? `: ${err.body.slice(0, 200)}` : ""}${hint}`,
					err.status,
				);
			}
			if (err.kind === "json") {
				throw new LlamaSwapClientError("Invalid JSON from llama-swap /v1/models");
			}
			throw new LlamaSwapClientError(`Cannot reach llama-swap at ${url}: ${err.message}`);
		}
		const msg = err instanceof Error ? err.message : String(err);
		throw new LlamaSwapClientError(`Cannot reach llama-swap at ${url}: ${msg}`);
	}
}
