import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { LlmClient } from "../../adapters/llm/client";
import type { SqliteStore } from "../../adapters/store/sqlite-store";
import {
	CriterionScoreSchema,
	EvaluationReportSchema,
	type CriterionScore,
	type EvaluationReport,
} from "../../domain/evaluation";
import { ReportIdSchema, type SessionId } from "../../domain/ids";
import {
	reduceSession,
	type CompletedInterviewSession,
	type InterviewSession,
} from "../../domain/session";
import { sanitizeCitations } from "./citation-guard";

const EvaluationDraftSchema = z
	.object({
		summary: z.string().trim().min(1),
		criteriaScores: z.array(CriterionScoreSchema).nonempty().readonly(),
	})
	.readonly();

export type EvaluateSessionErrorCode =
	| "session_not_found"
	| "job_not_found"
	| "persona_not_found"
	| "session_transition_failed"
	| "invalid_report";

export class EvaluateSessionError extends Error {
	readonly code: EvaluateSessionErrorCode;

	constructor(code: EvaluateSessionErrorCode, message: string) {
		super(message);
		this.name = "EvaluateSessionError";
		this.code = code;
	}
}

export interface EvaluateSessionInput {
	readonly sessionId: SessionId;
	readonly completedAtIso?: string;
}

export interface EvaluateSessionDeps {
	readonly store: SqliteStore;
	readonly llmClient: LlmClient;
}

function transitionToCompleted(
	session: InterviewSession,
	completedAtIso: string,
): CompletedInterviewSession {
	switch (session.kind) {
		case "completed":
			return session;
		case "in_progress": {
			const result = reduceSession(session, {
				kind: "complete",
				completedAtIso,
			});
			if (result.kind !== "ok") {
				throw new EvaluateSessionError(
					"session_transition_failed",
					`Failed to complete session: ${result.reason}`,
				);
			}
			if (result.session.kind !== "completed") {
				throw new EvaluateSessionError(
					"session_transition_failed",
					"Session did not transition to completed state.",
				);
			}
			return result.session;
		}
		default: {
			const _exhaustive: never = session;
			return _exhaustive;
		}
	}
}

function computeOverallScore(criteriaScores: readonly CriterionScore[]): number {
	const total = criteriaScores.reduce((sum, item) => sum + item.score, 0);
	const average = total / criteriaScores.length;
	const rounded = Math.round(average * 10) / 10;
	return Math.min(5, Math.max(1, rounded));
}

export async function evaluateSession(
	input: EvaluateSessionInput,
	deps: EvaluateSessionDeps,
): Promise<EvaluationReport> {
	const existingReport = deps.store.getReportBySessionId(input.sessionId);
	if (existingReport) {
		return existingReport;
	}

	const session = deps.store.getSession(input.sessionId);
	if (!session) {
		throw new EvaluateSessionError(
			"session_not_found",
			`Session ${input.sessionId} not found.`,
		);
	}

	const job = deps.store.getJob(session.jobId);
	if (!job) {
		throw new EvaluateSessionError(
			"job_not_found",
			`Job ${session.jobId} not found.`,
		);
	}

	const persona = deps.store.getPersona(session.personaId);
	if (!persona) {
		throw new EvaluateSessionError(
			"persona_not_found",
			`Persona ${session.personaId} not found.`,
		);
	}

	const turns = deps.store.listTurns(input.sessionId);
	const completedAtIso = input.completedAtIso ?? new Date().toISOString();
	const completedSession = transitionToCompleted(session, completedAtIso);
	if (session.kind === "in_progress") {
		deps.store.updateSession(completedSession);
	}

	const candidateTurns = turns.filter((turn) => turn.speaker === "candidate");
	const requirementsList = job.requirements
		.map((req) => `- [${req.priority}] ${req.id}: ${req.label}`)
		.join("\n");
	const transcript = turns
		.map(
			(turn) =>
				`[${turn.id}] (${turn.speaker}, ${turn.phase}): ${turn.content}`,
		)
		.join("\n");

	const draft = await deps.llmClient.generateStructured({
		schemaName: "EvaluationDraft",
		schema: EvaluationDraftSchema,
		messages: [
			{
				role: "system",
				content:
					"You are a structured interview evaluator. Score each job requirement from 1 to 5, cite only valid candidate turn IDs, and provide concrete rewrite suggestions.",
			},
			{
				role: "user",
				content: [
					`Role: ${job.title} (${job.seniority}) at ${job.company}`,
					`Interviewer Persona: ${persona.displayName} (${persona.roleTitle})`,
					`Requirements:\n${requirementsList}`,
					`Transcript:\n${transcript || "(no turns recorded)"}`,
				].join("\n\n"),
			},
		],
		temperature: 0.2,
	});

	const sanitizedScores: CriterionScore[] = draft.criteriaScores.map((item) => ({
		criterionId: item.criterionId,
		score: item.score,
		strengths: [...item.strengths],
		gaps: [...item.gaps],
		citations: sanitizeCitations(item.citations, candidateTurns),
		rewriteSuggestion: item.rewriteSuggestion,
	}));

	const coveredIds = new Set<string>(
		sanitizedScores.map((item) => item.criterionId),
	);
	for (const req of job.requirements) {
		if (req.priority === "must_have" && !coveredIds.has(req.id)) {
			sanitizedScores.push({
				criterionId: req.id,
				score: 1,
				strengths: [],
				gaps: ["Not enough evidence provided for this must-have requirement."],
				citations: [],
				rewriteSuggestion:
					"Address this must-have requirement directly with concrete examples.",
			});
			coveredIds.add(req.id);
		}
	}

	const [firstScore, ...restScores] = sanitizedScores;
	if (!firstScore) {
		throw new EvaluateSessionError(
			"invalid_report",
			"Evaluation report must contain at least one criterion score.",
		);
	}

	const reportId = ReportIdSchema.parse(randomUUID());
	const report = EvaluationReportSchema.parse({
		id: reportId,
		sessionId: completedSession.id,
		jobId: job.id,
		personaId: persona.id,
		overallScore: computeOverallScore(sanitizedScores),
		summary: draft.summary,
		criteriaScores: [firstScore, ...restScores],
		createdAtIso: new Date().toISOString(),
	});

	deps.store.saveReport(report);

	const attachedResult = reduceSession(completedSession, {
		kind: "attach_report",
		reportId: report.id,
	});
	if (attachedResult.kind !== "ok") {
		throw new EvaluateSessionError(
			"session_transition_failed",
			`Failed to attach report to session: ${attachedResult.reason}`,
		);
	}
	deps.store.updateSession(attachedResult.session);

	return report;
}
