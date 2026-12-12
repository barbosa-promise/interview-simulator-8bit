import { describe, expect, it } from "vitest";
import { EvaluationReportSchema, type EvaluationReport } from "@/domain/evaluation";
import {
	parseCriterionId,
	parseJobId,
	parsePersonaId,
	parseReportId,
	parseSessionId,
} from "@/domain/ids";
import { JobPostingSchema, type JobPosting } from "@/domain/job";
import {
	InterviewerPersonaSchema,
	type InterviewerPersona,
} from "@/domain/persona";
import { createInitialSession } from "@/domain/session";
import { buildTurnMessages } from "@/engine/session/prompt-builder";
import {
	WEAK_POINTS_DRILL_MAX_TURNS,
	buildWeakPointsDrillConfig,
	extractWeakCriteria,
} from "@/engine/session/weak-points-drill";

function buildFixtureJob(): JobPosting {
	return JobPostingSchema.parse({
		id: parseJobId("job_main_1"),
		source: { kind: "manual" },
		title: "Senior Backend Engineer",
		company: "Retro Corp",
		seniority: "senior",
		rawText: "Build distributed APIs, observability, and SQL systems.",
		requirements: [
			{
				id: parseCriterionId("req_ts"),
				label: "TypeScript Architecture",
				category: "technical",
				priority: "must_have",
			},
			{
				id: parseCriterionId("req_sql"),
				label: "PostgreSQL Query Tuning",
				category: "technical",
				priority: "must_have",
			},
			{
				id: parseCriterionId("req_obs"),
				label: "Observability & Incident Response",
				category: "domain",
				priority: "must_have",
			},
			{
				id: parseCriterionId("req_lead"),
				label: "Technical Leadership",
				category: "leadership",
				priority: "nice_to_have",
			},
		],
	});
}

function buildFixturePersona(
	job: JobPosting,
	language: "pt-BR" | "en-US" = "pt-BR",
): InterviewerPersona {
	return InterviewerPersonaSchema.parse({
		id: parsePersonaId("persona_main_1"),
		jobId: job.id,
		displayName: "Carlos Mendes",
		roleTitle: "Principal Engineer",
		traits: {
			focus: "technical",
			careerStage: "veteran",
			rigor: "challenging",
			depth: "hands_on",
			humorStyle: "dry_professional",
			language,
		},
		appearance: {
			hairVariant: "silver_temples",
			deskProp: "mug_and_notepad",
			lightingPalette: "dramatic_lamp",
		},
		communicationStyle: "Direto, técnico e focado em trade-offs.",
		backgroundSummary: "15 anos escalando backends críticos.",
		focusCriteria: job.requirements.map((req) => req.id) as [
			(typeof job.requirements)[number]["id"],
			...(typeof job.requirements)[number]["id"][],
		],
		openingQuestion: "Me conte sobre o sistema mais complexo que você já manteve.",
		probingRules: ["Sempre pedir métricas de latência e custo."],
	});
}

function buildReport(
	job: JobPosting,
	persona: InterviewerPersona,
	criteriaScores: EvaluationReport["criteriaScores"],
): EvaluationReport {
	return EvaluationReportSchema.parse({
		id: parseReportId("report_1"),
		sessionId: parseSessionId("sess_1"),
		jobId: job.id,
		personaId: persona.id,
		overallScore: 3.1,
		summary: "Bom domínio de arquitetura, mas precisa aprofundar tuning de banco e incidentes.",
		criteriaScores,
		createdAtIso: "2026-01-01T00:00:00.000Z",
	});
}

describe("weak-points-drill", () => {
	it("filters only criteria with score <= 3, sorts weakest first, and sets maxTurns to 4", () => {
		const job = buildFixtureJob();
		const persona = buildFixturePersona(job, "pt-BR");
		const report = buildReport(job, persona, [
			{
				criterionId: parseCriterionId("req_ts"),
				score: 5,
				strengths: ["Domínio sólido de tipagem."],
				gaps: [],
				citations: [],
				rewriteSuggestion: "Mantenha esse nível.",
			},
			{
				criterionId: parseCriterionId("req_obs"),
				score: 3,
				strengths: ["Citou logs estruturados."],
				gaps: ["Não explicou SLOs nem alertas acionáveis."],
				citations: [],
				rewriteSuggestion: "Traga métricas de MTTR e SLO.",
			},
			{
				criterionId: parseCriterionId("req_lead"),
				score: 4,
				strengths: ["Boa coordenação com time."],
				gaps: [],
				citations: [],
				rewriteSuggestion: "Detalhe mentorias.",
			},
			{
				criterionId: parseCriterionId("req_sql"),
				score: 2,
				strengths: ["Conhece índices básicos."],
				gaps: [
					"Não mencionou leitura de EXPLAIN ANALYZE.",
					"Faltou estratégia de particionamento.",
				],
				citations: [],
				rewriteSuggestion: "Explique plano de execução e redução de p99.",
			},
		]);

		const plan = buildWeakPointsDrillConfig({ job, persona, report });
		expect(plan.kind).toBe("ready");
		if (plan.kind !== "ready") {
			return;
		}

		expect(plan.maxTurns).toBe(WEAK_POINTS_DRILL_MAX_TURNS);
		expect(plan.maxTurns).toBe(4);
		expect(plan.targets.map((t) => t.requirement.id)).toEqual([
			parseCriterionId("req_sql"),
			parseCriterionId("req_obs"),
		]);
		expect(plan.job.requirements.map((req) => req.id)).toEqual([
			parseCriterionId("req_sql"),
			parseCriterionId("req_obs"),
		]);
		expect(plan.job.id).not.toBe(job.id);
		expect(plan.persona.id).not.toBe(persona.id);
		expect(plan.persona.jobId).toBe(plan.job.id);

		expect(plan.persona.displayName).toBe(persona.displayName);
		expect(plan.persona.roleTitle).toBe(persona.roleTitle);
		expect(plan.persona.traits).toEqual(persona.traits);
		expect(plan.persona.appearance).toEqual(persona.appearance);
		expect(plan.persona.communicationStyle).toBe(persona.communicationStyle);
		expect(plan.persona.backgroundSummary).toBe(persona.backgroundSummary);

		expect(plan.persona.focusCriteria).toEqual([
			parseCriterionId("req_sql"),
			parseCriterionId("req_obs"),
		]);
		expect(plan.persona.openingQuestion).toContain("PostgreSQL Query Tuning");
		expect(plan.persona.openingQuestion).toContain(
			"Não mencionou leitura de EXPLAIN ANALYZE.",
		);
		expect(plan.persona.openingQuestion).not.toContain("..");
		expect(plan.persona.probingRules.join("\n")).toContain(
			"Não mencionou leitura de EXPLAIN ANALYZE.",
		);
		expect(plan.persona.probingRules.join("\n")).toContain(
			"Não explicou SLOs nem alertas acionáveis.",
		);
		expect(plan.persona.probingRules.join("\n")).not.toContain(
			"TypeScript Architecture",
		);
		expect(plan.persona.probingRules.join("\n")).not.toContain(
			"Technical Leadership",
		);
	});

	it("returns no_weak_points when all criteria score >= 4", () => {
		const job = buildFixtureJob();
		const persona = buildFixturePersona(job, "en-US");
		const report = buildReport(job, persona, [
			{
				criterionId: parseCriterionId("req_ts"),
				score: 5,
				strengths: ["Excellent"],
				gaps: [],
				citations: [],
				rewriteSuggestion: "Keep going.",
			},
			{
				criterionId: parseCriterionId("req_sql"),
				score: 4,
				strengths: ["Strong indexing strategy."],
				gaps: [],
				citations: [],
				rewriteSuggestion: "Share more benchmarks.",
			},
		]);

		const plan = buildWeakPointsDrillConfig({ job, persona, report });
		expect(plan).toEqual({ kind: "no_weak_points" });
	});

	it("deduplicates duplicate criterion IDs keeping the lowest score and creates a fallback requirement when missing from job", () => {
		const job = buildFixtureJob();
		const persona = buildFixturePersona(job, "en-US");
		const report = buildReport(job, persona, [
			{
				criterionId: parseCriterionId("req_unknown_sec"),
				score: 3,
				strengths: [],
				gaps: ["Missing threat modeling details."],
				citations: [],
				rewriteSuggestion: "Cover OWASP mitigations.",
			},
			{
				criterionId: parseCriterionId("req_unknown_sec"),
				score: 1,
				strengths: [],
				gaps: ["No authentication or authorization design provided."],
				citations: [],
				rewriteSuggestion: "Detail RBAC and token validation.",
			},
			{
				criterionId: parseCriterionId("req_sql"),
				score: 3,
				strengths: [],
				gaps: ["Weak deadlock handling."],
				citations: [],
				rewriteSuggestion: "Explain retry semantics.",
			},
		]);

		const targets = extractWeakCriteria(job, report);
		expect(targets).toHaveLength(2);
		expect(targets[0]).toEqual({
			requirement: {
				id: parseCriterionId("req_unknown_sec"),
				label: "req_unknown_sec",
				category: "technical",
				priority: "must_have",
			},
			score: 1,
			gaps: ["No authentication or authorization design provided."],
		});
		expect(targets[1]?.requirement.id).toBe(parseCriterionId("req_sql"));

		const plan = buildWeakPointsDrillConfig({ job, persona, report });
		expect(plan.kind).toBe("ready");
		if (plan.kind === "ready") {
			expect(plan.persona.openingQuestion).toContain("4-turn drill");
			expect(plan.persona.openingQuestion).toContain(
				"No authentication or authorization design provided.",
			);
			expect(plan.persona.openingQuestion).not.toContain("..");
		}
	});

	it("includes filtered weak criteria in buildTurnMessages system prompt", () => {
		const job = buildFixtureJob();
		const persona = buildFixturePersona(job, "en-US");
		const report = buildReport(job, persona, [
			{
				criterionId: parseCriterionId("req_ts"),
				score: 5,
				strengths: ["Great"],
				gaps: [],
				citations: [],
				rewriteSuggestion: "None.",
			},
			{
				criterionId: parseCriterionId("req_sql"),
				score: 2,
				strengths: [],
				gaps: ["No query plan analysis."],
				citations: [],
				rewriteSuggestion: "Use EXPLAIN ANALYZE.",
			},
		]);

		const plan = buildWeakPointsDrillConfig({ job, persona, report });
		expect(plan.kind).toBe("ready");
		if (plan.kind !== "ready") {
			return;
		}

		const drillSession = createInitialSession({
			id: parseSessionId("sess_drill_1"),
			jobId: plan.job.id,
			personaId: plan.persona.id,
			maxTurns: plan.maxTurns,
		});

		const messages = buildTurnMessages({
			job: plan.job,
			persona: plan.persona,
			session: drillSession,
			turns: [],
		});

		const systemMessage = messages[0];
		expect(systemMessage?.role).toBe("system");
		expect(systemMessage?.content).toContain("Focus criteria:");
		expect(systemMessage?.content).toContain("PostgreSQL Query Tuning");
		expect(systemMessage?.content).not.toContain("TypeScript Architecture");
		expect(systemMessage?.content).toContain("Turn 1 of 4.");
	});
});
