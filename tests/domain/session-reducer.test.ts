import { describe, expect, it } from "vitest";
import {
	EvaluationReportSchema,
	IngestJobOutcomeSchema,
	InterviewerPersonaSchema,
	JobPostingSchema,
	createInitialSession,
	parseCriterionId,
	parseJobId,
	parsePersonaId,
	parseReportId,
	parseSessionId,
	parseTurnId,
	reduceSession,
	type InterviewPhase,
	type InterviewSession,
} from "@/domain";

const VALID_JOB_INPUT = {
	id: "job-101",
	source: {
		kind: "greenhouse" as const,
		boardToken: "acme",
		externalId: "4201",
		url: "https://boards.greenhouse.io/acme/jobs/4201",
	},
	title: "Senior TypeScript Engineer",
	company: "Acme Corp",
	seniority: "senior" as const,
	rawText: "We are looking for a Senior TypeScript Engineer with distributed systems experience.",
	requirements: [
		{
			id: "crit-ts",
			label: "TypeScript and strict domain modeling",
			category: "technical" as const,
			priority: "must_have" as const,
		},
	],
};

function makeInitialSession(maxTurns = 8) {
	return createInitialSession({
		id: parseSessionId("sess-1"),
		jobId: parseJobId("job-101"),
		personaId: parsePersonaId("pers-1"),
		maxTurns,
	});
}

describe("domain Zod boundary validation", () => {
	it("accepts valid branded IDs and rejects empty or unsafe values", () => {
		expect(parseJobId("job-101")).toBe("job-101");
		expect(parseTurnId("turn:01.a")).toBe("turn:01.a");
		expect(() => parseJobId("")).toThrow();
		expect(() => parseJobId("   ")).toThrow();
		expect(() => parseJobId("../etc/passwd")).toThrow();
	});

	it("validates JobPosting with non-empty requirements and rejects empty requirements", () => {
		const valid = JobPostingSchema.safeParse(VALID_JOB_INPUT);
		expect(valid.success).toBe(true);
		if (valid.success) {
			expect(valid.data.requirements[0].id).toBe("crit-ts");
		}

		const invalid = JobPostingSchema.safeParse({
			...VALID_JOB_INPUT,
			requirements: [],
		});
		expect(invalid.success).toBe(false);
	});

	it("validates all IngestJobOutcome variants and rejects unknown fallback reasons", () => {
		const okOutcome = IngestJobOutcomeSchema.safeParse({
			kind: "ok",
			job: VALID_JOB_INPUT,
		});
		expect(okOutcome.success).toBe(true);

		const reasons = [
			"linkedin_unsupported",
			"linkedin_blocked",
			"unsupported_url",
			"ats_fetch_failed",
			"ats_parse_failed",
		] as const;

		for (const reason of reasons) {
			const fallback = IngestJobOutcomeSchema.safeParse({
				kind: "manual_paste_required",
				reason,
				message: "Cole o descritivo completo da vaga para continuar.",
			});
			expect(fallback.success).toBe(true);
		}

		const unknownReason = IngestJobOutcomeSchema.safeParse({
			kind: "manual_paste_required",
			reason: "captcha_blocked",
			message: "Blocked",
		});
		expect(unknownReason.success).toBe(false);
	});

	it("validates InterviewerPersona non-empty focusCriteria and probingRules", () => {
		const validPersona = InterviewerPersonaSchema.safeParse({
			id: "pers-1",
			jobId: "job-101",
			displayName: "Carlos Mendes",
			roleTitle: "Gerente Regional de Engenharia",
			traits: {
				focus: "balanced",
				careerStage: "mid_career",
				rigor: "standard",
				depth: "hands_on",
				humorStyle: "office_awkward",
				language: "pt-BR",
			},
			appearance: {
				hairVariant: "classic_swept",
				deskProp: "top_boss_mug",
				lightingPalette: "fluorescent_classic",
			},
			communicationStyle: "Entusiasmado e constrangedor, mas atento aos requisitos.",
			backgroundSummary: "Lidera times de produto ha oito anos.",
			focusCriteria: ["crit-ts"],
			openingQuestion: "Bem-vindo! Antes de tudo, qual projeto mais deu orgulho?",
			probingRules: ["Pedir metricas reais apos respostas genericas."],
		});
		expect(validPersona.success).toBe(true);

		const missingCriteria = InterviewerPersonaSchema.safeParse({
			id: "pers-1",
			jobId: "job-101",
			displayName: "Carlos Mendes",
			roleTitle: "Gerente Regional",
			traits: {
				focus: "balanced",
				careerStage: "mid_career",
				rigor: "standard",
				depth: "hands_on",
				humorStyle: "office_awkward",
				language: "pt-BR",
			},
			appearance: {
				hairVariant: "classic_swept",
				deskProp: "top_boss_mug",
				lightingPalette: "fluorescent_classic",
			},
			communicationStyle: "Direto",
			backgroundSummary: "Resumo",
			focusCriteria: [],
			openingQuestion: "Oi",
			probingRules: ["Regra 1"],
		});
		expect(missingCriteria.success).toBe(false);
	});

	it("validates EvaluationReport bounds and non-empty criteriaScores", () => {
		const validReport = EvaluationReportSchema.safeParse({
			id: parseReportId("rep-1"),
			sessionId: parseSessionId("sess-1"),
			jobId: parseJobId("job-101"),
			personaId: parsePersonaId("pers-1"),
			overallScore: 4.5,
			summary: "Boa profundidade tecnica e clareza nos trade-offs.",
			criteriaScores: [
				{
					criterionId: parseCriterionId("crit-ts"),
					score: 5,
					strengths: ["Explicou tipos discriminados com exemplos concretos."],
					gaps: [],
					citations: [
						{
							turnId: parseTurnId("turn-2"),
							quote: "Modelamos a maquina de estados com union discriminada.",
						},
					],
					rewriteSuggestion: "Adicione o impacto em incidentes de producao.",
				},
			],
			createdAtIso: "2026-05-01T15:00:00.000Z",
		});
		expect(validReport.success).toBe(true);

		const outOfRange = EvaluationReportSchema.safeParse({
			id: "rep-2",
			sessionId: "sess-1",
			jobId: "job-101",
			personaId: "pers-1",
			overallScore: 5.5,
			summary: "Invalido",
			criteriaScores: [],
			createdAtIso: "2026-05-01T15:00:00.000Z",
		});
		expect(outOfRange.success).toBe(false);
	});
});

describe("reduceSession state machine", () => {
	it("progresses through intro -> core_questions -> deep_dive -> candidate_questions -> closing -> completed", () => {
		let session: InterviewSession = makeInitialSession();
		const expectedPhases: readonly InterviewPhase[] = [
			"core_questions",
			"deep_dive",
			"candidate_questions",
			"closing",
		];

		for (const expectedPhase of expectedPhases) {
			const next = reduceSession(session, { kind: "advance_phase" });
			expect(next.kind).toBe("ok");
			if (next.kind !== "ok") {
				return;
			}
			expect(next.session.kind).toBe("in_progress");
			if (next.session.kind !== "in_progress") {
				return;
			}
			expect(next.session.phase).toBe(expectedPhase);
			session = next.session;
		}

		const missingTimestamp = reduceSession(session, { kind: "advance_phase" });
		expect(missingTimestamp).toEqual({
			kind: "err",
			reason: "missing_completion_timestamp",
			message: expect.any(String),
		});

		const completedAtIso = "2026-05-01T15:30:00.000Z";
		const finalStep = reduceSession(session, {
			kind: "advance_phase",
			completedAtIso,
		});
		expect(finalStep.kind).toBe("ok");
		if (finalStep.kind !== "ok") {
			return;
		}
		expect(finalStep.session).toEqual({
			kind: "completed",
			id: parseSessionId("sess-1"),
			jobId: parseJobId("job-101"),
			personaId: parsePersonaId("pers-1"),
			completedAtIso,
			reportId: null,
		});
	});

	it("updates expressions and turn counts while in_progress and enforces maxTurns", () => {
		const initial = makeInitialSession(2);

		const exprUpdate = reduceSession(initial, {
			kind: "set_expression",
			expression: "awkward_smile",
		});
		expect(exprUpdate.kind).toBe("ok");
		if (exprUpdate.kind !== "ok" || exprUpdate.session.kind !== "in_progress") {
			return;
		}
		expect(exprUpdate.session.currentExpression).toBe("awkward_smile");
		expect(exprUpdate.session.turnCount).toBe(0);

		const turn1 = reduceSession(exprUpdate.session, {
			kind: "record_turn",
			expression: "skeptical",
		});
		expect(turn1.kind).toBe("ok");
		if (turn1.kind !== "ok" || turn1.session.kind !== "in_progress") {
			return;
		}
		expect(turn1.session.turnCount).toBe(1);
		expect(turn1.session.currentExpression).toBe("skeptical");

		const turn2 = reduceSession(turn1.session, {
			kind: "record_turn",
		});
		expect(turn2.kind).toBe("ok");
		if (turn2.kind !== "ok" || turn2.session.kind !== "in_progress") {
			return;
		}
		expect(turn2.session.turnCount).toBe(2);
		expect(turn2.session.currentExpression).toBe("skeptical");

		const turn3 = reduceSession(turn2.session, {
			kind: "record_turn",
			expression: "impressed",
		});
		expect(turn3.kind).toBe("err");
		if (turn3.kind === "err") {
			expect(turn3.reason).toBe("max_turns_reached");
		}
	});

	it("rejects turns, expression updates, and phase advances after completed", () => {
		const initial = makeInitialSession();
		const completedResult = reduceSession(initial, {
			kind: "complete",
			completedAtIso: "2026-05-01T16:00:00.000Z",
		});
		expect(completedResult.kind).toBe("ok");
		if (completedResult.kind !== "ok") {
			return;
		}

		const completedSession = completedResult.session;
		const rejectedEvents = [
			{ kind: "record_turn" as const, expression: "impressed" as const },
			{ kind: "set_expression" as const, expression: "thinking" as const },
			{ kind: "advance_phase" as const, completedAtIso: "2026-05-01T16:01:00.000Z" },
			{ kind: "complete" as const, completedAtIso: "2026-05-01T16:02:00.000Z" },
		];

		for (const event of rejectedEvents) {
			const result = reduceSession(completedSession, event);
			expect(result.kind).toBe("err");
			if (result.kind === "err") {
				expect(result.reason).toBe("session_already_completed");
			}
		}
	});

	it("attaches a report only after completion and handles idempotency", () => {
		const initial = makeInitialSession();
		const report1 = parseReportId("rep-1");
		const report2 = parseReportId("rep-2");

		const beforeComplete = reduceSession(initial, {
			kind: "attach_report",
			reportId: report1,
		});
		expect(beforeComplete.kind).toBe("err");
		if (beforeComplete.kind === "err") {
			expect(beforeComplete.reason).toBe("session_not_completed");
		}

		const completed = reduceSession(initial, {
			kind: "complete",
			completedAtIso: "2026-05-01T16:00:00.000Z",
		});
		expect(completed.kind).toBe("ok");
		if (completed.kind !== "ok") {
			return;
		}

		const attached = reduceSession(completed.session, {
			kind: "attach_report",
			reportId: report1,
		});
		expect(attached.kind).toBe("ok");
		if (attached.kind !== "ok" || attached.session.kind !== "completed") {
			return;
		}
		expect(attached.session.reportId).toBe(report1);

		const idempotent = reduceSession(attached.session, {
			kind: "attach_report",
			reportId: report1,
		});
		expect(idempotent.kind).toBe("ok");

		const conflict = reduceSession(attached.session, {
			kind: "attach_report",
			reportId: report2,
		});
		expect(conflict.kind).toBe("err");
		if (conflict.kind === "err") {
			expect(conflict.reason).toBe("report_already_attached");
		}
	});
});
