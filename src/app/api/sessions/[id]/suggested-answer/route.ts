import { NextResponse } from "next/server";
import { z } from "zod";
import { LlmError, type LlmErrorCode } from "../../../../../adapters/llm/client";
import { createLlmClientFromEnv } from "../../../../../adapters/llm/factory";
import { SessionIdSchema, TurnIdSchema } from "../../../../../domain/ids";
import { JobPostingSchema } from "../../../../../domain/job";
import { InterviewerPersonaSchema } from "../../../../../domain/persona";
import {
	InterviewSessionSchema,
	InterviewTurnSchema,
} from "../../../../../domain/session";
import {
	SuggestAnswerError,
	generateSuggestedAnswer,
} from "../../../../../engine/session/suggest-answer";

const SuggestedAnswerRequestSchema = z
	.object({
		job: JobPostingSchema,
		persona: InterviewerPersonaSchema,
		session: InterviewSessionSchema,
		turns: z.array(InterviewTurnSchema),
		questionTurnId: TurnIdSchema,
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

export async function POST(
	request: Request,
	context: { params: Promise<{ id: string }> },
): Promise<Response> {
	const { id } = await context.params;
	const parsedSessionId = SessionIdSchema.safeParse(id);
	if (!parsedSessionId.success) {
		return NextResponse.json(
			{ error: "Invalid session ID." },
			{ status: 400 },
		);
	}

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return NextResponse.json(
			{ error: "Invalid JSON request body." },
			{ status: 400 },
		);
	}

	const parsedBody = SuggestedAnswerRequestSchema.safeParse(body);
	if (!parsedBody.success) {
		return NextResponse.json(
			{
				error: "Invalid suggested answer payload.",
				details: parsedBody.error.issues,
			},
			{ status: 400 },
		);
	}

	if (parsedBody.data.session.id !== parsedSessionId.data) {
		return NextResponse.json(
			{ error: "Session ID in URL does not match session payload." },
			{ status: 400 },
		);
	}

	try {
		const llmClient = createLlmClientFromEnv();
		const suggestedAnswer = await generateSuggestedAnswer(
			{
				job: parsedBody.data.job,
				persona: parsedBody.data.persona,
				turns: parsedBody.data.turns,
				questionTurnId: parsedBody.data.questionTurnId,
			},
			{ llmClient },
		);
		return NextResponse.json(suggestedAnswer, { status: 200 });
	} catch (error) {
		if (error instanceof LlmError) {
			return NextResponse.json(
				{ error: error.message, code: error.code },
				{ status: llmErrorToHttpStatus(error.code) },
			);
		}
		if (error instanceof SuggestAnswerError) {
			switch (error.code) {
				case "question_turn_not_found":
					return NextResponse.json(
						{ error: error.message, code: error.code },
						{ status: 404 },
					);
				case "not_interviewer_turn":
					return NextResponse.json(
						{ error: error.message, code: error.code },
						{ status: 400 },
					);
				default: {
					const _exhaustive: never = error.code;
					return _exhaustive;
				}
			}
		}
		const message =
			error instanceof Error
				? error.message
				: "Failed to generate suggested answer.";
		return NextResponse.json({ error: message }, { status: 500 });
	}
}
