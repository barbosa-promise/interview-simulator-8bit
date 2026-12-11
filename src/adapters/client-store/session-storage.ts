import { z } from "zod";
import { EvaluationReportSchema } from "@/domain/evaluation";
import { parseSessionId, parseTurnId, type SessionId } from "@/domain/ids";
import { JobPostingSchema, type JobPosting } from "@/domain/job";
import {
	InterviewerPersonaSchema,
	type InterviewerPersona,
} from "@/domain/persona";
import {
	InterviewSessionSchema,
	InterviewTurnSchema,
	createInitialSession,
} from "@/domain/session";

const STORAGE_KEY_PREFIX = "interview_sim_session_";
const DEFAULT_MAX_TURNS = 10;

export type StorageLike = Pick<
	Storage,
	"length" | "key" | "getItem" | "setItem" | "removeItem"
>;

export const StoredSessionBundleSchema = z
	.object({
		job: JobPostingSchema,
		persona: InterviewerPersonaSchema,
		session: InterviewSessionSchema,
		turns: z.array(InterviewTurnSchema).readonly(),
		report: EvaluationReportSchema.nullable(),
	})
	.readonly();

export type StoredSessionBundle = z.infer<typeof StoredSessionBundleSchema>;

export type RecentSessionStatus =
	| {
			readonly kind: "in_progress";
			readonly turnCount: number;
			readonly maxTurns: number;
	  }
	| {
			readonly kind: "completed_without_report";
			readonly completedAtIso: string;
	  }
	| {
			readonly kind: "evaluated";
			readonly completedAtIso: string;
			readonly overallScore: number;
	  };

export interface RecentSessionSummary {
	readonly sessionId: SessionId;
	readonly jobTitle: string;
	readonly company: string;
	readonly interviewerName: string;
	readonly status: RecentSessionStatus;
	readonly lastActivityIso: string;
}

export interface CreateLocalSessionBundleInput {
	readonly job: JobPosting;
	readonly persona: InterviewerPersona;
	readonly maxTurns?: number;
}

function getStorageKey(sessionId: string): string {
	return `${STORAGE_KEY_PREFIX}${sessionId}`;
}

function resolveStorage(storage?: StorageLike): StorageLike | null {
	if (storage !== undefined) {
		return storage;
	}
	if (typeof window === "undefined") {
		return null;
	}
	return window.localStorage;
}

function parseTimestampMs(iso: string): number {
	if (iso.length === 0) {
		return Number.NEGATIVE_INFINITY;
	}
	const parsed = Date.parse(iso);
	return Number.isNaN(parsed) ? Number.NEGATIVE_INFINITY : parsed;
}

function findLatestIsoTimestamp(
	candidates: readonly (string | undefined)[],
): string {
	let bestIso = "";
	let bestMs = Number.NEGATIVE_INFINITY;

	for (const candidate of candidates) {
		if (candidate === undefined) {
			continue;
		}
		const ms = parseTimestampMs(candidate);
		if (ms > bestMs) {
			bestMs = ms;
			bestIso = candidate;
		}
	}

	return bestIso;
}

function deriveRecentSessionStatus(
	bundle: StoredSessionBundle,
): RecentSessionStatus {
	const { session, report } = bundle;

	switch (session.kind) {
		case "in_progress":
			if (report !== null) {
				return {
					kind: "evaluated",
					completedAtIso: report.createdAtIso,
					overallScore: report.overallScore,
				};
			}
			return {
				kind: "in_progress",
				turnCount: session.turnCount,
				maxTurns: session.maxTurns,
			};
		case "completed":
			if (report !== null) {
				return {
					kind: "evaluated",
					completedAtIso: session.completedAtIso,
					overallScore: report.overallScore,
				};
			}
			return {
				kind: "completed_without_report",
				completedAtIso: session.completedAtIso,
			};
		default: {
			const _exhaustive: never = session;
			return _exhaustive;
		}
	}
}

function compareRecentSessions(
	a: RecentSessionSummary,
	b: RecentSessionSummary,
): number {
	const timeA = parseTimestampMs(a.lastActivityIso);
	const timeB = parseTimestampMs(b.lastActivityIso);
	if (timeA !== timeB) {
		return timeB > timeA ? 1 : -1;
	}
	if (a.lastActivityIso !== b.lastActivityIso) {
		return b.lastActivityIso.localeCompare(a.lastActivityIso);
	}
	return a.sessionId.localeCompare(b.sessionId);
}

export function summarizeSessionBundle(
	bundle: StoredSessionBundle,
): RecentSessionSummary {
	const timestampCandidates: (string | undefined)[] = [
		bundle.report?.createdAtIso,
		bundle.session.kind === "completed"
			? bundle.session.completedAtIso
			: undefined,
	];
	for (const turn of bundle.turns) {
		timestampCandidates.push(turn.createdAtIso);
	}

	return {
		sessionId: bundle.session.id,
		jobTitle: bundle.job.title,
		company: bundle.job.company,
		interviewerName: bundle.persona.displayName,
		status: deriveRecentSessionStatus(bundle),
		lastActivityIso: findLatestIsoTimestamp(timestampCandidates),
	};
}

export function createLocalSessionBundle(
	input: CreateLocalSessionBundleInput,
): StoredSessionBundle {
	const { job, persona, maxTurns = DEFAULT_MAX_TURNS } = input;
	const sessionId = parseSessionId(`sess_${crypto.randomUUID()}`);
	const session = createInitialSession({
		id: sessionId,
		jobId: job.id,
		personaId: persona.id,
		maxTurns,
	});

	const openingTurn = InterviewTurnSchema.parse({
		speaker: "interviewer",
		id: parseTurnId(`turn_${crypto.randomUUID()}`),
		sessionId,
		turnIndex: 0,
		phase: session.phase,
		content: persona.openingQuestion,
		expression: session.currentExpression,
		createdAtIso: new Date().toISOString(),
	});

	return StoredSessionBundleSchema.parse({
		job,
		persona,
		session,
		turns: [openingTurn],
		report: null,
	});
}

export function saveSessionBundle(
	bundle: StoredSessionBundle,
	storage?: StorageLike,
): void {
	const targetStorage = resolveStorage(storage);
	if (targetStorage === null) {
		return;
	}
	targetStorage.setItem(
		getStorageKey(bundle.session.id),
		JSON.stringify(bundle),
	);
}

export function startLocalSession(
	input: CreateLocalSessionBundleInput,
	storage?: StorageLike,
): StoredSessionBundle {
	const bundle = createLocalSessionBundle(input);
	saveSessionBundle(bundle, storage);
	return bundle;
}

export function loadSessionBundle(
	sessionId: string,
	storage?: StorageLike,
): StoredSessionBundle | null {
	const targetStorage = resolveStorage(storage);
	if (targetStorage === null) {
		return null;
	}
	const raw = targetStorage.getItem(getStorageKey(sessionId));
	if (raw === null) {
		return null;
	}

	let parsedJson: unknown;
	try {
		parsedJson = JSON.parse(raw);
	} catch {
		return null;
	}

	const parsed = StoredSessionBundleSchema.safeParse(parsedJson);
	return parsed.success ? parsed.data : null;
}

export function listRecentSessions(
	storage?: StorageLike,
): readonly RecentSessionSummary[] {
	const targetStorage = resolveStorage(storage);
	if (targetStorage === null) {
		return [];
	}

	const bySessionId = new Map<SessionId, RecentSessionSummary>();

	for (let index = 0; index < targetStorage.length; index += 1) {
		const key = targetStorage.key(index);
		if (key === null || !key.startsWith(STORAGE_KEY_PREFIX)) {
			continue;
		}

		const raw = targetStorage.getItem(key);
		if (raw === null) {
			continue;
		}

		let parsedJson: unknown;
		try {
			parsedJson = JSON.parse(raw);
		} catch {
			continue;
		}

		const parsed = StoredSessionBundleSchema.safeParse(parsedJson);
		if (!parsed.success) {
			continue;
		}

		const summary = summarizeSessionBundle(parsed.data);
		const existing = bySessionId.get(summary.sessionId);
		if (
			existing === undefined ||
			compareRecentSessions(summary, existing) < 0
		) {
			bySessionId.set(summary.sessionId, summary);
		}
	}

	return Array.from(bySessionId.values()).sort(compareRecentSessions);
}

export function deleteSessionBundle(
	sessionId: string,
	storage?: StorageLike,
): void {
	const targetStorage = resolveStorage(storage);
	if (targetStorage === null) {
		return;
	}
	targetStorage.removeItem(getStorageKey(sessionId));
}
