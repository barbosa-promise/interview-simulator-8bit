import { z } from "zod";

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

function isValidIdString(value: unknown): value is string {
	return typeof value === "string" && ID_PATTERN.test(value);
}

export type JobId = string & { readonly __brand: "JobId" };
export type PersonaId = string & { readonly __brand: "PersonaId" };
export type SessionId = string & { readonly __brand: "SessionId" };
export type CriterionId = string & { readonly __brand: "CriterionId" };
export type TurnId = string & { readonly __brand: "TurnId" };
export type ReportId = string & { readonly __brand: "ReportId" };

export function isJobId(value: unknown): value is JobId {
	return isValidIdString(value);
}

export function isPersonaId(value: unknown): value is PersonaId {
	return isValidIdString(value);
}

export function isSessionId(value: unknown): value is SessionId {
	return isValidIdString(value);
}

export function isCriterionId(value: unknown): value is CriterionId {
	return isValidIdString(value);
}

export function isTurnId(value: unknown): value is TurnId {
	return isValidIdString(value);
}

export function isReportId(value: unknown): value is ReportId {
	return isValidIdString(value);
}

export const JobIdSchema = z
	.string()
	.trim()
	.min(1)
	.max(128)
	.refine(isJobId, { message: "Invalid JobId" });

export const PersonaIdSchema = z
	.string()
	.trim()
	.min(1)
	.max(128)
	.refine(isPersonaId, { message: "Invalid PersonaId" });

export const SessionIdSchema = z
	.string()
	.trim()
	.min(1)
	.max(128)
	.refine(isSessionId, { message: "Invalid SessionId" });

export const CriterionIdSchema = z
	.string()
	.trim()
	.min(1)
	.max(128)
	.refine(isCriterionId, { message: "Invalid CriterionId" });

export const TurnIdSchema = z
	.string()
	.trim()
	.min(1)
	.max(128)
	.refine(isTurnId, { message: "Invalid TurnId" });

export const ReportIdSchema = z
	.string()
	.trim()
	.min(1)
	.max(128)
	.refine(isReportId, { message: "Invalid ReportId" });

export function parseJobId(value: unknown): JobId {
	return JobIdSchema.parse(value);
}

export function parsePersonaId(value: unknown): PersonaId {
	return PersonaIdSchema.parse(value);
}

export function parseSessionId(value: unknown): SessionId {
	return SessionIdSchema.parse(value);
}

export function parseCriterionId(value: unknown): CriterionId {
	return CriterionIdSchema.parse(value);
}

export function parseTurnId(value: unknown): TurnId {
	return TurnIdSchema.parse(value);
}

export function parseReportId(value: unknown): ReportId {
	return ReportIdSchema.parse(value);
}
