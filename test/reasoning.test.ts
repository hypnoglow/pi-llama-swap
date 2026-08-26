import assert from "node:assert/strict";
import test from "node:test";

import { resolveReasoningModelConfig } from "../lib/reasoning.ts";
import type { OpenAIModelEntry } from "../lib/types.ts";

function modelEntry(reasoning: unknown, type: "model" | "alias" = "model"): OpenAIModelEntry {
	return {
		id: "qwen",
		meta: {
			llamaswap: {
				type,
				reasoning,
			},
		},
	};
}

test("maps explicit Qwen3.8 levels for configured models", () => {
	const config = resolveReasoningModelConfig(
		modelEntry({ format: "qwen3.8", levels: ["low", "medium", "xhigh"] }),
	);

	assert.deepEqual(config, {
		reasoning: true,
		thinkingLevelMap: {
			off: null,
			minimal: null,
			low: "low",
			medium: "medium",
			high: null,
			xhigh: "xhigh",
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
	});
});

test("maps explicit Qwen3.6 metadata to off and medium", () => {
	const config = resolveReasoningModelConfig(modelEntry({ format: "qwen3.6" }));

	assert.deepEqual(config, {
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
			supportsDeveloperRole: true,
			supportsReasoningEffort: false,
			thinkingFormat: "qwen-chat-template",
		},
	});
});

test("keeps aliases non-reasoning even when llama-swap copies metadata", () => {
	const config = resolveReasoningModelConfig(
		modelEntry({ format: "qwen3.8", levels: ["low", "medium", "xhigh"] }, "alias"),
	);

	assert.equal(config, undefined);
});

test("supports reasoning metadata at the configured top-level path", () => {
	const entry: OpenAIModelEntry = {
		id: "qwen",
		reasoning: { format: "qwen3.8", levels: ["medium"] },
		meta: { llamaswap: { type: "model" } },
	};

	const config = resolveReasoningModelConfig(entry);

	assert.equal(config?.reasoning, true);
	assert.deepEqual(config?.thinkingLevelMap, {
		off: null,
		minimal: null,
		low: null,
		medium: "medium",
		high: null,
		xhigh: null,
		max: null,
	});
});

test("rejects missing, unknown, and malformed capability metadata", () => {
	const cases: OpenAIModelEntry[] = [
		{ id: "missing", meta: { llamaswap: { type: "model" } } },
		modelEntry({ format: "unknown", levels: ["low"] }),
		modelEntry({ format: "qwen3.8", levels: [] }),
		modelEntry({ format: "qwen3.8", levels: ["high"] }),
		modelEntry({ format: "qwen3.8", levels: "low" }),
		modelEntry({ format: "qwen3.6", levels: ["low"] }),
	];

	for (const entry of cases) {
		assert.equal(resolveReasoningModelConfig(entry), undefined, entry.id);
	}
});
