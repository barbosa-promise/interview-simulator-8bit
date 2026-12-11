import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { FakeLlmClient } from "@/adapters/llm/fake-client";
import { POST as suggestedAnswerPost } from "@/app/api/sessions/[id]/suggested-answer/route";
import {
	parseCriterionId,
	parseJobId,
	parsePersonaId,
	parseSessionId,
	parseTurnId,
} from "@/domain/ids";
import { JobPostingSchema, type JobPosting } from "@/domain/job";
import {
	InterviewerPersonaSchema,
	type InterviewerPersona,
} from "@/domain/persona";
import {
	InterviewTurnSchema,
	SuggestedAnswerSchema,
	createInitialSession,
	type InterviewTurn,
} from "@/domain/session";
import {
	SuggestAnswerError,
	generateSuggestedAnswer,
} from "@/engine/session/suggest-answer";

const ENV_KEYS = [
	"LLM_PROVIDER",
	"GEMINI_API_KEY",
	"GEMINI_MODEL",
	"GEMINI_BASE_URL",
] as const;

type EnvKey = (typeof ENV_KEYS)[number];

const ApiErrorSchema = z.object({
	error: z.string().min(1),
	code: z.string().min(1).optional(),
});

const SAMPLE_JOB: JobPosting = JobPostingSchema.parse({
	id: parseJobId("job_suggest_1"),
	source: { kind: "manual" },
	title: "Senior Platform Engineer",
	company: "Pixel Cloud",
	seniority: "senior",
	rawText: "Design resilient APIs and observability pipelines.",
	requirements: [
		{
			id: parseCriterionId("req_resilience"),
			label: "API Resilience & Idempotency",
			category: "technical",
			priority: "must_have",
		},
	],
});

const SAMPLE_PERSONA: InterviewerPersona = InterviewerPersonaSchema.parse({
	id: parsePersonaId("persona_suggest_1"),
	jobId: SAMPLE_JOB.id,
	displayName: "Helena Silva",
	roleTitle: "Staff Engineer",
	traits: {
		focus: "technical",
		careerStage: "veteran",
		rigor: "standard",
		depth: "hands_on",
		humorStyle: "dry_professional",
		language: "pt-BR",
	},
	appearance: {
		hairVariant: "classic_swept",
		deskProp: "laptop_and_glasses",
		lightingPalette: "warm_office",
	},
	communicationStyle: "Clara e objetiva.",
	backgroundSummary: "Especialista em sistemas distribuídos.",
	focusCriteria: [parseCriterionId("req_resilience")],
	openingQuestion:
		"Como você garante idempotência em endpoints críticos de pagamento?",
	probingRules: ["Explorar retries e falhas parciais."],
});

const SAMPLE_SESSION = createInitialSession({
	id: parseSessionId("sess_suggest_1"),
	jobId: SAMPLE_JOB.id,
	personaId: SAMPLE_PERSONA.id,
	maxTurns: 4,
});

const TURN_Q1 = InterviewTurnSchema.parse({
	speaker: "interviewer",
	id: parseTurnId("turn_q1"),
	sessionId: SAMPLE_SESSION.id,
	turnIndex: 0,
	phase: "intro",
	content: SAMPLE_PERSONA.openingQuestion,
	expression: "neutral",
	createdAtIso: "2026-01-01T00:00:00.000Z",
});

const TURN_C1 = InterviewTurnSchema.parse({
	speaker: "candidate",
	id: parseTurnId("turn_c1"),
	sessionId: SAMPLE_SESSION.id,
	turnIndex: 1,
	phase: "intro",
	content: "Eu uso uma chave de idempotência no header.",
	createdAtIso: "2026-01-01T00:01:00.000Z",
});

const TURN_Q2 = InterviewTurnSchema.parse({
	speaker: "interviewer",
	id: parseTurnId("turn_q2"),
	sessionId: SAMPLE_SESSION.id,
	turnIndex: 2,
	phase: "core_questions",
	content:
		"E o que acontece quando dois requests com a mesma chave chegam simultaneamente?",
	expression: "skeptical",
	createdAtIso: "2026-01-01T00:02:00.000Z",
});

const SAMPLE_TURNS: readonly InterviewTurn[] = [TURN_Q1, TURN_C1, TURN_Q2];

function buildJsonPostRequest(url: string, body: unknown): Request {
	return new Request(url, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}

function buildGeminiCompletionResponse(payload: unknown): Response {
	return new Response(
		JSON.stringify({
			choices: [
				{
					message: {
						content: JSON.stringify(payload),
					},
				},
			],
		}),
		{
			status: 200,
			headers: { "Content-Type": "application/json" },
		},
	);
}

describe("generateSuggestedAnswer engine", () => {
	it("targets the specified interviewer turn and slices context up to that turn", async () => {
		let capturedUserPrompt = "";
		let capturedSystemPrompt = "";

		const llmClient = new FakeLlmClient({
			structuredResponder: (request) => {
				expect(request.schemaName).toBe("SuggestedAnswerDraft");
				capturedSystemPrompt = request.messages[0]?.content ?? "";
				capturedUserPrompt = request.messages[1]?.content ?? "";
				return {
					answer:
						"Eu combino uma chave de idempotência enviada pelo cliente com uma unique constraint no banco e tabela de status para retornar a mesma resposta com segurança.",
					keyPoints: [
						"Uso de chave de idempotência persistida com unique constraint.",
						"Retorno determinístico da resposta original em retries.",
					],
				};
			},
		});

		const result = await generateSuggestedAnswer(
			{
				job: SAMPLE_JOB,
				persona: SAMPLE_PERSONA,
				turns: SAMPLE_TURNS,
				questionTurnId: TURN_Q1.id,
			},
			{ llmClient },
		);

		expect(result.answer).toContain("unique constraint");
		expect(result.keyPoints).toHaveLength(2);
		expect(capturedSystemPrompt).toContain("pt-BR");
		expect(capturedUserPrompt).toContain(TURN_Q1.content);
		expect(capturedUserPrompt).not.toContain(TURN_Q2.content);
	});

	it("rejects unknown turn IDs with question_turn_not_found", async () => {
		const llmClient = new FakeLlmClient();

		await expect(
			generateSuggestedAnswer(
				{
					job: SAMPLE_JOB,
					persona: SAMPLE_PERSONA,
					turns: SAMPLE_TURNS,
					questionTurnId: parseTurnId("turn_missing"),
				},
				{ llmClient },
			),
		).rejects.toMatchObject({
			name: "SuggestAnswerError",
			code: "question_turn_not_found",
		} satisfies Partial<SuggestAnswerError>);
	});

	it("rejects candidate turn IDs with not_interviewer_turn", async () => {
		const llmClient = new FakeLlmClient();

		await expect(
			generateSuggestedAnswer(
				{
					job: SAMPLE_JOB,
					persona: SAMPLE_PERSONA,
					turns: SAMPLE_TURNS,
					questionTurnId: TURN_C1.id,
				},
				{ llmClient },
			),
		).rejects.toMatchObject({
			name: "SuggestAnswerError",
			code: "not_interviewer_turn",
		} satisfies Partial<SuggestAnswerError>);
	});
});

describe("POST /api/sessions/[id]/suggested-answer", () => {
	let savedEnv: Partial<Record<EnvKey, string | undefined>>;

	beforeEach(() => {
		savedEnv = {};
		for (const key of ENV_KEYS) {
			savedEnv[key] = process.env[key];
		}

		delete process.env.LLM_PROVIDER;
		delete process.env.GEMINI_API_KEY;
		delete process.env.GEMINI_MODEL;
		delete process.env.GEMINI_BASE_URL;
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		for (const key of ENV_KEYS) {
			const original = savedEnv[key];
			if (original === undefined) {
				delete process.env[key];
			} else {
				process.env[key] = original;
			}
		}
	});

	it("returns HTTP 200 with a validated SuggestedAnswer", async () => {
		process.env.GEMINI_API_KEY = "test-gemini-key";

		const fakeFetch: typeof fetch = async () =>
			buildGeminiCompletionResponse({
				answer:
					"Quando duas requisições chegam juntas com a mesma chave, a constraint única garante que apenas uma adquira o lock de inserção; a segunda lê o estado em andamento ou o resultado final persistido sem duplicar cobranças.",
				keyPoints: [
					"Constraint única no banco serializa requisições concorrentes.",
					"Estado in_progress evita duplo processamento.",
					"Resposta armazenada permite replay seguro.",
				],
			});
		vi.stubGlobal("fetch", fakeFetch);

		const response = await suggestedAnswerPost(
			buildJsonPostRequest(
				`http://localhost/api/sessions/${SAMPLE_SESSION.id}/suggested-answer`,
				{
					job: SAMPLE_JOB,
					persona: SAMPLE_PERSONA,
					session: SAMPLE_SESSION,
					turns: SAMPLE_TURNS,
					questionTurnId: TURN_Q2.id,
				},
			),
			{ params: Promise.resolve({ id: SAMPLE_SESSION.id }) },
		);

		expect(response.status).toBe(200);
		const parsed = SuggestedAnswerSchema.parse(await response.json());
		expect(parsed.answer).toContain("constraint única");
		expect(parsed.keyPoints).toHaveLength(3);
	});

	it("returns HTTP 400 when URL session ID does not match payload session ID", async () => {
		const response = await suggestedAnswerPost(
			buildJsonPostRequest(
				"http://localhost/api/sessions/sess_other/suggested-answer",
				{
					job: SAMPLE_JOB,
					persona: SAMPLE_PERSONA,
					session: SAMPLE_SESSION,
					turns: SAMPLE_TURNS,
					questionTurnId: TURN_Q1.id,
				},
			),
			{ params: Promise.resolve({ id: "sess_other" }) },
		);

		expect(response.status).toBe(400);
		const body = ApiErrorSchema.parse(await response.json());
		expect(body.error).toContain("does not match");
	});

	it("returns HTTP 404 when questionTurnId does not exist in turns", async () => {
		process.env.GEMINI_API_KEY = "test-gemini-key";

		const response = await suggestedAnswerPost(
			buildJsonPostRequest(
				`http://localhost/api/sessions/${SAMPLE_SESSION.id}/suggested-answer`,
				{
					job: SAMPLE_JOB,
					persona: SAMPLE_PERSONA,
					session: SAMPLE_SESSION,
					turns: SAMPLE_TURNS,
					questionTurnId: parseTurnId("turn_does_not_exist"),
				},
			),
			{ params: Promise.resolve({ id: SAMPLE_SESSION.id }) },
		);

		expect(response.status).toBe(404);
		const body = ApiErrorSchema.parse(await response.json());
		expect(body.code).toBe("question_turn_not_found");
	});

	it("returns HTTP 400 when questionTurnId references a candidate turn", async () => {
		process.env.GEMINI_API_KEY = "test-gemini-key";

		const response = await suggestedAnswerPost(
			buildJsonPostRequest(
				`http://localhost/api/sessions/${SAMPLE_SESSION.id}/suggested-answer`,
				{
					job: SAMPLE_JOB,
					persona: SAMPLE_PERSONA,
					session: SAMPLE_SESSION,
					turns: SAMPLE_TURNS,
					questionTurnId: TURN_C1.id,
				},
			),
			{ params: Promise.resolve({ id: SAMPLE_SESSION.id }) },
		);

		expect(response.status).toBe(400);
		const body = ApiErrorSchema.parse(await response.json());
		expect(body.code).toBe("not_interviewer_turn");
	});

	it("returns HTTP 503 when LLM configuration is invalid", async () => {
		process.env.LLM_PROVIDER = "fake";

		const response = await suggestedAnswerPost(
			buildJsonPostRequest(
				`http://localhost/api/sessions/${SAMPLE_SESSION.id}/suggested-answer`,
				{
					job: SAMPLE_JOB,
					persona: SAMPLE_PERSONA,
					session: SAMPLE_SESSION,
					turns: SAMPLE_TURNS,
					questionTurnId: TURN_Q1.id,
				},
			),
			{ params: Promise.resolve({ id: SAMPLE_SESSION.id }) },
		);

		expect(response.status).toBe(503);
		const body = ApiErrorSchema.parse(await response.json());
		expect(body.code).toBe("configuration_error");
	});

	it("returns HTTP 502 when upstream LLM provider fails", async () => {
		process.env.GEMINI_API_KEY = "test-gemini-key";

		const failingFetch: typeof fetch = async () =>
			new Response("upstream error", { status: 500 });
		vi.stubGlobal("fetch", failingFetch);

		const response = await suggestedAnswerPost(
			buildJsonPostRequest(
				`http://localhost/api/sessions/${SAMPLE_SESSION.id}/suggested-answer`,
				{
					job: SAMPLE_JOB,
					persona: SAMPLE_PERSONA,
					session: SAMPLE_SESSION,
					turns: SAMPLE_TURNS,
					questionTurnId: TURN_Q1.id,
				},
			),
			{ params: Promise.resolve({ id: SAMPLE_SESSION.id }) },
		);

		expect(response.status).toBe(502);
		const body = ApiErrorSchema.parse(await response.json());
		expect(body.code).toBe("http_error");
	});
});
