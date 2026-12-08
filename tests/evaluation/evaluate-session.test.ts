import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LlmClient, LlmStructuredRequest } from "../../src/adapters/llm/client";
import { SqliteStore } from "../../src/adapters/store/sqlite-store";
import {
	CriterionIdSchema,
	JobIdSchema,
	PersonaIdSchema,
	SessionIdSchema,
	TurnIdSchema,
} from "../../src/domain/ids";
import type { JobPosting } from "../../src/domain/job";
import type { InterviewerPersona } from "../../src/domain/persona";
import type { InterviewSession, InterviewTurn } from "../../src/domain/session";
import { evaluateSession } from "../../src/engine/evaluation/evaluate-session";

describe("evaluateSession", () => {
	let tempDir: string;
	let store: SqliteStore;

	const jobId = JobIdSchema.parse("11111111-1111-4111-8111-111111111111");
	const personaId = PersonaIdSchema.parse("22222222-2222-4222-8222-222222222222");
	const sessionId = SessionIdSchema.parse("33333333-3333-4333-8333-333333333333");
	const req1Id = CriterionIdSchema.parse("req-ts");
	const req2Id = CriterionIdSchema.parse("req-sql");
	const candidateTurnId = TurnIdSchema.parse("44444444-4444-4444-8444-444444444444");
	const hallucinatedTurnId = TurnIdSchema.parse("99999999-9999-4999-8999-999999999999");

	beforeEach(() => {
		tempDir = mkdtempSync(join(tmpdir(), "eval-session-test-"));
		store = new SqliteStore(join(tempDir, "test.db"));

		const job: JobPosting = {
			id: jobId,
			source: { kind: "manual" },
			title: "Senior Backend Engineer",
			company: "Acme Corp",
			seniority: "senior",
			rawText: "Build reliable backend services.",
			requirements: [
				{ id: req1Id, label: "Strong TypeScript skills", category: "technical", priority: "must_have" },
				{ id: req2Id, label: "SQLite and SQL modeling", category: "technical", priority: "must_have" },
			],
		};
		store.saveJob(job);

		const persona: InterviewerPersona = {
			id: personaId,
			jobId,
			displayName: "Ada",
			roleTitle: "Staff Engineer",
			traits: {
				focus: "technical",
				careerStage: "veteran",
				rigor: "challenging",
				depth: "hands_on",
				humorStyle: "office_awkward",
				language: "en-US",
			},
			appearance: {
				hairVariant: "silver_temples",
				deskProp: "top_boss_mug",
				lightingPalette: "dramatic_lamp",
			},
			communicationStyle: "Direct and enthusiastic",
			backgroundSummary: "12 years building backend systems.",
			focusCriteria: [req1Id, req2Id],
			openingQuestion: "Tell me about a system you designed.",
			probingRules: ["Ask for concrete metrics."],
		};
		store.savePersona(persona);

		const session: InterviewSession = {
			kind: "in_progress",
			id: sessionId,
			jobId,
			personaId,
			phase: "core_questions",
			currentExpression: "neutral",
			turnCount: 1,
			maxTurns: 10,
		};
		store.createSession(session);

		const turn: InterviewTurn = {
			speaker: "candidate",
			id: candidateTurnId,
			sessionId,
			turnIndex: 0,
			phase: "core_questions",
			content: "I used TypeScript discriminated unions for state machines.",
			createdAtIso: "2026-01-01T00:00:00.000Z",
		};
		store.appendTurn(turn, "client-turn-1");
	});

	afterEach(() => {
		store.close();
		rmSync(tempDir, { recursive: true, force: true });
	});

	it("filters hallucinated citations, covers must_have requirements, attaches reportId, and is idempotent", async () => {
		let llmCalls = 0;
		const llmClient: LlmClient = {
			async generateStructured<TSchema extends Parameters<LlmClient["generateStructured"]>[0]["schema"]>(
				request: LlmStructuredRequest<TSchema>,
			) {
				llmCalls += 1;
				return request.schema.parse({
					summary: "Solid TypeScript knowledge; SQLite was not discussed.",
					criteriaScores: [
						{
							criterionId: req1Id,
							score: 4,
							strengths: ["Clear explanation of discriminated unions."],
							gaps: [],
							citations: [
								{
									turnId: candidateTurnId,
									quote: "I used TypeScript discriminated unions",
								},
								{
									turnId: hallucinatedTurnId,
									quote: "Invented quote from nowhere",
								},
							],
							rewriteSuggestion: "Add a concrete production example.",
						},
					],
				});
			},
			async *streamTurn() {
				yield "";
			},
		};

		const report = await evaluateSession(
			{ sessionId, completedAtIso: "2026-01-01T00:10:00.000Z" },
			{ store, llmClient },
		);

		expect(llmCalls).toBe(1);
		expect(report.sessionId).toBe(sessionId);
		expect(report.criteriaScores).toHaveLength(2);

		const tsScore = report.criteriaScores.find((c) => c.criterionId === req1Id);
		expect(tsScore?.citations).toEqual([
			{
				turnId: candidateTurnId,
				quote: "I used TypeScript discriminated unions",
			},
		]);

		const sqlScore = report.criteriaScores.find((c) => c.criterionId === req2Id);
		expect(sqlScore).toBeDefined();
		expect(sqlScore?.score).toBe(1);

		const updatedSession = store.getSession(sessionId);
		expect(updatedSession?.kind).toBe("completed");
		if (updatedSession?.kind === "completed") {
			expect(updatedSession.reportId).toBe(report.id);
		}

		const secondReport = await evaluateSession(
			{ sessionId },
			{ store, llmClient },
		);
		expect(llmCalls).toBe(1);
		expect(secondReport).toEqual(report);
	});
});
