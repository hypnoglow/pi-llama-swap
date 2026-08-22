import assert from "node:assert/strict";
import test from "node:test";

import { fetchJson, LlamaSwapHttpError } from "../lib/http.ts";

test("fetchJson sends JSON headers and parses the response", async () => {
	const originalFetch = globalThis.fetch;
	let requestHeaders: Headers | undefined;

	globalThis.fetch = (async (_input, init) => {
		requestHeaders = new Headers(init?.headers);
		return new Response(JSON.stringify({ ok: true }), { status: 200 });
	}) as typeof fetch;

	try {
		const payload = await fetchJson<{ ok: boolean }>("http://127.0.0.1:8080/v1/models", { apiKey: "secret" });

		assert.deepEqual(payload, { ok: true });
		assert.equal(requestHeaders?.get("accept"), "application/json");
		assert.equal(requestHeaders?.get("authorization"), "Bearer secret");
	} finally {
		globalThis.fetch = originalFetch;
	}
});

test("fetchJson exposes HTTP response details", async () => {
	const originalFetch = globalThis.fetch;
	globalThis.fetch = (async () => new Response("unauthorized", { status: 401, statusText: "Unauthorized" })) as typeof fetch;

	try {
		await assert.rejects(
			fetchJson("http://127.0.0.1:8080/v1/models"),
			(error: unknown) => {
				assert.ok(error instanceof LlamaSwapHttpError);
				assert.equal(error.kind, "response");
				assert.equal(error.status, 401);
				assert.equal(error.body, "unauthorized");
				return true;
			},
		);
	} finally {
		globalThis.fetch = originalFetch;
	}
});

test("fetchJson exposes invalid JSON failures", async () => {
	const originalFetch = globalThis.fetch;
	globalThis.fetch = (async () => new Response("not json", { status: 200 })) as typeof fetch;

	try {
		await assert.rejects(
			fetchJson("http://127.0.0.1:8080/running"),
			(error: unknown) => {
				assert.ok(error instanceof LlamaSwapHttpError);
				assert.equal(error.kind, "json");
				return true;
			},
		);
	} finally {
		globalThis.fetch = originalFetch;
	}
});
