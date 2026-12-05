/**
 * Reasoning capability mapping from llama-swap model metadata to Pi.
 */

import type { ProviderModelConfig } from "@earendil-works/pi-coding-agent";

import type { OpenAIModelEntry } from "./types.js";

const QWEN38_FORMAT = "qwen3.8";
const QWEN38_LEVELS = ["low", "medium", "xhigh"] as const;
const QWEN36_FORMAT = "qwen3.6";
const QWEN4_FORMAT = "qwen4";
const QWEN4_LEVELS = ["off", "low", "high", "xhigh"] as const;

type ReasoningModelConfig = Pick<ProviderModelConfig, "reasoning" | "thinkingLevelMap" | "compat">;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getLlamaSwapMetadata(entry: OpenAIModelEntry): Record<string, unknown> | undefined {
	if (!isRecord(entry.meta) || !isRecord(entry.meta.llamaswap)) return undefined;
	return entry.meta.llamaswap;
}

function getReasoningMetadata(entry: OpenAIModelEntry): Record<string, unknown> | undefined {
	const llamaSwapMetadata = getLlamaSwapMetadata(entry);
	const value = llamaSwapMetadata?.reasoning ?? entry.reasoning;
	return isRecord(value) ? value : undefined;
}

function parseReasoningLevels<T extends string>(value: unknown, allowed: readonly T[]): Set<T> | undefined {
	if (!Array.isArray(value) || value.length === 0) return undefined;

	const levels = new Set<T>();
	for (const level of value) {
		if (typeof level !== "string" || !allowed.includes(level as T)) {
			return undefined;
		}
		levels.add(level as T);
	}

	return levels;
}

/**
 * Builds Pi reasoning settings for a configured llama-swap model.
 * Aliases remain non-reasoning request profiles and keep their behavior in llama-swap filters.
 * @param entry - Model entry returned by llama-swap GET /v1/models.
 * @returns Pi reasoning settings, or undefined when the capability is absent or invalid.
 */
export function resolveReasoningModelConfig(entry: OpenAIModelEntry): ReasoningModelConfig | undefined {
	const llamaSwapMetadata = getLlamaSwapMetadata(entry);
	if (llamaSwapMetadata?.type !== "model") return undefined;

	const reasoning = getReasoningMetadata(entry);
	if (reasoning?.format === QWEN36_FORMAT) {
		if ("levels" in reasoning) return undefined;

		return {
			reasoning: true,
			thinkingLevelMap: {
				minimal: null,
				low: null,
				medium: "medium",
				high: null,
				xhigh: null,
				max: null,
			},
			compat: {
				// Qwen3.6 has a boolean thinking switch and does not support reasoning_effort.
				// Pi has no separate "on" level, so medium is the canonical enabled label.
				supportsDeveloperRole: true,
				supportsReasoningEffort: false,
				thinkingFormat: "qwen-chat-template",
			},
		};
	}

	if (reasoning?.format === QWEN4_FORMAT) {
		const levels = parseReasoningLevels(reasoning.levels, QWEN4_LEVELS);
		if (!levels) return undefined;

		return {
			reasoning: true,
			thinkingLevelMap: {
				// The Qwen4 template accepts reasoning_effort "off" and rejects "medium".
				off: levels.has("off") ? "off" : null,
				minimal: null,
				low: levels.has("low") ? "low" : null,
				medium: null,
				high: levels.has("high") ? "high" : null,
				xhigh: levels.has("xhigh") ? "xhigh" : null,
				max: null,
			},
			compat: {
				thinkingFormat: "chat-template",
				chatTemplateKwargs: {
					enable_thinking: { $var: "thinking.enabled" },
					reasoning_effort: { $var: "thinking.effort", omitWhenOff: true },
					preserve_thinking: true,
				},
			},
		};
	}

	if (reasoning?.format !== QWEN38_FORMAT) return undefined;

	const levels = parseReasoningLevels(reasoning.levels, QWEN38_LEVELS);
	if (!levels) return undefined;

	return {
		reasoning: true,
		thinkingLevelMap: {
			off: null,
			minimal: null,
			low: levels.has("low") ? "low" : null,
			medium: levels.has("medium") ? "medium" : null,
			high: null,
			xhigh: levels.has("xhigh") ? "xhigh" : null,
			max: null,
		},
		compat: {
			thinkingFormat: "chat-template",
			chatTemplateKwargs: {
				enable_thinking: { $var: "thinking.enabled" },
				reasoning_effort: { $var: "thinking.effort", omitWhenOff: true },
				preserve_thinking: true,
			},
		},
	};
}
