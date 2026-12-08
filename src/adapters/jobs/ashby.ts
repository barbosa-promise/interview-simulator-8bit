import { z } from "zod";
import type { AtsFetchResult } from "./greenhouse";
import { htmlToText } from "./html-to-text";

const DEFAULT_TIMEOUT_MS = 10_000;

const AshbyJobSchema = z.object({
	id: z.string().trim().min(1),
	title: z.string().trim().min(1),
	descriptionPlain: z.string().optional(),
	descriptionHtml: z.string().optional(),
});

const AshbyBoardResponseSchema = z.object({
	jobs: z.array(AshbyJobSchema),
});

export interface FetchAshbyJobOptions {
	readonly boardName: string;
	readonly externalId: string;
	readonly fetchImpl?: typeof fetch;
	readonly timeoutMs?: number;
}

/**
 * Fetches and parses a job posting from Ashby's public Posting API.
 */
export async function fetchAshbyJob(
	options: FetchAshbyJobOptions,
): Promise<AtsFetchResult> {
	const fetchFn = options.fetchImpl ?? fetch;
	const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
	const endpoint = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(options.boardName)}?includeCompensation=true`;

	let response: Response;
	try {
		response = await fetchFn(endpoint, {
			method: "GET",
			headers: { Accept: "application/json" },
			signal: AbortSignal.timeout(timeoutMs),
		});
	} catch (error) {
		const message =
			error instanceof Error ? error.message : "Unknown network error";
		return {
			kind: "err",
			reason: "ats_fetch_failed",
			message: `Failed to fetch Ashby job: ${message}`,
		};
	}

	if (!response.ok) {
		return {
			kind: "err",
			reason: "ats_fetch_failed",
			message: `Ashby API returned HTTP ${response.status}.`,
		};
	}

	let rawJson: unknown;
	try {
		rawJson = await response.json();
	} catch {
		return {
			kind: "err",
			reason: "ats_parse_failed",
			message: "Ashby API returned invalid JSON.",
		};
	}

	const parsed = AshbyBoardResponseSchema.safeParse(rawJson);
	if (!parsed.success) {
		return {
			kind: "err",
			reason: "ats_parse_failed",
			message: "Ashby board payload failed schema validation.",
		};
	}

	const job = parsed.data.jobs.find((item) => item.id === options.externalId);
	if (!job) {
		return {
			kind: "err",
			reason: "ats_parse_failed",
			message: `Ashby job "${options.externalId}" was not found on board "${options.boardName}".`,
		};
	}

	const bodyText =
		job.descriptionPlain?.trim() || htmlToText(job.descriptionHtml ?? "");
	if (bodyText.length === 0) {
		return {
			kind: "err",
			reason: "ats_parse_failed",
			message: "Ashby job description was empty.",
		};
	}

	return {
		kind: "ok",
		title: job.title,
		company: options.boardName,
		rawText: `${job.title}\n\n${bodyText}`,
	};
}
