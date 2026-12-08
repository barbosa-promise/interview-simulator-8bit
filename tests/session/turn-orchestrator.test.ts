import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LlmClient } from "../../src/adapters/llm/client";
import { FakeLlmClient } from "../../src/adapters/llm/fake-client";
import { SqliteStore } from "../../src/adapters/store/sqlite-store";
import {
	parseCriterionId,
	parseJobId,
	parsePersonaId,
	parseSessionId,
} from "../../src/domain/ids";
import { JobPostingSchema } from "../../src/domain/job";
import { InterviewerPersonaSchema } from "../../src/domain/persona";
import { createInitialSession } from "../../src/domain/session";
import { parseExpressionTag } from "../../src/engine/session/expression-parser";
import {
	TurnOrchestratorError,
	orchestrateTurn,
} from "../../src/engine/session/turn-orchestrator";

describe("parseExpressionTag", () => {
	it("extracts trailing and leading expression tags and falls back safely", () => {
		expect(
			parseExpressionTag("Great answer! [EXPRESSION:impressed]"),
		).toEqual({
			cleanText: "Great answer!",
			expression: "impressed",
		});

		expect(
			parseExpressionTag("[EXPRESSION:thinking] Let me follow up on that."),
		).toEqual({
			cleanText: "Let me follow up on that.",
			expression: "thinking",
		});

		expect(
			parseExpressionTag("Interesting. [EXPRESSION:not_a_real_expression]"),
		).toEqual({
			cleanText: "Interesting.",
			expression: "neutral",
		});

		expect(parseExpressionTag("No tag here.")).toEqual({
			cleanText: "No tag here.",
			expression: "neutral",
		});
	});
});

describe("orchestrateTurn", () => {
	let tempDir: string;
	let store: SqliteStore;

	beforeEach(() => {
		tempDir = mkdtempSync(join(tmpdir(), "interview-sim-orch-"));
		store = new SqliteStore(join(tempDir, "test.db"));

		const jobId = parseJobId("job_1");
		const personaId = parsePersonaId("persona_1");
		const criterionId = parseCriterionId("crit_1");

		store.saveJob(
			JobPostingSchema.parse({
				id: jobId,
				source: { kind: "manual" },
				title: "Backend Engineer",
				company: "Acme",
				seniority: "senior",
				rawText: "Node.js and SQLite.",
				requirements: [
					{
						id: criterionId,
						label: "SQLite",
						category: "technical",
						priority: "must_have",
					},
				],
			}),
		);

		store.savePersona(
			InterviewerPersonaSchema.parse({
				id: personaId,
				jobId,
				displayName: "Sam",
				roleTitle: "Tech Lead",
				traits: {
					focus: "technical",
					careerStage: "mid_career",
					rigor: "standard",
					depth: "hands_on",
					humorStyle: "dry_professional",
					language: "en-US",
				},
				appearance: {
					hairVariant: "modern_short",
					deskProp: "top_boss_mug",
					lightingPalette: "fluorescent_classic",
				},
				communicationStyle: "Concise.",
				backgroundSummary: "Builds APIs.",
				focusCriteria: [criterionId],
				openingQuestion: "How do you model idempotency?",
				probingRules: ["Ask about failure modes."],
			}),
		);
	});

	afterEach(() => {
		store.close();
		rmSync(tempDir, { recursive: true, force: true });
	});

	it("enforces clientTurnId idempotency, advances phase, and blocks after completion", async () => {
		const sessionId = parseSessionId("sess_1");
		store.createSession(
			createInitialSession({
				id: sessionId,
				jobId: parseJobId("job_1"),
				personaId: parsePersonaId("persona_1"),
				maxTurns: 2,
			}),
		);

		let streamCalls = 0;
		const baseFake = new FakeLlmClient({
			streamChunks: [
				"Nice! Tell me about retries. [EXPRESSION:enthusiastic]",
			],
		});
		const llmClient: LlmClient = {
			generateStructured: (req) => baseFake.generateStructured(req),
			async *streamTurn(req) {
				streamCalls += 1;
				yield* baseFake.streamTurn(req);
			},
		};

		const first = await orchestrateTurn(
			{
				sessionId,
				clientTurnId: "ct-1",
				candidateMessage: "I use a unique constraint.",
			},
			{ store, llmClient },
		);

		expect(first.idempotent).toBe(false);
		expect(first.interviewerTurn.speaker).toBe("interviewer");
		if (first.interviewerTurn.speaker === "interviewer") {
			expect(first.interviewerTurn.expression).toBe("enthusiastic");
			expect(first.interviewerTurn.content).toBe(
				"Nice! Tell me about retries.",
			);
		}
		expect(first.session.kind).toBe("in_progress");
		if (first.session.kind === "in_progress") {
			expect(first.session.turnCount).toBe(1);
			expect(first.session.phase).toBe("core_questions");
		}
		expect(streamCalls).toBe(1);

		const duplicate = await orchestrateTurn(
			{
				sessionId,
				clientTurnId: "ct-1",
				candidateMessage: "I use a unique constraint.",
			},
			{ store, llmClient },
		);
		expect(duplicate.idempotent).toBe(true);
		expect(duplicate.interviewerTurn.id).toBe(first.interviewerTurn.id);
		expect(streamCalls).toBe(1);

		const second = await orchestrateTurn(
			{
				sessionId,
				clientTurnId: "ct-2",
				candidateMessage: "Exponential backoff with jitter.",
			},
			{ store, llmClient },
		);
		expect(second.session.kind).toBe("completed");
		expect(streamCalls).toBe(2);

		await expect(
			orchestrateTurn(
				{
					sessionId,
					clientTurnId: "ct-3",
					candidateMessage: "One more thing!",
				},
				{ store, llmClient },
			),
		).rejects.toMatchObject({
			name: "TurnOrchestratorError",
			code: "session_completed",
		} satisfies Partial<TurnOrchestratorError>);
	});
});
