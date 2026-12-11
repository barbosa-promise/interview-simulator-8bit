import { z } from "zod";
import { EvaluationReportSchema } from "@/domain/evaluation";
import { parseSessionId, parseTurnId } from "@/domain/ids";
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

export interface CreateLocalSessionBundleInput {
	readonly job: JobPosting;
	readonly persona: InterviewerPersona;
	readonly maxTurns?: number;
}

function getStorageKey(sessionId: string): string {
	return `${STORAGE_KEY_PREFIX}${sessionId}`;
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

export function saveSessionBundle(bundle: StoredSessionBundle): void {
	if (typeof window === "undefined") {
		return;
	}
	window.localStorage.setItem(
		getStorageKey(bundle.session.id),
		JSON.stringify(bundle),
	);
}

export function startLocalSession(
	input: CreateLocalSessionBundleInput,
): StoredSessionBundle {
	const bundle = createLocalSessionBundle(input);
	saveSessionBundle(bundle);
	return bundle;
}

export function loadSessionBundle(
	sessionId: string,
): StoredSessionBundle | null {
	if (typeof window === "undefined") {
		return null;
	}
	const raw = window.localStorage.getItem(getStorageKey(sessionId));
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
