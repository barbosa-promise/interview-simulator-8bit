import type { EvaluationReport } from "../../domain/evaluation";
import { parseJobId, parsePersonaId } from "../../domain/ids";
import {
	JobPostingSchema,
	JobRequirementSchema,
	type JobPosting,
	type JobRequirement,
} from "../../domain/job";
import {
	InterviewerPersonaSchema,
	type InterviewLanguage,
	type InterviewerPersona,
} from "../../domain/persona";

export const WEAK_POINT_MAX_SCORE = 3;
export const WEAK_POINTS_DRILL_MAX_TURNS = 4;

export interface WeakCriterionTarget {
	readonly requirement: JobRequirement;
	readonly score: number;
	readonly gaps: readonly string[];
}

export type WeakPointsDrillPlanResult =
	| {
			readonly kind: "ready";
			readonly job: JobPosting;
			readonly persona: InterviewerPersona;
			readonly maxTurns: number;
			readonly targets: readonly WeakCriterionTarget[];
	  }
	| {
			readonly kind: "no_weak_points";
	  };

export interface BuildWeakPointsDrillInput {
	readonly job: JobPosting;
	readonly persona: InterviewerPersona;
	readonly report: EvaluationReport;
}

interface IndexedWeakCriterion {
	readonly requirement: JobRequirement;
	readonly score: number;
	readonly gaps: readonly string[];
	readonly order: number;
}

export function extractWeakCriteria(
	job: JobPosting,
	report: EvaluationReport,
): readonly WeakCriterionTarget[] {
	const requirementById = new Map<string, JobRequirement>(
		job.requirements.map((req) => [req.id, req]),
	);

	const deduped = new Map<string, IndexedWeakCriterion>();

	report.criteriaScores.forEach((criterion, index) => {
		if (criterion.score > WEAK_POINT_MAX_SCORE) {
			return;
		}

		const existing = deduped.get(criterion.criterionId);
		if (existing !== undefined && existing.score <= criterion.score) {
			return;
		}

		const requirement =
			requirementById.get(criterion.criterionId) ??
			JobRequirementSchema.parse({
				id: criterion.criterionId,
				label: criterion.criterionId,
				category: "technical",
				priority: "must_have",
			});

		deduped.set(criterion.criterionId, {
			requirement,
			score: criterion.score,
			gaps: [...criterion.gaps],
			order: existing?.order ?? index,
		});
	});

	return Array.from(deduped.values())
		.sort((a, b) => a.score - b.score || a.order - b.order)
		.map(({ requirement, score, gaps }) => ({
			requirement,
			score,
			gaps,
		}));
}

function buildDrillOpeningQuestion(
	language: InterviewLanguage,
	primaryTarget: WeakCriterionTarget,
): string {
	const topGap = primaryTarget.gaps[0]?.replace(/[.!?]+$/, "");
	switch (language) {
		case "pt-BR":
			if (topGap !== undefined && topGap.length > 0) {
				return `Vamos fazer um treino focado em 4 turnos nos seus pontos de melhoria, começando por "${primaryTarget.requirement.label}". Na avaliação anterior, surgiu o seguinte gap: ${topGap}. Pode trazer um exemplo concreto de como você lidou com isso na prática, com decisões e resultados mensuráveis?`;
			}
			return `Vamos fazer um treino focado em 4 turnos nos seus pontos de melhoria, começando por "${primaryTarget.requirement.label}". Pode compartilhar um exemplo concreto e aprofundado da sua experiência prática nesse tema, destacando trade-offs e impacto?`;
		case "en-US":
			if (topGap !== undefined && topGap.length > 0) {
				return `Let's run a focused 4-turn drill on your improvement areas, starting with "${primaryTarget.requirement.label}". In the previous evaluation, this gap stood out: ${topGap}. Can you walk me through a concrete example from your hands-on experience, including key trade-offs and measurable outcomes?`;
			}
			return `Let's run a focused 4-turn drill on your improvement areas, starting with "${primaryTarget.requirement.label}". Can you walk me through a concrete, hands-on example from your experience, highlighting key trade-offs and measurable impact?`;
		default: {
			const _exhaustive: never = language;
			return _exhaustive;
		}
	}
}

function buildDrillProbingRules(
	targets: readonly WeakCriterionTarget[],
): readonly [string, ...string[]] {
	const labelsList = targets.map((t) => t.requirement.label).join(", ");
	const pacingRule = `This is a focused ${WEAK_POINTS_DRILL_MAX_TURNS}-turn weak-points drill. Keep every question strictly scoped to these weak criteria: ${labelsList}.`;

	const targetRules = targets.map((target) => {
		const topGaps = target.gaps.slice(0, 2);
		if (topGaps.length > 0) {
			return `Probe "${target.requirement.label}" (previous score ${target.score}/5) directly on these gaps: ${topGaps.join("; ")}.`;
		}
		return `Probe "${target.requirement.label}" (previous score ${target.score}/5) for concrete, hands-on examples, trade-offs, and measurable impact.`;
	});

	return [pacingRule, ...targetRules];
}

export function buildWeakPointsDrillConfig(
	input: BuildWeakPointsDrillInput,
): WeakPointsDrillPlanResult {
	const targets = extractWeakCriteria(input.job, input.report);
	const [firstTarget, ...restTargets] = targets;
	if (firstTarget === undefined) {
		return { kind: "no_weak_points" };
	}

	const focusedJob = JobPostingSchema.parse({
		id: parseJobId(`job_drill_${crypto.randomUUID()}`),
		source: input.job.source,
		title: input.job.title,
		company: input.job.company,
		seniority: input.job.seniority,
		rawText: input.job.rawText,
		requirements: [
			firstTarget.requirement,
			...restTargets.map((target) => target.requirement),
		],
	});

	const focusedPersona = InterviewerPersonaSchema.parse({
		id: parsePersonaId(`persona_drill_${crypto.randomUUID()}`),
		jobId: focusedJob.id,
		displayName: input.persona.displayName,
		roleTitle: input.persona.roleTitle,
		traits: input.persona.traits,
		appearance: input.persona.appearance,
		communicationStyle: input.persona.communicationStyle,
		backgroundSummary: input.persona.backgroundSummary,
		focusCriteria: [
			firstTarget.requirement.id,
			...restTargets.map((target) => target.requirement.id),
		],
		openingQuestion: buildDrillOpeningQuestion(
			input.persona.traits.language,
			firstTarget,
		),
		probingRules: buildDrillProbingRules(targets),
	});

	return {
		kind: "ready",
		job: focusedJob,
		persona: focusedPersona,
		maxTurns: WEAK_POINTS_DRILL_MAX_TURNS,
		targets,
	};
}
