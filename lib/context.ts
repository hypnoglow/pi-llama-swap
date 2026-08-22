/**
 * Resolve per-model context windows from llama-swap HTTP APIs only.
 */

import type { LlamaSwapConfig, OpenAIModelEntry } from "./types.js";
import { fetchJson } from "./http.js";
import { buildServerOrigin } from "./url.js";
import { isRecord } from "./value.js";

/** Default context when llama-swap APIs do not report one (256K). */
export const DEFAULT_CONTEXT_WINDOW = 262_144;

const DEFAULT_MAX_TOKENS = 8192;

/** Running process entry from GET /running. */
interface RunningProcess {
	model: string;
	cmd?: string;
	proxy?: string;
	state?: string;
}

/** Response shape from GET /running. */
interface RunningResponse {
	running?: RunningProcess[];
}

/** llama-server /props response (subset). */
interface LlamaServerProps {
	default_generation_settings?: {
		n_ctx?: number;
	};
}

/**
 * Coerces a value to a positive integer context size, or undefined if invalid.
 * @param value - Raw value from JSON.
 * @returns Valid context window or undefined.
 */
function toPositiveInt(value: unknown): number | undefined {
	if (typeof value === "number" && Number.isInteger(value) && value > 0) {
		return value;
	}
	if (typeof value === "string" && /^\d+$/.test(value)) {
		const n = Number(value);
		return n > 0 ? n : undefined;
	}
	return undefined;
}

/**
 * Extracts explicit image-input support from a /v1/models entry.
 * @param entry - Model object from llama-swap.
 * @returns True or false when declared, otherwise undefined.
 */
export function extractImageInputFromModelEntry(entry: OpenAIModelEntry): boolean | undefined {
	const architecture = isRecord(entry.architecture) ? entry.architecture : undefined;
	if (architecture) {
		const inputModalities = architecture.input_modalities;
		if (Array.isArray(inputModalities) && inputModalities.some((item) => typeof item === "string")) {
			return inputModalities.some((item) => typeof item === "string" && item.toLowerCase() === "image");
		}
	}

	const capabilities = isRecord(entry.capabilities) ? entry.capabilities : undefined;
	if (capabilities) {
		const vision = capabilities.vision;
		if (typeof vision === "boolean") {
			return vision;
		}
	}

	return undefined;
}

/**
 * Extracts context length from a /v1/models entry (top-level or nested metadata).
 * @param entry - Model object from llama-swap.
 * @returns Context window in tokens, or undefined.
 */
export function extractContextFromModelEntry(entry: OpenAIModelEntry): number | undefined {
	const topLevel =
		toPositiveInt(entry.context_length) ??
		toPositiveInt(entry.max_context_length) ??
		toPositiveInt(entry.context_window);

	if (topLevel) {
		return topLevel;
	}

	const meta = isRecord(entry.meta) ? entry.meta : undefined;
	if (meta) {
		const llamaswap = isRecord(meta.llamaswap) ? meta.llamaswap : undefined;
		if (llamaswap) {
			const ls = llamaswap;
			const fromLs =
				toPositiveInt(ls.context_length) ??
				toPositiveInt(ls.context) ??
				toPositiveInt(ls.max_context) ??
				toPositiveInt(ls.max_context_length);
			if (fromLs) {
				return fromLs;
			}
		}
		const fromMeta = toPositiveInt(meta.n_ctx);
		if (fromMeta) {
			return fromMeta;
		}
	}

	const metadata = isRecord(entry.metadata) ? entry.metadata : undefined;
	if (metadata) {
		const md = metadata;
		const fromMd = toPositiveInt(md.context_length) ?? toPositiveInt(md.context);
		if (fromMd) {
			return fromMd;
		}
	}

	return undefined;
}

/**
 * Extracts max output tokens from a /v1/models entry when present.
 * @param entry - Model object from llama-swap.
 * @returns Max output tokens or undefined.
 */
export function extractMaxTokensFromModelEntry(entry: OpenAIModelEntry): number | undefined {
	const top = toPositiveInt(entry.output_length) ?? toPositiveInt(entry.max_tokens);
	if (top) {
		return top;
	}

	const meta = isRecord(entry.meta) ? entry.meta : undefined;
	if (meta) {
		const llamaswap = isRecord(meta.llamaswap) ? meta.llamaswap : undefined;
		if (llamaswap) {
			const fromLs =
				toPositiveInt(llamaswap.output_length) ??
				toPositiveInt(llamaswap.max_tokens);
			if (fromLs) {
				return fromLs;
			}
		}
	}

	return undefined;
}

/**
 * Parses `-c` or `--ctx-size` from a llama-server command string.
 * @param cmd - Shell command (may span multiple lines).
 * @returns Context size in tokens, or undefined.
 */
export function parseContextFromCmd(cmd: string): number | undefined {
	const ctxSizeMatch = cmd.match(/(?:^|\s)--ctx-size(?:=|\s+)(\d+)/);
	if (ctxSizeMatch) {
		return Number(ctxSizeMatch[1]);
	}

	const cMatch = cmd.match(/(?:^|\s)-c(?:=|\s+)(\d+)/);
	if (cMatch) {
		return Number(cMatch[1]);
	}

	return undefined;
}

/**
 * Fetches n_ctx from a running llama-server upstream `/props` endpoint.
 * @param proxyUrl - Upstream base URL (e.g. `http://localhost:5802`).
 * @returns Context window or undefined.
 */
async function fetchUpstreamContext(proxyUrl: string): Promise<number | undefined> {
	const url = `${proxyUrl.replace(/\/$/, "")}/props`;
	try {
		const props = await fetchJson<LlamaServerProps>(url);
		return toPositiveInt(props?.default_generation_settings?.n_ctx);
	} catch {
		return undefined;
	}
}

/**
 * Fetches context hints from GET /running (upstream /props, else cmd parse).
 * @param serverOrigin - llama-swap root URL (no `/v1`).
 * @param apiKey - Optional Bearer token.
 * @returns Map of model id → context tokens.
 */
export async function loadContextFromRunning(
	serverOrigin: string,
	apiKey?: string,
): Promise<Map<string, number>> {
	const result = new Map<string, number>();
	const url = `${serverOrigin.replace(/\/$/, "")}/running`;
	let payload: RunningResponse | undefined;
	try {
		payload = await fetchJson<RunningResponse>(url, { apiKey });
	} catch {
		return result;
	}
	if (!payload) {
		return result;
	}

	const processes = payload.running ?? [];
	await Promise.all(
		processes.map(async (proc) => {
			if (!proc.model) {
				return;
			}

			let ctx: number | undefined;
			if (proc.proxy) {
				ctx = await fetchUpstreamContext(proc.proxy);
			}
			if (!ctx && proc.cmd) {
				ctx = parseContextFromCmd(proc.cmd);
			}
			if (ctx) {
				result.set(proc.model, ctx);
			}
		}),
	);

	return result;
}

/**
 * Builds per-model context and max-token maps from llama-swap APIs.
 * @param entries - Models from GET /v1/models.
 * @param config - Extension connection settings.
 * @returns Context and max-token maps keyed by model id.
 */
export async function buildModelLimits(
	entries: OpenAIModelEntry[],
	config: LlamaSwapConfig,
): Promise<{
	contextByModel: Map<string, number>;
	maxTokensByModel: Map<string, number>;
	imageInputByModel: Map<string, boolean>;
}> {
	const contextByModel = new Map<string, number>();
	const maxTokensByModel = new Map<string, number>();
	const imageInputByModel = new Map<string, boolean>();

	for (const entry of entries) {
		const fromEntry = extractContextFromModelEntry(entry);
		if (fromEntry) {
			contextByModel.set(entry.id, fromEntry);
		}
		const maxOut = extractMaxTokensFromModelEntry(entry);
		if (maxOut) {
			maxTokensByModel.set(entry.id, maxOut);
		}
		const imageInput = extractImageInputFromModelEntry(entry);
		if (imageInput !== undefined) {
			imageInputByModel.set(entry.id, imageInput);
		}
	}

	const serverOrigin = buildServerOrigin(config);
	const fromRunning = await loadContextFromRunning(serverOrigin, config.apiKey);
	for (const [id, ctx] of fromRunning) {
		contextByModel.set(id, ctx);
	}

	return { contextByModel, maxTokensByModel, imageInputByModel };
}

/**
 * Resolves context window for a model id from llama-swap APIs, else default 256K.
 * @param modelId - Model identifier.
 * @param contextByModel - Resolved context map.
 * @returns Context window in tokens.
 */
export function resolveContextWindow(modelId: string, contextByModel: Map<string, number>): number {
	return contextByModel.get(modelId) ?? DEFAULT_CONTEXT_WINDOW;
}

/**
 * Resolves max output tokens for a model id.
 * @param modelId - Model identifier.
 * @param maxTokensByModel - Resolved max-token map.
 * @param contextWindow - Model context window.
 * @returns Max output tokens.
 */
export function resolveMaxTokens(
	modelId: string,
	maxTokensByModel: Map<string, number>,
	contextWindow: number,
): number {
	if (maxTokensByModel.has(modelId)) {
		return maxTokensByModel.get(modelId)!;
	}
	return Math.min(DEFAULT_MAX_TOKENS, Math.floor(contextWindow / 4));
}
