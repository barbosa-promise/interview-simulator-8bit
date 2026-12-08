import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import {
	EvaluationReportSchema,
	type EvaluationReport,
} from "../../domain/evaluation";
import type { JobId, PersonaId, SessionId } from "../../domain/ids";
import { JobPostingSchema, type JobPosting } from "../../domain/job";
import {
	InterviewerPersonaSchema,
	type InterviewerPersona,
} from "../../domain/persona";
import {
	InterviewSessionSchema,
	InterviewTurnSchema,
	type InterviewSession,
	type InterviewTurn,
} from "../../domain/session";
import { runMigrations } from "./migrations";

export const DEFAULT_DB_PATH = "data/interview-simulator.db";

function resolveDefaultDbPath(): string {
	const envPath = process.env.SQLITE_DB_PATH?.trim();
	return envPath && envPath.length > 0 ? envPath : DEFAULT_DB_PATH;
}

const RawJsonRowSchema = z.object({
	data_json: z.string(),
});

function parseRow<TSchema extends z.ZodTypeAny>(
	row: unknown,
	schema: TSchema,
): z.infer<TSchema> | null {
	if (row === undefined || row === null) {
		return null;
	}
	const raw = RawJsonRowSchema.parse(row);
	const parsedJson: unknown = JSON.parse(raw.data_json);
	return schema.parse(parsedJson);
}

export class SqliteStore {
	private readonly db: DatabaseSync;

	constructor(dbPath: string = resolveDefaultDbPath()) {
		if (dbPath !== ":memory:") {
			mkdirSync(dirname(dbPath), { recursive: true });
		}
		this.db = new DatabaseSync(dbPath);
		runMigrations(this.db);
	}

	saveJob(job: JobPosting): void {
		const validated = JobPostingSchema.parse(job);
		const nowIso = new Date().toISOString();
		const stmt = this.db.prepare(
			`INSERT INTO jobs (id, data_json, created_at_iso)
			 VALUES (?, ?, ?)
			 ON CONFLICT(id) DO UPDATE SET
				data_json = excluded.data_json`,
		);
		stmt.run(validated.id, JSON.stringify(validated), nowIso);
	}

	getJob(id: JobId): JobPosting | null {
		const stmt = this.db.prepare("SELECT data_json FROM jobs WHERE id = ?");
		const row = stmt.get(id);
		return parseRow(row, JobPostingSchema);
	}

	savePersona(persona: InterviewerPersona): void {
		const validated = InterviewerPersonaSchema.parse(persona);
		const nowIso = new Date().toISOString();
		const stmt = this.db.prepare(
			`INSERT INTO personas (id, job_id, data_json, created_at_iso)
			 VALUES (?, ?, ?, ?)
			 ON CONFLICT(id) DO UPDATE SET
				job_id = excluded.job_id,
				data_json = excluded.data_json`,
		);
		stmt.run(validated.id, validated.jobId, JSON.stringify(validated), nowIso);
	}

	getPersona(id: PersonaId): InterviewerPersona | null {
		const stmt = this.db.prepare("SELECT data_json FROM personas WHERE id = ?");
		const row = stmt.get(id);
		return parseRow(row, InterviewerPersonaSchema);
	}

	createSession(session: InterviewSession): void {
		const validated = InterviewSessionSchema.parse(session);
		const nowIso = new Date().toISOString();
		const stmt = this.db.prepare(
			`INSERT INTO sessions (id, job_id, persona_id, kind, data_json, updated_at_iso)
			 VALUES (?, ?, ?, ?, ?, ?)`,
		);
		stmt.run(
			validated.id,
			validated.jobId,
			validated.personaId,
			validated.kind,
			JSON.stringify(validated),
			nowIso,
		);
	}

	getSession(id: SessionId): InterviewSession | null {
		const stmt = this.db.prepare("SELECT data_json FROM sessions WHERE id = ?");
		const row = stmt.get(id);
		return parseRow(row, InterviewSessionSchema);
	}

	updateSession(session: InterviewSession): void {
		const validated = InterviewSessionSchema.parse(session);
		const nowIso = new Date().toISOString();
		const stmt = this.db.prepare(
			`UPDATE sessions
			 SET kind = ?, data_json = ?, updated_at_iso = ?
			 WHERE id = ?`,
		);
		const result = stmt.run(
			validated.kind,
			JSON.stringify(validated),
			nowIso,
			validated.id,
		);
		if (result.changes === 0) {
			throw new Error(`Session not found for update: ${validated.id}`);
		}
	}

	appendTurn(turn: InterviewTurn, clientTurnId?: string): void {
		const validated = InterviewTurnSchema.parse(turn);
		const stmt = this.db.prepare(
			`INSERT INTO turns (id, session_id, turn_index, speaker, client_turn_id, data_json, created_at_iso)
			 VALUES (?, ?, ?, ?, ?, ?, ?)`,
		);
		stmt.run(
			validated.id,
			validated.sessionId,
			validated.turnIndex,
			validated.speaker,
			clientTurnId ?? null,
			JSON.stringify(validated),
			validated.createdAtIso,
		);
	}

	listTurns(sessionId: SessionId): readonly InterviewTurn[] {
		const stmt = this.db.prepare(
			`SELECT data_json FROM turns
			 WHERE session_id = ?
			 ORDER BY turn_index ASC`,
		);
		const rows = stmt.all(sessionId);
		const turns: InterviewTurn[] = [];
		for (const row of rows) {
			const parsed = parseRow(row, InterviewTurnSchema);
			if (parsed !== null) {
				turns.push(parsed);
			}
		}
		return turns;
	}

	findTurnByClientTurnId(
		sessionId: SessionId,
		clientTurnId: string,
	): InterviewTurn | null {
		const stmt = this.db.prepare(
			`SELECT data_json FROM turns
			 WHERE session_id = ? AND client_turn_id = ?`,
		);
		const row = stmt.get(sessionId, clientTurnId);
		return parseRow(row, InterviewTurnSchema);
	}

	saveReport(report: EvaluationReport): void {
		const validated = EvaluationReportSchema.parse(report);
		const stmt = this.db.prepare(
			`INSERT INTO reports (id, session_id, data_json, created_at_iso)
			 VALUES (?, ?, ?, ?)
			 ON CONFLICT(session_id) DO UPDATE SET
				id = excluded.id,
				data_json = excluded.data_json,
				created_at_iso = excluded.created_at_iso`,
		);
		stmt.run(
			validated.id,
			validated.sessionId,
			JSON.stringify(validated),
			validated.createdAtIso,
		);
	}

	getReportBySessionId(sessionId: SessionId): EvaluationReport | null {
		const stmt = this.db.prepare(
			"SELECT data_json FROM reports WHERE session_id = ?",
		);
		const row = stmt.get(sessionId);
		return parseRow(row, EvaluationReportSchema);
	}

	close(): void {
		this.db.close();
	}
}
