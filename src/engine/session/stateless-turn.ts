import { randomUUID } from "node:crypto";
import type { LlmClient } from "../../adapters/llm/client";
import { parseTurnId } from "../../domain/ids";
import type { JobPosting } from "../../domain/job";
import type {
	InterviewerExpression,
	InterviewerPersona,
} from "../../domain/persona";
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
import { TurnOrchestratorError } from "./turn-orchestrator";

export interface StatelessTurnInput {
	readonly job: JobPosting;
	readonly persona: InterviewerPersona;
	readonly session: InterviewSession;
	readonly turns: readonly InterviewTurn[];
	readonly clientTurnId: string;
	readonly candidateMessage: string;
}

export interface StatelessTurnDeps {
	readonly llmClient: LlmClient;
	readonly onToken?: (token: string) => void;
	readonly onExpression?: (expression: InterviewerExpression) => void;
	readonly onPhase?: (phase: InterviewPhase) => void;
}

export interface StatelessTurnResult {
	readonly session: InterviewSession;
	readonly candidateTurn: InterviewTurn;
	readonly interviewerTurn: InterviewTurn;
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

function requireInProgressSession(
	session: InterviewSession,
): InProgressInterviewSession {
	switch (session.kind) {
		case "in_progress":
			return session;
		case "completed":
			throw new TurnOrchestratorError(
				"session_completed",
				"Cannot submit a turn to a completed session.",
			);
		default: {
			const _exhaustive: never = session;
			return _exhaustive;
		}
	}
}

function resolveInterviewerPhase(
	nextSession: InterviewSession,
	fallbackPhase: InterviewPhase,
): InterviewPhase {
	switch (nextSession.kind) {
		case "in_progress":
			return nextSession.phase;
		case "completed":
			return fallbackPhase;
		default: {
			const _exhaustive: never = nextSession;
			return _exhaustive;
		}
	}
}

export async function runStatelessTurn(
	input: StatelessTurnInput,
	deps: StatelessTurnDeps,
): Promise<StatelessTurnResult> {
	const { job, persona, session, turns, candidateMessage } = input;
	const { llmClient, onToken, onExpression, onPhase } = deps;

	const currentSession = requireInProgressSession(session);

	if (currentSession.turnCount >= currentSession.maxTurns) {
		throw new TurnOrchestratorError(
			"max_turns_reached",
			"Session has reached its maximum turn count.",
		);
	}

	const candidateTurn = InterviewTurnSchema.parse({
		speaker: "candidate",
		id: parseTurnId(`turn_${randomUUID()}`),
		sessionId: currentSession.id,
		turnIndex: turns.length,
		phase: currentSession.phase,
		content: candidateMessage,
		createdAtIso: new Date().toISOString(),
	});

	const allTurns = [...turns, candidateTurn];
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

	const interviewerPhase = resolveInterviewerPhase(
		nextSession,
		currentSession.phase,
	);

	const interviewerTurn = InterviewTurnSchema.parse({
		speaker: "interviewer",
		id: parseTurnId(`turn_${randomUUID()}`),
		sessionId: currentSession.id,
		turnIndex: allTurns.length,
		phase: interviewerPhase,
		content: finalContent,
		expression,
		createdAtIso: new Date().toISOString(),
	});

	return {
		session: nextSession,
		candidateTurn,
		interviewerTurn,
	};
}
