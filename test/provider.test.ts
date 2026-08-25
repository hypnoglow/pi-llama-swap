import assert from "node:assert/strict";
import test from "node:test";

import { extractImageInputFromModelEntry } from "../lib/context.ts";
import { mapOpenAIModelsToPi } from "../lib/provider.ts";
import type { OpenAIModelEntry } from "../lib/types.ts";

test("extracts declared image capability from model metadata", () => {
	assert.equal(
		extractImageInputFromModelEntry({
			id: "vision",
			architecture: { input_modalities: ["text", "image"] },
		}),
		true,
	);
	assert.equal(
		extractImageInputFromModelEntry({
			id: "text-only",
			architecture: { input_modalities: ["text"] },
		}),
		false,
	);
	assert.equal(
		extractImageInputFromModelEntry({ id: "legacy", capabilities: { vision: true } }),
		true,
	);
	assert.equal(extractImageInputFromModelEntry({ id: "unknown" }), undefined);
});

test("maps model capabilities and limits to Pi provider models", () => {
	const entries: OpenAIModelEntry[] = [
		{
			id: "vision",
			name: "Vision model",
			context_length: 32768,
			output_length: 4096,
			architecture: { input_modalities: ["text", "image"] },
		},
		{
			id: "text-only",
			architecture: { input_modalities: ["text"] },
		},
		{ id: "legacy" },
	];

	const models = mapOpenAIModelsToPi(
		entries,
		new Map([["vision", 32768]]),
		new Map([["vision", 4096]]),
		new Map([
			["vision", true],
			["text-only", false],
		]),
	);

	assert.deepEqual(models, [
		{
			id: "vision",
			name: "Vision model",
			reasoning: false,
			input: ["text", "image"],
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
			contextWindow: 32768,
			maxTokens: 4096,
		},
		{
			id: "text-only",
			name: "text-only",
			reasoning: false,
			input: ["text"],
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
			contextWindow: 262144,
			maxTokens: 8192,
		},
		{
			id: "legacy",
			name: "legacy",
			reasoning: false,
			input: ["text"],
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
			contextWindow: 262144,
			maxTokens: 8192,
		},
	]);
});
