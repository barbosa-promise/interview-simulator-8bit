import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { LlmClient } from "../../adapters/llm/client";
import {
	CriterionScoreSchema,
	EvaluationReportSchema,
	type CriterionScore,
	type EvaluationReport,
} from "../../domain/evaluation";
import { ReportIdSchema } from "../../domain/ids";
import type { JobPosting } from "../../domain/job";
import type { InterviewerPersona } from "../../domain/persona";
import {
	reduceSession,
	type CompletedInterviewSession,
	type InterviewSession,
	type InterviewTurn,
} from "../../domain/session";
import { sanitizeCitations } from "./citation-guard";
import { EvaluateSessionError } from "./evaluate-session";

const EvaluationDraftSchema = z
	.object({
		summary: z.string().trim().min(1),
		criteriaScores: z.array(CriterionScoreSchema).nonempty().readonly(),
	})
	.readonly();

export interface StatelessEvaluateInput {
	readonly job: JobPosting;
	readonly persona: InterviewerPersona;
	readonly session: InterviewSession;
	readonly turns: readonly InterviewTurn[];
	readonly completedAtIso?: string;
}

export interface StatelessEvaluateDeps {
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
			switch (result.kind) {
				case "ok":
					switch (result.session.kind) {
						case "completed":
							return result.session;
						case "in_progress":
							throw new EvaluateSessionError(
								"session_transition_failed",
								"Session did not transition to completed state.",
							);
						default: {
							const _exhaustiveSession: never = result.session;
							return _exhaustiveSession;
						}
					}
				case "err":
					throw new EvaluateSessionError(
						"session_transition_failed",
						`Failed to complete session: ${result.reason}`,
					);
				default: {
					const _exhaustiveResult: never = result;
					return _exhaustiveResult;
				}
			}
		}
		default: {
			const _exhaustive: never = session;
			return _exhaustive;
		}
	}
}

function computeOverallScore(
	criteriaScores: readonly CriterionScore[],
): number {
	const total = criteriaScores.reduce((sum, item) => sum + item.score, 0);
	const average = total / criteriaScores.length;
	const rounded = Math.round(average * 10) / 10;
	return Math.min(5, Math.max(1, rounded));
}

export async function runStatelessEvaluation(
	input: StatelessEvaluateInput,
	deps: StatelessEvaluateDeps,
): Promise<EvaluationReport> {
	const { job, persona, session, turns } = input;
	const completedAtIso = input.completedAtIso ?? new Date().toISOString();
	const completedSession = transitionToCompleted(session, completedAtIso);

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
	return EvaluationReportSchema.parse({
		id: reportId,
		sessionId: completedSession.id,
		jobId: job.id,
		personaId: persona.id,
		overallScore: computeOverallScore(sanitizedScores),
		summary: draft.summary,
		criteriaScores: [firstScore, ...restScores],
		createdAtIso: new Date().toISOString(),
	});
}
