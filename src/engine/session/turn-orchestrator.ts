import { randomUUID } from "node:crypto";
import type { LlmClient } from "../../adapters/llm/client";
import type { SqliteStore } from "../../adapters/store/sqlite-store";
import { parseTurnId, type SessionId } from "../../domain/ids";
import type { InterviewerExpression } from "../../domain/persona";
import {
	INTERVIEW_PHASE_ORDER,
	InterviewTurnSchema,
	reduceSession,
	type InProgressInterviewSession,
	type InterviewPhase,
	type InterviewSession,
	type InterviewTurn,
} from "../../domain/session";
import { parseExpressionTag } from "./expression-parser";
import { buildTurnMessages } from "./prompt-builder";

export type TurnOrchestratorErrorCode =
	| "session_not_found"
	| "session_completed"
	| "job_not_found"
	| "persona_not_found"
	| "max_turns_reached"
	| "invalid_transition";

export class TurnOrchestratorError extends Error {
	readonly code: TurnOrchestratorErrorCode;

	constructor(code: TurnOrchestratorErrorCode, message: string) {
		super(message);
		this.name = "TurnOrchestratorError";
		this.code = code;
	}
}

export interface OrchestrateTurnInput {
	readonly sessionId: SessionId;
	readonly clientTurnId: string;
	readonly candidateMessage: string;
}

export interface OrchestrateTurnDeps {
	readonly store: SqliteStore;
	readonly llmClient: LlmClient;
	readonly onToken?: (token: string) => void;
	readonly onExpression?: (expression: InterviewerExpression) => void;
	readonly onPhase?: (phase: InterviewPhase) => void;
}

export interface OrchestrateTurnResult {
	readonly session: InterviewSession;
	readonly interviewerTurn: InterviewTurn;
	readonly idempotent: boolean;
}

function shouldAdvancePhase(
	currentPhase: InterviewPhase,
	turnCount: number,
	maxTurns: number,
): boolean {
	if (currentPhase === "closing") {
		return false;
	}
	const currentIndex = INTERVIEW_PHASE_ORDER.indexOf(currentPhase);
	const targetIndex = Math.min(
		INTERVIEW_PHASE_ORDER.length - 1,
		Math.floor((turnCount * INTERVIEW_PHASE_ORDER.length) / maxTurns),
	);
	return targetIndex > currentIndex;
}

function applyTransition(
	session: InterviewSession,
	event: Parameters<typeof reduceSession>[1],
): InterviewSession {
	const result = reduceSession(session, event);
	switch (result.kind) {
		case "ok":
			return result.session;
		case "err":
			throw new TurnOrchestratorError("invalid_transition", result.message);
		default: {
			const _exhaustive: never = result;
			return _exhaustive;
		}
	}
}

export async function orchestrateTurn(
	input: OrchestrateTurnInput,
	deps: OrchestrateTurnDeps,
): Promise<OrchestrateTurnResult> {
	const { sessionId, clientTurnId, candidateMessage } = input;
	const { store, llmClient, onToken, onExpression, onPhase } = deps;

	const existingTurn = store.findTurnByClientTurnId(sessionId, clientTurnId);
	const currentSession = store.getSession(sessionId);
	if (currentSession === null) {
		throw new TurnOrchestratorError(
			"session_not_found",
			`Session not found: ${sessionId}`,
		);
	}

	if (existingTurn !== null) {
		return {
			session: currentSession,
			interviewerTurn: existingTurn,
			idempotent: true,
		};
	}

	if (currentSession.kind === "completed") {
		throw new TurnOrchestratorError(
			"session_completed",
			"Cannot submit a turn to a completed session.",
		);
	}

	if (currentSession.turnCount >= currentSession.maxTurns) {
		throw new TurnOrchestratorError(
			"max_turns_reached",
			"Session has reached its maximum turn count.",
		);
	}

	const job = store.getJob(currentSession.jobId);
	if (job === null) {
		throw new TurnOrchestratorError(
			"job_not_found",
			`Job not found: ${currentSession.jobId}`,
		);
	}

	const persona = store.getPersona(currentSession.personaId);
	if (persona === null) {
		throw new TurnOrchestratorError(
			"persona_not_found",
			`Persona not found: ${currentSession.personaId}`,
		);
	}

	const existingTurns = store.listTurns(sessionId);
	const nowIso = new Date().toISOString();

	const candidateTurn = InterviewTurnSchema.parse({
		speaker: "candidate",
		id: parseTurnId(`turn_${randomUUID()}`),
		sessionId,
		turnIndex: existingTurns.length,
		phase: currentSession.phase,
		content: candidateMessage,
		createdAtIso: nowIso,
	});
	store.appendTurn(candidateTurn);

	const allTurns = [...existingTurns, candidateTurn];
	const messages = buildTurnMessages({
		job,
		persona,
		session: currentSession,
		turns: allTurns,
	});

	let rawResponse = "";
	for await (const chunk of llmClient.streamTurn({ messages })) {
		rawResponse += chunk;
		onToken?.(chunk);
	}

	const { cleanText, expression } = parseExpressionTag(rawResponse);
	const finalContent = cleanText.length > 0 ? cleanText : "...";
	onExpression?.(expression);

	let nextSession: InterviewSession = applyTransition(currentSession, {
		kind: "record_turn",
		expression,
	});

	if (
		nextSession.kind === "in_progress" &&
		nextSession.turnCount >= nextSession.maxTurns
	) {
		nextSession = applyTransition(nextSession, {
			kind: "complete",
			completedAtIso: new Date().toISOString(),
		});
	} else if (
		nextSession.kind === "in_progress" &&
		shouldAdvancePhase(
			nextSession.phase,
			nextSession.turnCount,
			nextSession.maxTurns,
		)
	) {
		const previousPhase = nextSession.phase;
		nextSession = applyTransition(nextSession, { kind: "advance_phase" });
		if (
			nextSession.kind === "in_progress" &&
			nextSession.phase !== previousPhase
		) {
			onPhase?.(nextSession.phase);
		}
	}

	const interviewerPhase: InterviewPhase =
		nextSession.kind === "in_progress"
			? nextSession.phase
			: (currentSession as InProgressInterviewSession).phase;

	const interviewerTurn = InterviewTurnSchema.parse({
		speaker: "interviewer",
		id: parseTurnId(`turn_${randomUUID()}`),
		sessionId,
		turnIndex: allTurns.length,
		phase: interviewerPhase,
		content: finalContent,
		expression,
		createdAtIso: new Date().toISOString(),
	});

	store.appendTurn(interviewerTurn, clientTurnId);
	store.updateSession(nextSession);

	return {
		session: nextSession,
		interviewerTurn,
		idempotent: false,
	};
}
