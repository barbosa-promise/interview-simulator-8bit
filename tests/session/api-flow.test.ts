import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { POST as ingestJobPost } from "@/app/api/jobs/ingest/route";
import { POST as generatePersonaPost } from "@/app/api/personas/generate/route";
import { POST as evaluateSessionPost } from "@/app/api/sessions/[id]/evaluate/route";
import { POST as submitTurnPost } from "@/app/api/sessions/[id]/turns/route";
import { POST as createSessionPost } from "@/app/api/sessions/route";
import { EvaluationReportSchema } from "@/domain/evaluation";
import {
	parseCriterionId,
	parseJobId,
	parsePersonaId,
	parseSessionId,
	parseTurnId,
} from "@/domain/ids";
import {
	IngestJobOutcomeSchema,
	JobPostingSchema,
	type JobPosting,
} from "@/domain/job";
import {
	InterviewerExpressionSchema,
	InterviewerPersonaSchema,
	type InterviewerPersona,
	type PersonaTraits,
} from "@/domain/persona";
import {
	InterviewPhaseSchema,
	InterviewSessionSchema,
	InterviewTurnSchema,
	createInitialSession,
	type InterviewTurn,
} from "@/domain/session";

const ENV_KEYS = [
	"LLM_PROVIDER",
	"GEMINI_API_KEY",
	"GEMINI_MODEL",
	"GEMINI_BASE_URL",
] as const;

type EnvKey = (typeof ENV_KEYS)[number];

const ChatCompletionRequestSchema = z.object({
	stream: z.boolean().optional(),
	messages: z
		.array(
			z.object({
				role: z.string(),
				content: z.string(),
			}),
		)
		.optional(),
	response_format: z
		.object({
			json_schema: z.object({
				name: z.string(),
			}),
		})
		.optional(),
});

const CreateSessionResponseSchema = z.object({
	session: InterviewSessionSchema,
	openingTurn: InterviewTurnSchema,
});

const ApiErrorResponseSchema = z.object({
	error: z.string().min(1),
	code: z.string().min(1),
});

const SseEventSchema = z.discriminatedUnion("type", [
	z.object({
		type: z.literal("token"),
		data: z.object({ token: z.string() }),
	}),
	z.object({
		type: z.literal("expression"),
		data: z.object({ expression: InterviewerExpressionSchema }),
	}),
	z.object({
		type: z.literal("phase"),
		data: z.object({ phase: InterviewPhaseSchema }),
	}),
	z.object({
		type: z.literal("done"),
		data: z.object({
			session: InterviewSessionSchema,
			candidateTurn: InterviewTurnSchema,
			interviewerTurn: InterviewTurnSchema,
			idempotent: z.boolean(),
		}),
	}),
	z.object({
		type: z.literal("error"),
		data: z.object({
			code: z.string(),
			message: z.string(),
		}),
	}),
]);

type ParsedSseEvent = z.infer<typeof SseEventSchema>;

const SAMPLE_TRAITS: PersonaTraits = {
	focus: "technical",
	careerStage: "mid_career",
	rigor: "standard",
	depth: "hands_on",
	humorStyle: "dry_professional",
	language: "en-US",
};

const SAMPLE_JOB: JobPosting = JobPostingSchema.parse({
	id: parseJobId("job_sample_1"),
	source: { kind: "manual" },
	title: "Senior TypeScript Engineer",
	company: "Acme Corp",
	seniority: "senior",
	rawText: "Build reliable TypeScript services and APIs.",
	requirements: [
		{
			id: parseCriterionId("req_1"),
			label: "TypeScript and Node.js",
			category: "technical",
			priority: "must_have",
		},
	],
});

const SAMPLE_PERSONA: InterviewerPersona = InterviewerPersonaSchema.parse({
	id: parsePersonaId("persona_sample_1"),
	jobId: SAMPLE_JOB.id,
	displayName: "Marina Costa",
	roleTitle: "Staff Engineer",
	traits: SAMPLE_TRAITS,
	appearance: {
		hairVariant: "classic_swept",
		deskProp: "laptop_and_glasses",
		lightingPalette: "warm_office",
	},
	communicationStyle: "Direct, calm, and structured.",
	backgroundSummary: "12 years designing backend TypeScript systems.",
	focusCriteria: [parseCriterionId("req_1")],
	openingQuestion: "Walk me through the hardest TypeScript outage you debugged.",
	probingRules: ["Ask for concrete latency and throughput metrics."],
});

const SAMPLE_SESSION = createInitialSession({
	id: parseSessionId("sess_sample_1"),
	jobId: SAMPLE_JOB.id,
	personaId: SAMPLE_PERSONA.id,
	maxTurns: 6,
});

const SAMPLE_TURNS: readonly InterviewTurn[] = [
	InterviewTurnSchema.parse({
		speaker: "interviewer",
		id: parseTurnId("turn_open_1"),
		sessionId: SAMPLE_SESSION.id,
		turnIndex: 0,
		phase: "intro",
		content: SAMPLE_PERSONA.openingQuestion,
		expression: "neutral",
		createdAtIso: "2026-01-01T00:00:00.000Z",
	}),
	InterviewTurnSchema.parse({
		speaker: "candidate",
		id: parseTurnId("turn_cand_1"),
		sessionId: SAMPLE_SESSION.id,
		turnIndex: 1,
		phase: "intro",
		content: "I isolated an event loop stall using CPU flamegraphs.",
		createdAtIso: "2026-01-01T00:01:00.000Z",
	}),
];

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

function buildGeminiStreamResponse(chunks: readonly string[]): Response {
	const encoder = new TextEncoder();
	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			for (const chunk of chunks) {
				const line = `data: ${JSON.stringify({
					choices: [{ delta: { content: chunk } }],
				})}\n\n`;
				controller.enqueue(encoder.encode(line));
			}
			controller.enqueue(encoder.encode("data: [DONE]\n\n"));
			controller.close();
		},
	});

	return new Response(stream, {
		status: 200,
		headers: { "Content-Type": "text/event-stream; charset=utf-8" },
	});
}

function parseSseStreamText(rawText: string): ParsedSseEvent[] {
	const events: ParsedSseEvent[] = [];
	for (const block of rawText.split(/\r?\n\r?\n/)) {
		const trimmed = block.trim();
		if (trimmed.length === 0) {
			continue;
		}
		let eventType = "";
		const dataLines: string[] = [];
		for (const line of trimmed.split(/\r?\n/)) {
			if (line.startsWith("event:")) {
				eventType = line.slice("event:".length).trim();
			} else if (line.startsWith("data:")) {
				dataLines.push(line.slice("data:".length).trim());
			}
		}
		if (eventType.length === 0 || dataLines.length === 0) {
			continue;
		}
		const parsed = SseEventSchema.parse({
			type: eventType,
			data: JSON.parse(dataLines.join("\n")),
		});
		events.push(parsed);
	}
	return events;
}

function buildJsonPostRequest(url: string, body: unknown): Request {
	return new Request(url, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}

describe("Stateless API interview flow", () => {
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

	it("runs ingest -> persona -> session -> turn SSE -> evaluate completely statelessly", async () => {
		process.env.GEMINI_API_KEY = "test-gemini-key";
		let capturedCandidateTurnId = "";

		const fakeFetch: typeof fetch = async (_input, init) => {
			const bodyText = typeof init?.body === "string" ? init.body : "{}";
			const parsedReq = ChatCompletionRequestSchema.parse(JSON.parse(bodyText));

			if (parsedReq.stream === true) {
				return buildGeminiStreamResponse([
					"Great root-cause breakdown. ",
					"How did you validate the latency drop after the fix?\n[EXPRESSION:impressed]",
				]);
			}

			const schemaName = parsedReq.response_format?.json_schema.name;
			switch (schemaName) {
				case "ExtractedJobPosting":
					return buildGeminiCompletionResponse({
						title: "Senior TypeScript Engineer",
						company: "Acme Corp",
						seniority: "senior",
						requirements: [
							{
								label: "Distributed systems in TypeScript",
								category: "technical",
								priority: "must_have",
							},
						],
					});
				case "InterviewerPersonaDraft":
					return buildGeminiCompletionResponse({
						displayName: "Marina Costa",
						roleTitle: "Staff Engineer",
						communicationStyle: "Direct, calm, and structured.",
						backgroundSummary: "12 years designing backend TypeScript systems.",
						focusCriteria: ["req_1"],
						openingQuestion:
							"Walk me through the hardest TypeScript outage you debugged.",
						probingRules: ["Ask for concrete latency and throughput metrics."],
					});
				case "EvaluationDraft":
					return buildGeminiCompletionResponse({
						summary: "Strong debugging methodology with clear production focus.",
						criteriaScores: [
							{
								criterionId: "req_1",
								score: 4,
								strengths: ["Identified production bottleneck quickly."],
								gaps: ["Could share before/after p99 latency numbers."],
								citations: [
									{
										turnId: capturedCandidateTurnId,
										quote: "isolated an event loop stall using CPU flamegraphs",
									},
									{
										turnId: "turn_invalid_hallucinated",
										quote: "should be filtered out",
									},
								],
								rewriteSuggestion:
									"Include concrete p95/p99 latency improvements after the fix.",
							},
						],
					});
				default:
					return new Response("Unexpected schema", { status: 400 });
			}
		};

		vi.stubGlobal("fetch", fakeFetch);

		const ingestRes = await ingestJobPost(
			buildJsonPostRequest("http://localhost/api/jobs/ingest", {
				kind: "text",
				rawText:
					"Senior TypeScript Engineer at Acme Corp. Build distributed systems.",
			}),
		);
		expect(ingestRes.status).toBe(200);
		const ingestOutcome = IngestJobOutcomeSchema.parse(await ingestRes.json());
		expect(ingestOutcome.kind).toBe("ok");
		if (ingestOutcome.kind !== "ok") {
			return;
		}

		const personaRes = await generatePersonaPost(
			buildJsonPostRequest("http://localhost/api/personas/generate", {
				job: ingestOutcome.job,
				traits: SAMPLE_TRAITS,
			}),
		);
		expect(personaRes.status).toBe(200);
		const persona = InterviewerPersonaSchema.parse(await personaRes.json());
		expect(persona.jobId).toBe(ingestOutcome.job.id);

		const sessionRes = await createSessionPost(
			buildJsonPostRequest("http://localhost/api/sessions", {
				job: ingestOutcome.job,
				persona,
				maxTurns: 6,
			}),
		);
		expect(sessionRes.status).toBe(201);
		const created = CreateSessionResponseSchema.parse(await sessionRes.json());
		expect(created.session.jobId).toBe(ingestOutcome.job.id);
		expect(created.session.personaId).toBe(persona.id);
		expect(created.openingTurn.content).toBe(persona.openingQuestion);

		const turnRes = await submitTurnPost(
			buildJsonPostRequest(
				`http://localhost/api/sessions/${created.session.id}/turns`,
				{
					job: ingestOutcome.job,
					persona,
					session: created.session,
					turns: [created.openingTurn],
					clientTurnId: "client-turn-1",
					candidateMessage:
						"I isolated an event loop stall using CPU flamegraphs and reduced p99 latency.",
				},
			),
			{ params: Promise.resolve({ id: created.session.id }) },
		);
		expect(turnRes.status).toBe(200);
		expect(turnRes.headers.get("Content-Type")).toContain("text/event-stream");

		const sseEvents = parseSseStreamText(await turnRes.text());
		const tokenEvents = sseEvents.filter((event) => event.type === "token");
		const expressionEvent = sseEvents.find(
			(event) => event.type === "expression",
		);
		const doneEvent = sseEvents.find((event) => event.type === "done");

		expect(tokenEvents.length).toBeGreaterThan(0);
		expect(expressionEvent?.type).toBe("expression");
		if (expressionEvent?.type === "expression") {
			expect(expressionEvent.data.expression).toBe("impressed");
		}
		expect(doneEvent?.type).toBe("done");
		if (doneEvent?.type !== "done") {
			return;
		}

		expect(doneEvent.data.idempotent).toBe(false);
		expect(doneEvent.data.candidateTurn.speaker).toBe("candidate");
		expect(doneEvent.data.interviewerTurn.speaker).toBe("interviewer");
		if (doneEvent.data.interviewerTurn.speaker === "interviewer") {
			expect(doneEvent.data.interviewerTurn.expression).toBe("impressed");
			expect(doneEvent.data.interviewerTurn.content).not.toContain(
				"[EXPRESSION:",
			);
		}
		expect(doneEvent.data.session.kind).toBe("in_progress");
		if (doneEvent.data.session.kind === "in_progress") {
			expect(doneEvent.data.session.turnCount).toBe(1);
		}

		capturedCandidateTurnId = doneEvent.data.candidateTurn.id;
		const fullTurns: readonly InterviewTurn[] = [
			created.openingTurn,
			doneEvent.data.candidateTurn,
			doneEvent.data.interviewerTurn,
		];

		const evalRes = await evaluateSessionPost(
			buildJsonPostRequest(
				`http://localhost/api/sessions/${created.session.id}/evaluate`,
				{
					job: ingestOutcome.job,
					persona,
					session: doneEvent.data.session,
					turns: fullTurns,
				},
			),
			{ params: Promise.resolve({ id: created.session.id }) },
		);
		expect(evalRes.status).toBe(200);
		const report = EvaluationReportSchema.parse(await evalRes.json());
		expect(report.sessionId).toBe(created.session.id);
		expect(report.overallScore).toBe(4);
		expect(report.criteriaScores[0]?.citations).toHaveLength(1);
		expect(report.criteriaScores[0]?.citations[0]?.turnId).toBe(
			capturedCandidateTurnId,
		);
	});

	it("returns HTTP 503 with structured JSON when LlmError has configuration_error", async () => {
		process.env.LLM_PROVIDER = "fake";

		const ingestRes = await ingestJobPost(
			buildJsonPostRequest("http://localhost/api/jobs/ingest", {
				kind: "text",
				rawText: "Senior TypeScript Engineer at Acme Corp.",
			}),
		);
		expect(ingestRes.status).toBe(503);
		const ingestError = ApiErrorResponseSchema.parse(await ingestRes.json());
		expect(ingestError.code).toBe("configuration_error");

		const personaRes = await generatePersonaPost(
			buildJsonPostRequest("http://localhost/api/personas/generate", {
				job: SAMPLE_JOB,
				traits: SAMPLE_TRAITS,
			}),
		);
		expect(personaRes.status).toBe(503);
		const personaError = ApiErrorResponseSchema.parse(await personaRes.json());
		expect(personaError.code).toBe("configuration_error");

		const evalRes = await evaluateSessionPost(
			buildJsonPostRequest(
				`http://localhost/api/sessions/${SAMPLE_SESSION.id}/evaluate`,
				{
					job: SAMPLE_JOB,
					persona: SAMPLE_PERSONA,
					session: SAMPLE_SESSION,
					turns: SAMPLE_TURNS,
				},
			),
			{ params: Promise.resolve({ id: SAMPLE_SESSION.id }) },
		);
		expect(evalRes.status).toBe(503);
		const evalError = ApiErrorResponseSchema.parse(await evalRes.json());
		expect(evalError.code).toBe("configuration_error");
	});

	it("returns HTTP 502 with structured JSON when upstream LLM provider fails", async () => {
		process.env.GEMINI_API_KEY = "test-gemini-key";

		const failingFetch: typeof fetch = async () =>
			new Response("upstream failure", { status: 500 });
		vi.stubGlobal("fetch", failingFetch);

		const ingestRes = await ingestJobPost(
			buildJsonPostRequest("http://localhost/api/jobs/ingest", {
				kind: "text",
				rawText: "Senior TypeScript Engineer at Acme Corp.",
			}),
		);
		expect(ingestRes.status).toBe(502);
		const ingestError = ApiErrorResponseSchema.parse(await ingestRes.json());
		expect(ingestError.code).toBe("http_error");

		const personaRes = await generatePersonaPost(
			buildJsonPostRequest("http://localhost/api/personas/generate", {
				job: SAMPLE_JOB,
				traits: SAMPLE_TRAITS,
			}),
		);
		expect(personaRes.status).toBe(502);
		const personaError = ApiErrorResponseSchema.parse(await personaRes.json());
		expect(personaError.code).toBe("http_error");

		const evalRes = await evaluateSessionPost(
			buildJsonPostRequest(
				`http://localhost/api/sessions/${SAMPLE_SESSION.id}/evaluate`,
				{
					job: SAMPLE_JOB,
					persona: SAMPLE_PERSONA,
					session: SAMPLE_SESSION,
					turns: SAMPLE_TURNS,
				},
			),
			{ params: Promise.resolve({ id: SAMPLE_SESSION.id }) },
		);
		expect(evalRes.status).toBe(502);
		const evalError = ApiErrorResponseSchema.parse(await evalRes.json());
		expect(evalError.code).toBe("http_error");
	});
});
