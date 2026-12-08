import { z } from "zod";
import {
	CriterionIdSchema,
	JobIdSchema,
	PersonaIdSchema,
	ReportIdSchema,
	SessionIdSchema,
	TurnIdSchema,
} from "./ids";

export const EvidenceCitationSchema = z
	.object({
		turnId: TurnIdSchema,
		quote: z.string().trim().min(1),
	})
	.readonly();
export type EvidenceCitation = z.infer<typeof EvidenceCitationSchema>;

export const CriterionScoreSchema = z
	.object({
		criterionId: CriterionIdSchema,
		score: z.number().int().min(1).max(5),
		strengths: z.array(z.string().trim().min(1)).readonly(),
		gaps: z.array(z.string().trim().min(1)).readonly(),
		citations: z.array(EvidenceCitationSchema).readonly(),
		rewriteSuggestion: z.string().trim().min(1),
	})
	.readonly();
export type CriterionScore = z.infer<typeof CriterionScoreSchema>;

export const EvaluationReportSchema = z
	.object({
		id: ReportIdSchema,
		sessionId: SessionIdSchema,
		jobId: JobIdSchema,
		personaId: PersonaIdSchema,
		overallScore: z.number().min(1).max(5),
		summary: z.string().trim().min(1),
		criteriaScores: z.array(CriterionScoreSchema).nonempty().readonly(),
		createdAtIso: z.string().datetime(),
	})
	.readonly();
export type EvaluationReport = z.infer<typeof EvaluationReportSchema>;
