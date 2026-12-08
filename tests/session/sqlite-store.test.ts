import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SqliteStore } from "../../src/adapters/store/sqlite-store";
import {
	parseCriterionId,
	parseJobId,
	parsePersonaId,
	parseReportId,
	parseSessionId,
	parseTurnId,
} from "../../src/domain/ids";
import { JobPostingSchema } from "../../src/domain/job";
import { InterviewerPersonaSchema } from "../../src/domain/persona";
import {
	InterviewTurnSchema,
	createInitialSession,
	reduceSession,
} from "../../src/domain/session";
import { EvaluationReportSchema } from "../../src/domain/evaluation";

describe("SqliteStore", () => {
	let tempDir: string;
	let store: SqliteStore;

	beforeEach(() => {
		tempDir = mkdtempSync(join(tmpdir(), "interview-sim-store-"));
		store = new SqliteStore(join(tempDir, "test.db"));
	});

	afterEach(() => {
		store.close();
		rmSync(tempDir, { recursive: true, force: true });
	});

	it("persists and retrieves jobs, personas, sessions, turns, and reports", () => {
		const jobId = parseJobId("job_1");
		const personaId = parsePersonaId("persona_1");
		const sessionId = parseSessionId("sess_1");
		const criterionId = parseCriterionId("crit_1");

		const job = JobPostingSchema.parse({
			id: jobId,
			source: { kind: "manual" },
			title: "Senior TypeScript Engineer",
			company: "Acme Corp",
			seniority: "senior",
			rawText: "Build reliable backend systems in TypeScript.",
			requirements: [
				{
					id: criterionId,
					label: "TypeScript & Node.js",
					category: "technical",
					priority: "must_have",
				},
			],
		});
		store.saveJob(job);
		expect(store.getJob(jobId)).toEqual(job);

		const persona = InterviewerPersonaSchema.parse({
			id: personaId,
			jobId,
			displayName: "Alex Rivera",
			roleTitle: "Staff Engineer",
			traits: {
				focus: "technical",
				careerStage: "veteran",
				rigor: "standard",
				depth: "hands_on",
				humorStyle: "dry_professional",
				language: "en-US",
			},
			appearance: {
				hairVariant: "silver_temples",
				deskProp: "laptop_and_glasses",
				lightingPalette: "warm_office",
			},
			communicationStyle: "Direct and structured.",
			backgroundSummary: "12 years building distributed systems.",
			focusCriteria: [criterionId],
			openingQuestion: "Tell me about a system you scaled.",
			probingRules: ["Ask for concrete metrics."],
		});
		store.savePersona(persona);
		expect(store.getPersona(personaId)).toEqual(persona);

		const session = createInitialSession({
			id: sessionId,
			jobId,
			personaId,
			maxTurns: 4,
		});
		store.createSession(session);
		expect(store.getSession(sessionId)).toEqual(session);

		const turn0 = InterviewTurnSchema.parse({
			speaker: "interviewer",
			id: parseTurnId("turn_0"),
			sessionId,
			turnIndex: 0,
			phase: "intro",
			content: "Tell me about a system you scaled.",
			expression: "neutral",
			createdAtIso: "2026-01-01T00:00:00.000Z",
		});
		const turn1 = InterviewTurnSchema.parse({
			speaker: "candidate",
			id: parseTurnId("turn_1"),
			sessionId,
			turnIndex: 1,
			phase: "intro",
			content: "I scaled a queue processor to 50k msg/s.",
			createdAtIso: "2026-01-01T00:00:10.000Z",
		});
		store.appendTurn(turn0);
		store.appendTurn(turn1, "client-turn-1");

		expect(store.listTurns(sessionId)).toEqual([turn0, turn1]);
		expect(store.findTurnByClientTurnId(sessionId, "client-turn-1")).toEqual(
			turn1,
		);
		expect(store.findTurnByClientTurnId(sessionId, "missing")).toBeNull();

		const completed = reduceSession(session, {
			kind: "complete",
			completedAtIso: "2026-01-01T00:05:00.000Z",
		});
		expect(completed.kind).toBe("ok");
		if (completed.kind === "ok") {
			store.updateSession(completed.session);
			expect(store.getSession(sessionId)).toEqual(completed.session);
		}

		const report = EvaluationReportSchema.parse({
			id: parseReportId("rep_1"),
			sessionId,
			jobId,
			personaId,
			overallScore: 4.5,
			summary: "Strong systems background.",
			criteriaScores: [
				{
					criterionId,
					score: 5,
					strengths: ["Clear metrics"],
					gaps: [],
					citations: [{ turnId: turn1.id, quote: "50k msg/s" }],
					rewriteSuggestion: "Mention p99 latency.",
				},
			],
			createdAtIso: "2026-01-01T00:06:00.000Z",
		});
		store.saveReport(report);
		expect(store.getReportBySessionId(sessionId)).toEqual(report);
	});
});
