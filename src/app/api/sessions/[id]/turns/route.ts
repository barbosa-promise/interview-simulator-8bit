import { NextResponse } from "next/server";
import { z } from "zod";
import { LlmError } from "../../../../../adapters/llm/client";
import { createLlmClientFromEnv } from "../../../../../adapters/llm/factory";
import { SessionIdSchema } from "../../../../../domain/ids";
import { JobPostingSchema } from "../../../../../domain/job";
import { InterviewerPersonaSchema } from "../../../../../domain/persona";
import {
	InterviewSessionSchema,
	InterviewTurnSchema,
} from "../../../../../domain/session";
import { runStatelessTurn } from "../../../../../engine/session/stateless-turn";
import { TurnOrchestratorError } from "../../../../../engine/session/turn-orchestrator";

const SubmitTurnRequestSchema = z
	.object({
		job: JobPostingSchema,
		persona: InterviewerPersonaSchema,
		session: InterviewSessionSchema,
		turns: z.array(InterviewTurnSchema),
		clientTurnId: z.string().trim().min(1).max(128),
		candidateMessage: z.string().trim().min(1).max(10000),
	})
	.readonly();

function formatSseEvent(event: string, data: unknown): Uint8Array {
	const encoder = new TextEncoder();
	return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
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

	const parsedBody = SubmitTurnRequestSchema.safeParse(body);
	if (!parsedBody.success) {
		return NextResponse.json(
			{ error: "Invalid turn payload.", details: parsedBody.error.issues },
			{ status: 400 },
		);
	}

	if (parsedBody.data.session.id !== parsedSessionId.data) {
		return NextResponse.json(
			{ error: "Session ID in URL does not match session payload." },
			{ status: 400 },
		);
	}

	const stream = new ReadableStream<Uint8Array>({
		async start(controller) {
			try {
				const llmClient = createLlmClientFromEnv();
				const result = await runStatelessTurn(
					{
						job: parsedBody.data.job,
						persona: parsedBody.data.persona,
						session: parsedBody.data.session,
						turns: parsedBody.data.turns,
						clientTurnId: parsedBody.data.clientTurnId,
						candidateMessage: parsedBody.data.candidateMessage,
					},
					{
						llmClient,
						onToken(token) {
							controller.enqueue(formatSseEvent("token", { token }));
						},
						onExpression(expression) {
							controller.enqueue(formatSseEvent("expression", { expression }));
						},
						onPhase(phase) {
							controller.enqueue(formatSseEvent("phase", { phase }));
						},
					},
				);

				controller.enqueue(
					formatSseEvent("done", {
						session: result.session,
						candidateTurn: result.candidateTurn,
						interviewerTurn: result.interviewerTurn,
						idempotent: false,
					}),
				);
			} catch (error) {
				const message =
					error instanceof Error
						? error.message
						: "Unknown error while processing turn.";
				const code =
					error instanceof TurnOrchestratorError || error instanceof LlmError
						? error.code
						: "internal_error";
				controller.enqueue(formatSseEvent("error", { code, message }));
			} finally {
				controller.close();
			}
		},
	});

	return new Response(stream, {
		status: 200,
		headers: {
			"Content-Type": "text/event-stream; charset=utf-8",
			"Cache-Control": "no-cache, no-transform",
			Connection: "keep-alive",
		},
	});
}
