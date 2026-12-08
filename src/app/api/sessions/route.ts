import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { parseSessionId, parseTurnId } from "../../../domain/ids";
import { JobPostingSchema } from "../../../domain/job";
import { InterviewerPersonaSchema } from "../../../domain/persona";
import {
	InterviewTurnSchema,
	createInitialSession,
} from "../../../domain/session";

const CreateSessionRequestSchema = z
	.object({
		job: JobPostingSchema,
		persona: InterviewerPersonaSchema,
		maxTurns: z.number().int().positive().max(30).default(10),
	})
	.readonly();

export async function POST(request: Request): Promise<Response> {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return NextResponse.json(
			{ error: "Invalid JSON request body." },
			{ status: 400 },
		);
	}

	const parsed = CreateSessionRequestSchema.safeParse(body);
	if (!parsed.success) {
		return NextResponse.json(
			{
				error: "Invalid session creation payload.",
				details: parsed.error.issues,
			},
			{ status: 400 },
		);
	}

	const { job, persona, maxTurns } = parsed.data;
	const sessionId = parseSessionId(`sess_${randomUUID()}`);
	const session = createInitialSession({
		id: sessionId,
		jobId: job.id,
		personaId: persona.id,
		maxTurns,
	});

	const openingTurn = InterviewTurnSchema.parse({
		speaker: "interviewer",
		id: parseTurnId(`turn_${randomUUID()}`),
		sessionId,
		turnIndex: 0,
		phase: session.phase,
		content: persona.openingQuestion,
		expression: session.currentExpression,
		createdAtIso: new Date().toISOString(),
	});

	return NextResponse.json({ session, openingTurn }, { status: 201 });
}
