/**
 * Load llama-swap extension configuration from ~/.pi/agent/pi-llama-swap.json.
 */

import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

import { defaultConfig, mergeConfig, parsePortArg, parseUrlArg } from "./url.js";
import type { LlamaSwapConfig } from "./types.js";
import { isRecord } from "./value.js";

const CONFIG_FILENAME = "pi-llama-swap.json";

/**
 * Path to the config file under `~/.pi/agent/`.
 * @returns Absolute path to pi-llama-swap.json.
 */
export function configPath(): string {
	return join(homedir(), ".pi", "agent", CONFIG_FILENAME);
}

/**
 * Reads and parses the config file if it exists.
 * @param path - File path to read.
 * @returns Parsed config or null when missing.
 */
async function readConfigFile(path: string): Promise<Record<string, unknown> | null> {
	try {
		const raw = await readFile(path, "utf8");
		const parsed: unknown = JSON.parse(raw);
		return isRecord(parsed) ? parsed : {};
	} catch (err) {
		if ((err as NodeJS.ErrnoException).code === "ENOENT") {
			return null;
		}
		throw err;
	}
}

/**
 * Validates and normalizes raw config fields from disk.
 * @param raw - Partial config from JSON.
 * @returns Normalized config fragment.
 */
function normalizeRaw(raw: Record<string, unknown>): Partial<LlamaSwapConfig> {
	const out: Partial<LlamaSwapConfig> = {};
	if (typeof raw.origin === "string" && raw.origin.trim()) {
		out.origin = raw.origin.trim();
	}
	if (typeof raw.port === "number" && Number.isInteger(raw.port) && raw.port >= 1 && raw.port <= 65535) {
		out.port = raw.port;
	}
	if (typeof raw.basePath === "string" && raw.basePath.trim()) {
		out.basePath = raw.basePath.trim();
	}
	if (typeof raw.apiKey === "string" && raw.apiKey.length > 0) {
		out.apiKey = raw.apiKey;
	}
	return out;
}

/**
 * Applies environment variable overrides (highest precedence).
 * @param config - Config after file merge.
 * @returns Config with env overrides applied.
 */
export function applyEnvOverrides(config: LlamaSwapConfig): LlamaSwapConfig {
	let result = { ...config };

	const urlEnv = process.env.LLAMA_SWAP_URL?.trim();
	if (urlEnv) {
		const parsed = parseUrlArg(urlEnv);
		result = mergeConfig(result, {
			origin: parsed.origin,
			...(parsed.port !== undefined ? { port: parsed.port } : {}),
			...(parsed.basePath !== undefined ? { basePath: parsed.basePath } : {}),
		});
	}

	const portEnv = process.env.LLAMA_SWAP_PORT?.trim();
	if (portEnv) {
		result = mergeConfig(result, { port: parsePortArg(portEnv) });
	}

	const keyEnv = process.env.LLAMA_SWAP_API_KEY?.trim();
	if (keyEnv) {
		result = mergeConfig(result, { apiKey: keyEnv });
	}

	return result;
}

/**
 * Loads config: defaults, optional ~/.pi/agent/pi-llama-swap.json, then env overrides.
 * @returns Effective connection settings.
 */
export async function loadConfig(): Promise<LlamaSwapConfig> {
	let config = defaultConfig();

	const file = await readConfigFile(configPath());
	if (file) {
		config = mergeConfig(config, normalizeRaw(file));
	}

	return applyEnvOverrides(config);
}
