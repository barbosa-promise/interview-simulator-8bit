import type { DatabaseSync } from "node:sqlite";

const MIGRATION_STATEMENTS: readonly string[] = [
	`CREATE TABLE IF NOT EXISTS jobs (
		id TEXT PRIMARY KEY,
		data_json TEXT NOT NULL,
		created_at_iso TEXT NOT NULL
	);`,
	`CREATE TABLE IF NOT EXISTS personas (
		id TEXT PRIMARY KEY,
		job_id TEXT NOT NULL,
		data_json TEXT NOT NULL,
		created_at_iso TEXT NOT NULL
	);`,
	`CREATE TABLE IF NOT EXISTS sessions (
		id TEXT PRIMARY KEY,
		job_id TEXT NOT NULL,
		persona_id TEXT NOT NULL,
		kind TEXT NOT NULL,
		data_json TEXT NOT NULL,
		updated_at_iso TEXT NOT NULL
	);`,
	`CREATE TABLE IF NOT EXISTS turns (
		id TEXT PRIMARY KEY,
		session_id TEXT NOT NULL,
		turn_index INTEGER NOT NULL,
		speaker TEXT NOT NULL,
		client_turn_id TEXT,
		data_json TEXT NOT NULL,
		created_at_iso TEXT NOT NULL,
		UNIQUE(session_id, client_turn_id)
	);`,
	`CREATE INDEX IF NOT EXISTS idx_turns_session_index
		ON turns (session_id, turn_index);`,
	`CREATE TABLE IF NOT EXISTS reports (
		id TEXT PRIMARY KEY,
		session_id TEXT NOT NULL UNIQUE,
		data_json TEXT NOT NULL,
		created_at_iso TEXT NOT NULL
	);`,
];

export function runMigrations(db: DatabaseSync): void {
	db.exec("PRAGMA journal_mode = WAL;");
	db.exec("PRAGMA foreign_keys = ON;");
	for (const statement of MIGRATION_STATEMENTS) {
		db.exec(statement);
	}
}
