import type { z } from "zod";

export type LlmRole = "system" | "user" | "assistant";

export interface LlmMessage {
	readonly role: LlmRole;
	readonly content: string;
}

export interface LlmStructuredRequest<TSchema extends z.ZodTypeAny = z.ZodTypeAny> {
	readonly schemaName: string;
	readonly schema: TSchema;
	readonly messages: readonly LlmMessage[];
	readonly temperature?: number;
	readonly maxOutputTokens?: number;
}

export interface LlmStreamRequest {
	readonly messages: readonly LlmMessage[];
	readonly temperature?: number;
	readonly maxOutputTokens?: number;
	readonly signal?: AbortSignal;
}

export type LlmErrorCode =
	| "http_error"
	| "network_error"
	| "invalid_json"
	| "schema_validation_error"
	| "empty_response"
	| "stream_error"
	| "configuration_error";

export interface LlmErrorOptions {
	readonly code: LlmErrorCode;
	readonly message: string;
	readonly status?: number;
	readonly cause?: unknown;
}

export class LlmError extends Error {
	readonly code: LlmErrorCode;
	readonly status?: number;

	constructor(options: LlmErrorOptions) {
		super(options.message, { cause: options.cause });
		this.name = "LlmError";
		this.code = options.code;
		this.status = options.status;
	}
}

export interface LlmClient {
	generateStructured<TSchema extends z.ZodTypeAny>(
		request: LlmStructuredRequest<TSchema>,
	): Promise<z.infer<TSchema>>;
	streamTurn(request: LlmStreamRequest): AsyncIterable<string>;
}
