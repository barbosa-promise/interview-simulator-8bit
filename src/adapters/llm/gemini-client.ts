import { z } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";
import {
	LlmError,
	type LlmClient,
	type LlmStreamRequest,
	type LlmStructuredRequest,
} from "./client";

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
export const DEFAULT_GEMINI_BASE_URL =
	"https://generativelanguage.googleapis.com/v1beta/openai";

export type FetchLike = (
	input: string | URL | Request,
	init?: RequestInit,
) => Promise<Response>;

export interface GeminiLlmClientOptions {
	readonly apiKey: string;
	readonly model?: string;
	readonly baseUrl?: string;
	readonly fetchImpl?: FetchLike;
}

const ChatCompletionResponseSchema = z.object({
	choices: z
		.array(
			z.object({
				message: z.object({
					content: z.string().nullable().optional(),
				}),
			}),
		)
		.min(1),
});

const StreamChunkResponseSchema = z.object({
	choices: z.array(
		z.object({
			delta: z.object({
				content: z.string().nullable().optional(),
			}),
		}),
	),
});

type ParsedSseLine =
	| { readonly kind: "ignore" }
	| { readonly kind: "done" }
	| { readonly kind: "chunk"; readonly text: string };

function toStrictJsonSchema(schema: z.ZodTypeAny): Record<string, unknown> {
	const generated = zodToJsonSchema(schema, {
		$refStrategy: "none",
	});
	const parsed = z.record(z.unknown()).parse(generated);
	const result: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(parsed)) {
		if (key !== "$schema") {
			result[key] = value;
		}
	}
	return result;
}

function parseJsonPayload(raw: string, context: string): unknown {
	try {
		return JSON.parse(raw);
	} catch (error) {
		throw new LlmError({
			code: "invalid_json",
			message: `Failed to parse JSON in ${context}.`,
			cause: error,
		});
	}
}

function parseSseLine(rawLine: string): ParsedSseLine {
	const line = rawLine.replace(/\r$/, "");
	if (line.length === 0 || line.startsWith(":")) {
		return { kind: "ignore" };
	}
	if (!line.startsWith("data:")) {
		return { kind: "ignore" };
	}
	const payload = line.slice("data:".length).trim();
	if (payload.length === 0) {
		return { kind: "ignore" };
	}
	if (payload === "[DONE]") {
		return { kind: "done" };
	}
	const json = parseJsonPayload(payload, "SSE stream chunk");
	const parsed = StreamChunkResponseSchema.safeParse(json);
	if (!parsed.success) {
		throw new LlmError({
			code: "invalid_json",
			message: "Unexpected SSE stream chunk envelope.",
			cause: parsed.error,
		});
	}
	const firstChoice = parsed.data.choices[0];
	const text = firstChoice?.delta.content;
	if (typeof text === "string" && text.length > 0) {
		return { kind: "chunk", text };
	}
	return { kind: "ignore" };
}

export class GeminiLlmClient implements LlmClient {
	readonly model: string;
	readonly baseUrl: string;
	private readonly apiKey: string;
	private readonly fetchImpl: FetchLike;

	constructor(options: GeminiLlmClientOptions) {
		const trimmedKey = options.apiKey.trim();
		if (trimmedKey.length === 0) {
			throw new LlmError({
				code: "configuration_error",
				message: "GeminiLlmClient requires a non-empty apiKey.",
			});
		}
		const trimmedModel = options.model?.trim();
		const trimmedBaseUrl = (options.baseUrl ?? DEFAULT_GEMINI_BASE_URL)
			.trim()
			.replace(/\/+$/, "");

		this.apiKey = trimmedKey;
		this.model =
			trimmedModel && trimmedModel.length > 0 ? trimmedModel : DEFAULT_GEMINI_MODEL;
		this.baseUrl = trimmedBaseUrl;
		this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
	}

	private buildHeaders(): Record<string, string> {
		return {
			"Content-Type": "application/json",
			Authorization: `Bearer ${this.apiKey}`,
		};
	}

	private getEndpointUrl(): string {
		return `${this.baseUrl}/chat/completions`;
	}

	private async postChatCompletions(
		body: Record<string, unknown>,
		signal?: AbortSignal,
	): Promise<Response> {
		const fetchFn = this.fetchImpl;
		let response: Response;
		try {
			response = await fetchFn(this.getEndpointUrl(), {
				method: "POST",
				headers: this.buildHeaders(),
				body: JSON.stringify(body),
				signal,
			});
		} catch (error) {
			throw new LlmError({
				code: "network_error",
				message: "Failed to reach Gemini OpenAI-compatible endpoint.",
				cause: error,
			});
		}

		if (!response.ok) {
			let errorText = "";
			try {
				errorText = await response.text();
			} catch {
				errorText = "";
			}
			const suffix = errorText.length > 0 ? `: ${errorText.slice(0, 300)}` : "";
			throw new LlmError({
				code: "http_error",
				status: response.status,
				message: `Gemini API returned HTTP ${response.status}${suffix}`,
			});
		}

		return response;
	}

	async generateStructured<TSchema extends z.ZodTypeAny>(
		request: LlmStructuredRequest<TSchema>,
	): Promise<z.infer<TSchema>> {
		const body: Record<string, unknown> = {
			model: this.model,
			messages: request.messages,
			response_format: {
				type: "json_schema",
				json_schema: {
					name: request.schemaName,
					strict: true,
					schema: toStrictJsonSchema(request.schema),
				},
			},
		};
		if (request.temperature !== undefined) {
			body.temperature = request.temperature;
		}
		if (request.maxOutputTokens !== undefined) {
			body.max_tokens = request.maxOutputTokens;
		}

		const response = await this.postChatCompletions(body);
		const rawResponseText = await response.text();
		const envelopeJson = parseJsonPayload(rawResponseText, "chat completion response");
		const parsedEnvelope = ChatCompletionResponseSchema.safeParse(envelopeJson);
		if (!parsedEnvelope.success) {
			throw new LlmError({
				code: "invalid_json",
				message: "Unexpected chat completion response envelope.",
				cause: parsedEnvelope.error,
			});
		}

		const firstChoice = parsedEnvelope.data.choices[0];
		const content = firstChoice?.message.content;
		if (typeof content !== "string" || content.trim().length === 0) {
			throw new LlmError({
				code: "empty_response",
				message: "Model returned an empty structured response.",
			});
		}

		const parsedContent = parseJsonPayload(content, "structured message content");
		const validated = request.schema.safeParse(parsedContent);
		if (!validated.success) {
			throw new LlmError({
				code: "schema_validation_error",
				message: `Model response failed validation for schema "${request.schemaName}".`,
				cause: validated.error,
			});
		}

		const output: z.infer<TSchema> = validated.data;
		return output;
	}

	async *streamTurn(request: LlmStreamRequest): AsyncIterable<string> {
		const body: Record<string, unknown> = {
			model: this.model,
			messages: request.messages,
			stream: true,
		};
		if (request.temperature !== undefined) {
			body.temperature = request.temperature;
		}
		if (request.maxOutputTokens !== undefined) {
			body.max_tokens = request.maxOutputTokens;
		}

		const response = await this.postChatCompletions(body, request.signal);
		if (response.body === null) {
			throw new LlmError({
				code: "stream_error",
				message: "Streaming response did not include a readable body.",
			});
		}

		const reader = response.body.getReader();
		const decoder = new TextDecoder();
		let buffer = "";

		try {
			while (true) {
				const { done, value } = await reader.read();
				if (done) {
					break;
				}
				buffer += decoder.decode(value, { stream: true });
				const lines = buffer.split("\n");
				buffer = lines.pop() ?? "";

				for (const line of lines) {
					const parsed = parseSseLine(line);
					switch (parsed.kind) {
						case "ignore":
							break;
						case "done":
							return;
						case "chunk":
							yield parsed.text;
							break;
						default: {
							const _exhaustive: never = parsed;
							return _exhaustive;
						}
					}
				}
			}

			buffer += decoder.decode();
			if (buffer.length > 0) {
				for (const line of buffer.split("\n")) {
					const parsed = parseSseLine(line);
					switch (parsed.kind) {
						case "ignore":
							break;
						case "done":
							return;
						case "chunk":
							yield parsed.text;
							break;
						default: {
							const _exhaustive: never = parsed;
							return _exhaustive;
						}
					}
				}
			}
		} finally {
			reader.releaseLock();
		}
	}
}
