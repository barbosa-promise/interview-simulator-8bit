import type { z } from "zod";
import {
	LlmError,
	type LlmClient,
	type LlmStreamRequest,
	type LlmStructuredRequest,
} from "./client";

export type FakeStructuredResponder = (
	request: LlmStructuredRequest<z.ZodTypeAny>,
) => unknown | Promise<unknown>;

export type FakeStreamResponder = (
	request: LlmStreamRequest,
) => readonly string[] | AsyncIterable<string>;

export interface FakeLlmClientOptions {
	readonly structuredResponses?: Readonly<Record<string, unknown>>;
	readonly structuredResponder?: FakeStructuredResponder;
	readonly streamChunks?: readonly string[];
	readonly streamResponder?: FakeStreamResponder;
}

const DEFAULT_STREAM_CHUNKS: readonly string[] = [
	"Excelente ponto. ",
	"Pode detalhar como você mediu esse impacto em produção?",
];

export class FakeLlmClient implements LlmClient {
	private readonly structuredResponses: Readonly<Record<string, unknown>>;
	private readonly structuredResponder?: FakeStructuredResponder;
	private readonly streamChunks: readonly string[];
	private readonly streamResponder?: FakeStreamResponder;

	constructor(options: FakeLlmClientOptions = {}) {
		this.structuredResponses = options.structuredResponses ?? {};
		this.structuredResponder = options.structuredResponder;
		this.streamChunks = options.streamChunks ?? DEFAULT_STREAM_CHUNKS;
		this.streamResponder = options.streamResponder;
	}

	async generateStructured<TSchema extends z.ZodTypeAny>(
		request: LlmStructuredRequest<TSchema>,
	): Promise<z.infer<TSchema>> {
		let raw: unknown;
		if (Object.prototype.hasOwnProperty.call(this.structuredResponses, request.schemaName)) {
			raw = this.structuredResponses[request.schemaName];
		} else if (this.structuredResponder !== undefined) {
			raw = await this.structuredResponder(request);
		} else {
			throw new LlmError({
				code: "configuration_error",
				message: `No fake structured response registered for schema "${request.schemaName}".`,
			});
		}

		const validated = request.schema.safeParse(raw);
		if (!validated.success) {
			throw new LlmError({
				code: "schema_validation_error",
				message: `Fake response failed validation for schema "${request.schemaName}".`,
				cause: validated.error,
			});
		}

		const output: z.infer<TSchema> = validated.data;
		return output;
	}

	async *streamTurn(request: LlmStreamRequest): AsyncIterable<string> {
		const source =
			this.streamResponder !== undefined
				? this.streamResponder(request)
				: this.streamChunks;

		for await (const chunk of source) {
			if (request.signal?.aborted) {
				return;
			}
			yield chunk;
		}
	}
}
