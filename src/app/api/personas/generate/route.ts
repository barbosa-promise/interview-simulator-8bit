import { NextResponse } from "next/server";
import { z } from "zod";
import { LlmError, type LlmErrorCode } from "../../../../adapters/llm/client";
import { createLlmClientFromEnv } from "../../../../adapters/llm/factory";
import { PersonaIdSchema } from "../../../../domain/ids";
import { JobPostingSchema } from "../../../../domain/job";
import { PersonaTraitsSchema } from "../../../../domain/persona";
import { generatePersona } from "../../../../engine/persona/generate-persona";

const GeneratePersonaRequestSchema = z
	.object({
		job: JobPostingSchema,
		traits: PersonaTraitsSchema,
		personaId: PersonaIdSchema.optional(),
	})
	.readonly();

function llmErrorToHttpStatus(code: LlmErrorCode): 502 | 503 {
	switch (code) {
		case "configuration_error":
			return 503;
		case "http_error":
		case "network_error":
		case "invalid_json":
		case "schema_validation_error":
		case "empty_response":
		case "stream_error":
			return 502;
		default: {
			const _exhaustive: never = code;
			return _exhaustive;
		}
	}
}

export async function POST(request: Request): Promise<NextResponse> {
	let rawBody: unknown;
	try {
		rawBody = await request.json();
	} catch {
		return NextResponse.json(
			{ error: "Invalid JSON request body." },
			{ status: 400 },
		);
	}

	const parsed = GeneratePersonaRequestSchema.safeParse(rawBody);
	if (!parsed.success) {
		return NextResponse.json(
			{
				error: "Invalid persona generation payload.",
				issues: parsed.error.issues,
			},
			{ status: 400 },
		);
	}

	try {
		const llmClient = createLlmClientFromEnv();
		const persona = await generatePersona(
			{
				job: parsed.data.job,
				traits: parsed.data.traits,
				personaId: parsed.data.personaId,
			},
			{ llmClient },
		);

		return NextResponse.json(persona, { status: 200 });
	} catch (error) {
		if (error instanceof LlmError) {
			return NextResponse.json(
				{ error: error.message, code: error.code },
				{ status: llmErrorToHttpStatus(error.code) },
			);
		}
		throw error;
	}
}
