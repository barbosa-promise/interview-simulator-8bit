import { describe, expect, it } from "vitest";
import { z } from "zod";
import { LlmError } from "@/adapters/llm/client";
import { createLlmClientFromEnv, parseLlmEnvConfig } from "@/adapters/llm/factory";
import { FakeLlmClient } from "@/adapters/llm/fake-client";
import {
	DEFAULT_GEMINI_BASE_URL,
	DEFAULT_GEMINI_MODEL,
	GeminiLlmClient,
	type FetchLike,
} from "@/adapters/llm/gemini-client";
import { CriterionIdSchema } from "@/domain";

interface CapturedRequest {
	readonly url: string;
	readonly init: RequestInit | undefined;
}

function createSseStream(chunks: readonly string[]): ReadableStream<Uint8Array> {
	const encoder = new TextEncoder();
	return new ReadableStream<Uint8Array>({
		start(controller) {
			for (const chunk of chunks) {
				controller.enqueue(encoder.encode(chunk));
			}
			controller.close();
		},
	});
}

async function collectChunks(iterable: AsyncIterable<string>): Promise<string[]> {
	const chunks: string[] = [];
	for await (const chunk of iterable) {
		chunks.push(chunk);
	}
	return chunks;
}

describe("GeminiLlmClient", () => {
	it("sends strict json_schema payload with gemini-3.5-flash-lite and validates output with Zod", async () => {
		const captured: CapturedRequest[] = [];
		const fakeFetch: FetchLike = async (input, init) => {
			captured.push({ url: String(input), init });
			return new Response(
				JSON.stringify({
					choices: [
						{
							message: {
								content: JSON.stringify({
									criterionId: "crit-1",
									question: "Como voce projeta contratos tipados?",
								}),
							},
						},
					],
				}),
				{ status: 200, headers: { "Content-Type": "application/json" } },
			);
		};

		const OutputSchema = z.object({
			criterionId: CriterionIdSchema,
			question: z.string().min(1),
		});

		const client = new GeminiLlmClient({
			apiKey: "test-gemini-key",
			fetchImpl: fakeFetch,
		});

		const result = await client.generateStructured({
			schemaName: "interview_question",
			schema: OutputSchema,
			messages: [
				{ role: "system", content: "Return strict JSON." },
				{ role: "user", content: "Generate a question." },
			],
			temperature: 0.3,
			maxOutputTokens: 256,
		});

		expect(result).toEqual({
			criterionId: "crit-1",
			question: "Como voce projeta contratos tipados?",
		});

		const call = captured[0];
		expect(call).toBeDefined();
		if (!call) {
			return;
		}
		expect(call.url).toBe(`${DEFAULT_GEMINI_BASE_URL}/chat/completions`);
		expect(call.init?.method).toBe("POST");
		expect(call.init?.headers).toEqual({
			"Content-Type": "application/json",
			Authorization: "Bearer test-gemini-key",
		});

		expect(typeof call.init?.body).toBe("string");
		const parsedBody = z
			.object({
				model: z.string(),
				temperature: z.number(),
				max_tokens: z.number(),
				messages: z.array(z.object({ role: z.string(), content: z.string() })),
				response_format: z.object({
					type: z.literal("json_schema"),
					json_schema: z.object({
						name: z.string(),
						strict: z.literal(true),
						schema: z.record(z.unknown()),
					}),
				}),
			})
			.parse(JSON.parse(String(call.init?.body)));

		expect(parsedBody.model).toBe(DEFAULT_GEMINI_MODEL);
		expect(parsedBody.model).toBe("gemini-3.5-flash-lite");
		expect(parsedBody.temperature).toBe(0.3);
		expect(parsedBody.max_tokens).toBe(256);
		expect(parsedBody.response_format.json_schema.name).toBe("interview_question");
		expect(parsedBody.response_format.json_schema.strict).toBe(true);
		expect(parsedBody.response_format.json_schema.schema).not.toHaveProperty("$schema");
		expect(parsedBody.response_format.json_schema.schema).toMatchObject({
			type: "object",
			required: ["criterionId", "question"],
		});
	});

	it("parses SSE stream chunks split across frame boundaries and stops at [DONE]", async () => {
		const captured: CapturedRequest[] = [];
		const fakeFetch: FetchLike = async (input, init) => {
			captured.push({ url: String(input), init });
			const stream = createSseStream([
				": keepalive\n\n",
				'data: {"choices":[{"delta":{"content":"Ola, "}}]}\n\n',
				'data: {"choices":[{"delta":{"content":"bem-vindo',
				'!"}}]}\r\n\r\ndata: {"choices":[{"delta":{}}]}\n\n',
				"data: [DONE]\n\n",
				'data: {"choices":[{"delta":{"content":"ignored after done"}}]}\n\n',
			]);
			return new Response(stream, {
				status: 200,
				headers: { "Content-Type": "text/event-stream" },
			});
		};

		const client = new GeminiLlmClient({
			apiKey: "test-gemini-key",
			baseUrl: "https://example.test/v1beta/openai/",
			fetchImpl: fakeFetch,
		});

		const chunks = await collectChunks(
			client.streamTurn({
				messages: [{ role: "user", content: "Oi" }],
			}),
		);

		expect(chunks).toEqual(["Ola, ", "bem-vindo!"]);
		const call = captured[0];
		expect(call?.url).toBe("https://example.test/v1beta/openai/chat/completions");
		const sentBody = z
			.object({ model: z.string(), stream: z.literal(true) })
			.parse(JSON.parse(String(call?.init?.body)));
		expect(sentBody.model).toBe("gemini-3.5-flash-lite");
		expect(sentBody.stream).toBe(true);
	});

	it("throws LlmError with http_error on non-2xx responses", async () => {
		const fakeFetch: FetchLike = async () =>
			new Response("rate limit exceeded", { status: 429 });

		const client = new GeminiLlmClient({
			apiKey: "test-key",
			fetchImpl: fakeFetch,
		});

		await expect(
			client.generateStructured({
				schemaName: "test",
				schema: z.object({ ok: z.boolean() }),
				messages: [{ role: "user", content: "hi" }],
			}),
		).rejects.toMatchObject({
			name: "LlmError",
			code: "http_error",
			status: 429,
		});
	});

	it("throws LlmError with invalid_json when response content is not valid JSON", async () => {
		const fakeFetch: FetchLike = async () =>
			new Response(
				JSON.stringify({
					choices: [{ message: { content: "{not-valid-json" } }],
				}),
				{ status: 200, headers: { "Content-Type": "application/json" } },
			);

		const client = new GeminiLlmClient({
			apiKey: "test-key",
			fetchImpl: fakeFetch,
		});

		await expect(
			client.generateStructured({
				schemaName: "test",
				schema: z.object({ ok: z.boolean() }),
				messages: [{ role: "user", content: "hi" }],
			}),
		).rejects.toMatchObject({
			name: "LlmError",
			code: "invalid_json",
		});
	});

	it("throws LlmError with schema_validation_error when JSON violates the Zod schema", async () => {
		const fakeFetch: FetchLike = async () =>
			new Response(
				JSON.stringify({
					choices: [{ message: { content: JSON.stringify({ score: 99 }) } }],
				}),
				{ status: 200, headers: { "Content-Type": "application/json" } },
			);

		const client = new GeminiLlmClient({
			apiKey: "test-key",
			fetchImpl: fakeFetch,
		});

		await expect(
			client.generateStructured({
				schemaName: "score",
				schema: z.object({ score: z.number().min(1).max(5) }),
				messages: [{ role: "user", content: "score this" }],
			}),
		).rejects.toMatchObject({
			name: "LlmError",
			code: "schema_validation_error",
		});
	});

	it("throws LlmError with invalid_json on malformed SSE stream payload", async () => {
		const fakeFetch: FetchLike = async () =>
			new Response(createSseStream(["data: {broken\n\n"]), { status: 200 });

		const client = new GeminiLlmClient({
			apiKey: "test-key",
			fetchImpl: fakeFetch,
		});

		await expect(
			collectChunks(
				client.streamTurn({
					messages: [{ role: "user", content: "hi" }],
				}),
			),
		).rejects.toMatchObject({
			name: "LlmError",
			code: "invalid_json",
		});
	});
});

describe("FakeLlmClient", () => {
	it("returns validated structured responses and deterministic stream chunks", async () => {
		const client = new FakeLlmClient({
			structuredResponses: {
				summary: { title: "Staff Engineer", score: 4 },
			},
			streamChunks: ["Parte 1. ", "Parte 2."],
		});

		const structured = await client.generateStructured({
			schemaName: "summary",
			schema: z.object({ title: z.string(), score: z.number().int() }),
			messages: [{ role: "user", content: "summarize" }],
		});
		expect(structured).toEqual({ title: "Staff Engineer", score: 4 });

		const chunks = await collectChunks(
			client.streamTurn({
				messages: [{ role: "user", content: "next turn" }],
			}),
		);
		expect(chunks).toEqual(["Parte 1. ", "Parte 2."]);
	});

	it("fails with schema_validation_error if a registered fake payload breaks the schema", async () => {
		const client = new FakeLlmClient({
			structuredResponses: {
				summary: { title: "" },
			},
		});

		await expect(
			client.generateStructured({
				schemaName: "summary",
				schema: z.object({ title: z.string().min(1) }),
				messages: [{ role: "user", content: "summarize" }],
			}),
		).rejects.toMatchObject({
			name: "LlmError",
			code: "schema_validation_error",
		});
	});

	it("fails with configuration_error when no fake response is registered", async () => {
		const client = new FakeLlmClient();

		await expect(
			client.generateStructured({
				schemaName: "missing_schema",
				schema: z.object({ ok: z.boolean() }),
				messages: [{ role: "user", content: "hi" }],
			}),
		).rejects.toMatchObject({
			name: "LlmError",
			code: "configuration_error",
		});
	});
});

describe("createLlmClientFromEnv", () => {
	it("defaults to FakeLlmClient when LLM_PROVIDER is unset or fake", () => {
		expect(createLlmClientFromEnv({})).toBeInstanceOf(FakeLlmClient);
		expect(createLlmClientFromEnv({ LLM_PROVIDER: "fake" })).toBeInstanceOf(
			FakeLlmClient,
		);
	});

	it("selects gemini when LLM_PROVIDER is omitted and GEMINI_API_KEY is non-empty, while honoring explicit fake", () => {
		expect(parseLlmEnvConfig({ GEMINI_API_KEY: "test-key" })).toEqual({
			provider: "gemini",
			apiKey: "test-key",
			model: DEFAULT_GEMINI_MODEL,
			baseUrl: DEFAULT_GEMINI_BASE_URL,
		});
		expect(createLlmClientFromEnv({ GEMINI_API_KEY: "test-key" })).toBeInstanceOf(
			GeminiLlmClient,
		);

		expect(parseLlmEnvConfig({})).toEqual({ provider: "fake" });
		expect(parseLlmEnvConfig({ GEMINI_API_KEY: "   " })).toEqual({
			provider: "fake",
		});

		expect(
			parseLlmEnvConfig({
				LLM_PROVIDER: "fake",
				GEMINI_API_KEY: "test-key",
			}),
		).toEqual({ provider: "fake" });
		expect(
			createLlmClientFromEnv({
				LLM_PROVIDER: "fake",
				GEMINI_API_KEY: "test-key",
			}),
		).toBeInstanceOf(FakeLlmClient);
	});

	it("creates GeminiLlmClient with default model and baseUrl when LLM_PROVIDER=gemini", () => {
		const config = parseLlmEnvConfig({
			LLM_PROVIDER: "gemini",
			GEMINI_API_KEY: "secret-key",
			GEMINI_MODEL: "",
			GEMINI_BASE_URL: "",
		});
		expect(config).toEqual({
			provider: "gemini",
			apiKey: "secret-key",
			model: DEFAULT_GEMINI_MODEL,
			baseUrl: DEFAULT_GEMINI_BASE_URL,
		});

		const client = createLlmClientFromEnv({
			LLM_PROVIDER: "gemini",
			GEMINI_API_KEY: "secret-key",
		});
		expect(client).toBeInstanceOf(GeminiLlmClient);
		if (client instanceof GeminiLlmClient) {
			expect(client.model).toBe("gemini-3.5-flash-lite");
			expect(client.baseUrl).toBe(DEFAULT_GEMINI_BASE_URL);
		}
	});

	it("rejects gemini provider without GEMINI_API_KEY and rejects invalid providers or URLs", () => {
		expect(() =>
			createLlmClientFromEnv({
				LLM_PROVIDER: "gemini",
				GEMINI_API_KEY: "   ",
			}),
		).toThrow(LlmError);

		expect(() =>
			createLlmClientFromEnv({
				LLM_PROVIDER: "unknown_provider",
			}),
		).toThrow(LlmError);

		expect(() =>
			createLlmClientFromEnv({
				LLM_PROVIDER: "gemini",
				GEMINI_API_KEY: "secret-key",
				GEMINI_BASE_URL: "ftp://invalid.example.com",
			}),
		).toThrow(LlmError);
	});
});
