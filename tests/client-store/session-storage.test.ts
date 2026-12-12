import { describe, expect, it } from "vitest";
import {
	StoredSessionBundleSchema,
	deleteSessionBundle,
	listRecentSessions,
	loadSessionBundle,
	saveSessionBundle,
	summarizeSessionBundle,
	type StorageLike,
	type StoredSessionBundle,
} from "@/adapters/client-store/session-storage";
import {
	EvaluationReportSchema,
	type EvaluationReport,
} from "@/domain/evaluation";
import {
	parseReportId,
	parseSessionId,
	parseTurnId,
	type SessionId,
} from "@/domain/ids";
import {
	InterviewSessionSchema,
	InterviewTurnSchema,
	type InterviewSession,
	type InterviewTurn,
} from "@/domain/session";
import { PERSONA_PRESETS } from "@/engine/persona/presets";

function createMemoryStorage(): StorageLike {
	const entries = new Map<string, string>();
	return {
		get length() {
			return entries.size;
		},
		key(index: number) {
			return Array.from(entries.keys())[index] ?? null;
		},
		getItem(key: string) {
			return entries.get(key) ?? null;
		},
		setItem(key: string, value: string) {
			entries.set(key, value);
		},
		removeItem(key: string) {
			entries.delete(key);
		},
	};
}

function createThrowingStorage(error: Error): StorageLike {
	return {
		get length(): number {
			throw error;
		},
		key() {
			throw error;
		},
		getItem() {
			throw error;
		},
		setItem() {
			throw error;
		},
		removeItem() {
			throw error;
		},
	};
}

function getBasePreset() {
	const preset = PERSONA_PRESETS[0];
	if (preset === undefined) {
		throw new Error("Expected at least one persona preset.");
	}
	return preset;
}

interface BuildBundleOptions {
	readonly sessionId: string;
	readonly jobTitle?: string;
	readonly company?: string;
	readonly interviewerName?: string;
	readonly session:
		| {
				readonly kind: "in_progress";
				readonly turnCount: number;
				readonly maxTurns: number;
		  }
		| {
				readonly kind: "completed";
				readonly completedAtIso: string;
				readonly reportId?: string | null;
		  };
	readonly turnTimestamps?: readonly string[];
	readonly report?: {
		readonly id: string;
		readonly overallScore: number;
		readonly createdAtIso: string;
	} | null;
}

function buildBundle(options: BuildBundleOptions): StoredSessionBundle {
	const preset = getBasePreset();
	const sessionId: SessionId = parseSessionId(options.sessionId);
	const firstRequirement = preset.job.requirements[0];
	if (firstRequirement === undefined) {
		throw new Error("Expected at least one requirement in base preset.");
	}

	const job = {
		...preset.job,
		title: options.jobTitle ?? preset.job.title,
		company: options.company ?? preset.job.company,
	};
	const persona = {
		...preset.persona,
		displayName: options.interviewerName ?? preset.persona.displayName,
	};

	const session: InterviewSession =
		options.session.kind === "in_progress"
			? InterviewSessionSchema.parse({
					kind: "in_progress",
					id: sessionId,
					jobId: job.id,
					personaId: persona.id,
					phase: "core_questions",
					currentExpression: "neutral",
					turnCount: options.session.turnCount,
					maxTurns: options.session.maxTurns,
				})
			: InterviewSessionSchema.parse({
					kind: "completed",
					id: sessionId,
					jobId: job.id,
					personaId: persona.id,
					completedAtIso: options.session.completedAtIso,
					reportId:
						options.session.reportId != null
							? parseReportId(options.session.reportId)
							: null,
				});

	const turns: InterviewTurn[] = (options.turnTimestamps ?? []).map(
		(createdAtIso, index) =>
			InterviewTurnSchema.parse({
				speaker: "interviewer",
				id: parseTurnId(`turn_${options.sessionId}_${index}`),
				sessionId,
				turnIndex: index,
				phase: "intro",
				content: `Pergunta ${index + 1}`,
				expression: "neutral",
				createdAtIso,
			}),
	);

	const report: EvaluationReport | null =
		options.report != null
			? EvaluationReportSchema.parse({
					id: parseReportId(options.report.id),
					sessionId,
					jobId: job.id,
					personaId: persona.id,
					overallScore: options.report.overallScore,
					summary: "Boa estrutura técnica com exemplos claros.",
					criteriaScores: [
						{
							criterionId: firstRequirement.id,
							score: 4,
							strengths: ["Explicação objetiva"],
							gaps: ["Poderia aprofundar em métricas"],
							citations: [],
							rewriteSuggestion: "Adicione métricas de latência e vazão.",
						},
					],
					createdAtIso: options.report.createdAtIso,
				})
			: null;

	return StoredSessionBundleSchema.parse({
		job,
		persona,
		session,
		turns,
		report,
	});
}

describe("session-storage", () => {
	it("saves and reloads a valid session bundle using StorageLike", () => {
		const storage = createMemoryStorage();
		const bundle = buildBundle({
			sessionId: "sess_roundtrip",
			session: { kind: "in_progress", turnCount: 2, maxTurns: 10 },
			turnTimestamps: ["2026-03-01T10:00:00.000Z"],
		});

		saveSessionBundle(bundle, storage);

		expect(loadSessionBundle("sess_roundtrip", storage)).toEqual(bundle);
		expect(loadSessionBundle("sess_missing", storage)).toBeNull();
	});

	it("lists only valid interview_sim_session_ entries and skips unrelated, malformed, or invalid items", () => {
		const storage = createMemoryStorage();
		const validBundle = buildBundle({
			sessionId: "sess_valid",
			jobTitle: "Engenheiro Backend",
			company: "Acme Corp",
			interviewerName: "Carlos Silva",
			session: { kind: "in_progress", turnCount: 3, maxTurns: 10 },
			turnTimestamps: ["2026-03-01T12:00:00.000Z"],
		});

		storage.setItem("unrelated_key", JSON.stringify({ hello: "world" }));
		storage.setItem("interview_sim_session_corrupt_json", "{not-json");
		storage.setItem(
			"interview_sim_session_invalid_schema",
			JSON.stringify({ session: { id: "bad" } }),
		);
		saveSessionBundle(validBundle, storage);

		const summaries = listRecentSessions(storage);

		expect(summaries).toEqual([
			{
				sessionId: parseSessionId("sess_valid"),
				jobTitle: "Engenheiro Backend",
				company: "Acme Corp",
				interviewerName: "Carlos Silva",
				status: { kind: "in_progress", turnCount: 3, maxTurns: 10 },
				lastActivityIso: "2026-03-01T12:00:00.000Z",
			},
		]);
	});

	it("orders sessions newest lastActivityIso first across turns, completion, and report timestamps", () => {
		const storage = createMemoryStorage();
		const oldest = buildBundle({
			sessionId: "sess_oldest",
			session: { kind: "in_progress", turnCount: 1, maxTurns: 8 },
			turnTimestamps: ["2026-03-01T08:00:00.000Z"],
		});
		const middle = buildBundle({
			sessionId: "sess_middle",
			session: {
				kind: "completed",
				completedAtIso: "2026-03-02T09:30:00.000Z",
				reportId: null,
			},
			turnTimestamps: ["2026-03-02T09:00:00.000Z"],
		});
		const newest = buildBundle({
			sessionId: "sess_newest",
			session: {
				kind: "completed",
				completedAtIso: "2026-03-02T10:00:00.000Z",
				reportId: "rep_newest",
			},
			turnTimestamps: ["2026-03-02T09:45:00.000Z"],
			report: {
				id: "rep_newest",
				overallScore: 4.4,
				createdAtIso: "2026-03-03T14:15:00.000Z",
			},
		});

		saveSessionBundle(oldest, storage);
		saveSessionBundle(newest, storage);
		saveSessionBundle(middle, storage);

		const summaries = listRecentSessions(storage);

		expect(summaries.map((item) => item.sessionId)).toEqual([
			parseSessionId("sess_newest"),
			parseSessionId("sess_middle"),
			parseSessionId("sess_oldest"),
		]);
		expect(summaries.map((item) => item.lastActivityIso)).toEqual([
			"2026-03-03T14:15:00.000Z",
			"2026-03-02T09:30:00.000Z",
			"2026-03-01T08:00:00.000Z",
		]);
	});

	it("projects in_progress, completed_without_report, and evaluated statuses accurately", () => {
		const inProgress = buildBundle({
			sessionId: "sess_in_progress",
			session: { kind: "in_progress", turnCount: 4, maxTurns: 10 },
			turnTimestamps: [
				"2026-03-01T10:00:00.000Z",
				"2026-03-01T10:05:00.000Z",
			],
		});
		const completedNoReport = buildBundle({
			sessionId: "sess_no_report",
			session: {
				kind: "completed",
				completedAtIso: "2026-03-01T11:00:00.000Z",
				reportId: null,
			},
			turnTimestamps: ["2026-03-01T10:40:00.000Z"],
		});
		const evaluated = buildBundle({
			sessionId: "sess_evaluated",
			session: {
				kind: "completed",
				completedAtIso: "2026-03-01T12:00:00.000Z",
				reportId: "rep_1",
			},
			turnTimestamps: ["2026-03-01T11:50:00.000Z"],
			report: {
				id: "rep_1",
				overallScore: 4.5,
				createdAtIso: "2026-03-01T12:02:00.000Z",
			},
		});

		expect(summarizeSessionBundle(inProgress).status).toEqual({
			kind: "in_progress",
			turnCount: 4,
			maxTurns: 10,
		});
		expect(summarizeSessionBundle(inProgress).lastActivityIso).toBe(
			"2026-03-01T10:05:00.000Z",
		);

		expect(summarizeSessionBundle(completedNoReport).status).toEqual({
			kind: "completed_without_report",
			completedAtIso: "2026-03-01T11:00:00.000Z",
		});

		expect(summarizeSessionBundle(evaluated).status).toEqual({
			kind: "evaluated",
			completedAtIso: "2026-03-01T12:00:00.000Z",
			overallScore: 4.5,
		});
	});

	it("treats an in_progress session with an attached report as evaluated using report createdAtIso", () => {
		const bundle = buildBundle({
			sessionId: "sess_in_progress_with_report",
			session: { kind: "in_progress", turnCount: 6, maxTurns: 10 },
			turnTimestamps: ["2026-03-01T10:00:00.000Z"],
			report: {
				id: "rep_early",
				overallScore: 3.6,
				createdAtIso: "2026-03-01T10:30:00.000Z",
			},
		});

		const summary = summarizeSessionBundle(bundle);

		expect(summary.status).toEqual({
			kind: "evaluated",
			completedAtIso: "2026-03-01T10:30:00.000Z",
			overallScore: 3.6,
		});
		expect(summary.lastActivityIso).toBe("2026-03-01T10:30:00.000Z");
	});

	it("falls back to empty lastActivityIso when no timestamps exist", () => {
		const bundle = buildBundle({
			sessionId: "sess_no_timestamps",
			session: { kind: "in_progress", turnCount: 0, maxTurns: 10 },
			turnTimestamps: [],
		});

		expect(summarizeSessionBundle(bundle).lastActivityIso).toBe("");
	});

	it("removes deleted sessions from subsequent listRecentSessions and loadSessionBundle calls", () => {
		const storage = createMemoryStorage();
		const first = buildBundle({
			sessionId: "sess_keep",
			session: { kind: "in_progress", turnCount: 1, maxTurns: 10 },
			turnTimestamps: ["2026-03-01T10:00:00.000Z"],
		});
		const second = buildBundle({
			sessionId: "sess_delete",
			session: { kind: "in_progress", turnCount: 2, maxTurns: 10 },
			turnTimestamps: ["2026-03-01T11:00:00.000Z"],
		});

		saveSessionBundle(first, storage);
		saveSessionBundle(second, storage);
		deleteSessionBundle("sess_delete", storage);

		expect(loadSessionBundle("sess_delete", storage)).toBeNull();
		expect(listRecentSessions(storage).map((item) => item.sessionId)).toEqual([
			parseSessionId("sess_keep"),
		]);
	});

	it("returns safe fallbacks on read and delete when storage throws, while propagating save errors", () => {
		const storageError = new DOMException("Blocked storage", "SecurityError");
		const throwingStorage = createThrowingStorage(storageError);
		const bundle = buildBundle({
			sessionId: "sess_blocked",
			session: { kind: "in_progress", turnCount: 1, maxTurns: 10 },
			turnTimestamps: ["2026-03-01T10:00:00.000Z"],
		});

		expect(listRecentSessions(throwingStorage)).toEqual([]);
		expect(loadSessionBundle("sess_blocked", throwingStorage)).toBeNull();
		expect(() =>
			deleteSessionBundle("sess_blocked", throwingStorage),
		).not.toThrow();
		expect(() => saveSessionBundle(bundle, throwingStorage)).toThrow(
			storageError,
		);

		const getItemThrowingStorage: StorageLike = {
			length: 1,
			key() {
				return "interview_sim_session_sess_blocked";
			},
			getItem() {
				throw storageError;
			},
			setItem() {
				throw storageError;
			},
			removeItem() {
				throw storageError;
			},
		};
		expect(listRecentSessions(getItemThrowingStorage)).toEqual([]);
	});

	it("skips valid bundles stored under non-canonical prefixed keys", () => {
		const storage = createMemoryStorage();
		const realBundle = buildBundle({
			sessionId: "sess_real",
			session: { kind: "in_progress", turnCount: 2, maxTurns: 10 },
			turnTimestamps: ["2026-03-01T12:00:00.000Z"],
		});

		storage.setItem(
			"interview_sim_session_backup",
			JSON.stringify(realBundle),
		);

		expect(listRecentSessions(storage)).toEqual([]);

		saveSessionBundle(realBundle, storage);

		expect(listRecentSessions(storage).map((item) => item.sessionId)).toEqual([
			parseSessionId("sess_real"),
		]);
	});
});
