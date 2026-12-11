import { z } from "zod";
import {
	JobIdSchema,
	PersonaIdSchema,
	ReportIdSchema,
	SessionIdSchema,
	TurnIdSchema,
	type JobId,
	type PersonaId,
	type ReportId,
	type SessionId,
} from "./ids";
import { InterviewerExpressionSchema, type InterviewerExpression } from "./persona";

export const InterviewPhaseSchema = z.enum([
	"intro",
	"core_questions",
	"deep_dive",
	"candidate_questions",
	"closing",
]);
export type InterviewPhase = z.infer<typeof InterviewPhaseSchema>;

export const INTERVIEW_PHASE_ORDER: readonly InterviewPhase[] = [
	"intro",
	"core_questions",
	"deep_dive",
	"candidate_questions",
	"closing",
];

const IsoDatetimeSchema = z.string().datetime();

export const SuggestedAnswerSchema = z
	.object({
		answer: z.string().trim().min(1),
		keyPoints: z.array(z.string().trim().min(1)).min(1).max(4).readonly(),
	})
	.readonly();
export type SuggestedAnswer = z.infer<typeof SuggestedAnswerSchema>;

export const InterviewTurnSchema = z
	.discriminatedUnion("speaker", [
		z.object({
			speaker: z.literal("interviewer"),
			id: TurnIdSchema,
			sessionId: SessionIdSchema,
			turnIndex: z.number().int().nonnegative(),
			phase: InterviewPhaseSchema,
			content: z.string().trim().min(1),
			expression: InterviewerExpressionSchema,
			createdAtIso: IsoDatetimeSchema,
			suggestedAnswer: SuggestedAnswerSchema.optional(),
		}),
		z.object({
			speaker: z.literal("candidate"),
			id: TurnIdSchema,
			sessionId: SessionIdSchema,
			turnIndex: z.number().int().nonnegative(),
			phase: InterviewPhaseSchema,
			content: z.string().trim().min(1),
			createdAtIso: IsoDatetimeSchema,
		}),
	])
	.readonly();
export type InterviewTurn = z.infer<typeof InterviewTurnSchema>;

export const InterviewSessionSchema = z
	.discriminatedUnion("kind", [
		z.object({
			kind: z.literal("in_progress"),
			id: SessionIdSchema,
			jobId: JobIdSchema,
			personaId: PersonaIdSchema,
			phase: InterviewPhaseSchema,
			currentExpression: InterviewerExpressionSchema,
			turnCount: z.number().int().nonnegative(),
			maxTurns: z.number().int().positive(),
		}),
		z.object({
			kind: z.literal("completed"),
			id: SessionIdSchema,
			jobId: JobIdSchema,
			personaId: PersonaIdSchema,
			completedAtIso: IsoDatetimeSchema,
			reportId: ReportIdSchema.nullable(),
		}),
	])
	.readonly();
export type InterviewSession = z.infer<typeof InterviewSessionSchema>;

export type InProgressInterviewSession = Extract<
	InterviewSession,
	{ readonly kind: "in_progress" }
>;
export type CompletedInterviewSession = Extract<
	InterviewSession,
	{ readonly kind: "completed" }
>;

export type SessionEvent =
	| {
			readonly kind: "record_turn";
			readonly expression?: InterviewerExpression;
	  }
	| {
			readonly kind: "set_expression";
			readonly expression: InterviewerExpression;
	  }
	| {
			readonly kind: "advance_phase";
			readonly completedAtIso?: string;
	  }
	| {
			readonly kind: "complete";
			readonly completedAtIso: string;
	  }
	| {
			readonly kind: "attach_report";
			readonly reportId: ReportId;
	  };

export type SessionTransitionErrorReason =
	| "session_already_completed"
	| "session_not_completed"
	| "max_turns_reached"
	| "missing_completion_timestamp"
	| "invalid_completion_timestamp"
	| "report_already_attached";

export type SessionTransitionResult =
	| { readonly kind: "ok"; readonly session: InterviewSession }
	| {
			readonly kind: "err";
			readonly reason: SessionTransitionErrorReason;
			readonly message: string;
	  };

export interface CreateInitialSessionInput {
	readonly id: SessionId;
	readonly jobId: JobId;
	readonly personaId: PersonaId;
	readonly maxTurns: number;
	readonly initialExpression?: InterviewerExpression;
}

export function createInitialSession(
	input: CreateInitialSessionInput,
): InProgressInterviewSession {
	const parsed = InterviewSessionSchema.parse({
		kind: "in_progress",
		id: input.id,
		jobId: input.jobId,
		personaId: input.personaId,
		phase: "intro",
		currentExpression: input.initialExpression ?? "neutral",
		turnCount: 0,
		maxTurns: input.maxTurns,
	});
	if (parsed.kind !== "in_progress") {
		throw new Error("Expected in_progress session");
	}
	return parsed;
}

export function getNextPhase(phase: InterviewPhase): InterviewPhase | null {
	switch (phase) {
		case "intro":
			return "core_questions";
		case "core_questions":
			return "deep_dive";
		case "deep_dive":
			return "candidate_questions";
		case "candidate_questions":
			return "closing";
		case "closing":
			return null;
		default: {
			const _exhaustive: never = phase;
			return _exhaustive;
		}
	}
}

function transitionToCompleted(
	session: InProgressInterviewSession,
	completedAtIso: string | undefined,
): SessionTransitionResult {
	if (completedAtIso === undefined) {
		return {
			kind: "err",
			reason: "missing_completion_timestamp",
			message: "Completing a session requires an ISO timestamp.",
		};
	}
	const parsedTimestamp = IsoDatetimeSchema.safeParse(completedAtIso);
	if (!parsedTimestamp.success) {
		return {
			kind: "err",
			reason: "invalid_completion_timestamp",
			message: "Completion timestamp must be a valid ISO datetime string.",
		};
	}
	return {
		kind: "ok",
		session: {
			kind: "completed",
			id: session.id,
			jobId: session.jobId,
			personaId: session.personaId,
			completedAtIso: parsedTimestamp.data,
			reportId: null,
		},
	};
}

function reduceInProgressSession(
	session: InProgressInterviewSession,
	event: SessionEvent,
): SessionTransitionResult {
	switch (event.kind) {
		case "record_turn": {
			if (session.turnCount >= session.maxTurns) {
				return {
					kind: "err",
					reason: "max_turns_reached",
					message: "Session has reached its maximum turn count.",
				};
			}
			return {
				kind: "ok",
				session: {
					...session,
					turnCount: session.turnCount + 1,
					currentExpression: event.expression ?? session.currentExpression,
				},
			};
		}
		case "set_expression":
			return {
				kind: "ok",
				session: {
					...session,
					currentExpression: event.expression,
				},
			};
		case "advance_phase": {
			const nextPhase = getNextPhase(session.phase);
			if (nextPhase === null) {
				return transitionToCompleted(session, event.completedAtIso);
			}
			return {
				kind: "ok",
				session: {
					...session,
					phase: nextPhase,
				},
			};
		}
		case "complete":
			return transitionToCompleted(session, event.completedAtIso);
		case "attach_report":
			return {
				kind: "err",
				reason: "session_not_completed",
				message: "Cannot attach a report before the session is completed.",
			};
		default: {
			const _exhaustive: never = event;
			return _exhaustive;
		}
	}
}

function reduceCompletedSession(
	session: CompletedInterviewSession,
	event: SessionEvent,
): SessionTransitionResult {
	switch (event.kind) {
		case "record_turn":
		case "set_expression":
		case "advance_phase":
		case "complete":
			return {
				kind: "err",
				reason: "session_already_completed",
				message: "Completed sessions cannot accept new interview transitions.",
			};
		case "attach_report": {
			if (session.reportId !== null && session.reportId !== event.reportId) {
				return {
					kind: "err",
					reason: "report_already_attached",
					message: "Session already has a different evaluation report attached.",
				};
			}
			return {
				kind: "ok",
				session: {
					...session,
					reportId: event.reportId,
				},
			};
		}
		default: {
			const _exhaustive: never = event;
			return _exhaustive;
		}
	}
}

export function reduceSession(
	session: InterviewSession,
	event: SessionEvent,
): SessionTransitionResult {
	switch (session.kind) {
		case "in_progress":
			return reduceInProgressSession(session, event);
		case "completed":
			return reduceCompletedSession(session, event);
		default: {
			const _exhaustive: never = session;
			return _exhaustive;
		}
	}
}
