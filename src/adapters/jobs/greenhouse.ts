import { z } from "zod";
import { htmlToText } from "./html-to-text";

const DEFAULT_TIMEOUT_MS = 10_000;

const GreenhouseJobResponseSchema = z.object({
	title: z.string().trim().min(1),
	content: z.string().optional().default(""),
	company_name: z.string().trim().min(1).optional(),
});

export type AtsFetchResult =
	| {
			readonly kind: "ok";
			readonly title: string;
			readonly company: string;
			readonly rawText: string;
	  }
	| {
			readonly kind: "err";
			readonly reason: "ats_fetch_failed" | "ats_parse_failed";
			readonly message: string;
	  };

export interface FetchGreenhouseJobOptions {
	readonly boardToken: string;
	readonly externalId: string;
	readonly fetchImpl?: typeof fetch;
	readonly timeoutMs?: number;
}

/**
 * Fetches and parses a job posting from Greenhouse's public Job Board API.
 */
export async function fetchGreenhouseJob(
	options: FetchGreenhouseJobOptions,
): Promise<AtsFetchResult> {
	const fetchFn = options.fetchImpl ?? fetch;
	const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
	const endpoint = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(options.boardToken)}/jobs/${encodeURIComponent(options.externalId)}?content=true`;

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
			message: `Failed to fetch Greenhouse job: ${message}`,
		};
	}

	if (!response.ok) {
		return {
			kind: "err",
			reason: "ats_fetch_failed",
			message: `Greenhouse API returned HTTP ${response.status}.`,
		};
	}

	let rawJson: unknown;
	try {
		rawJson = await response.json();
	} catch {
		return {
			kind: "err",
			reason: "ats_parse_failed",
			message: "Greenhouse API returned invalid JSON.",
		};
	}

	const parsed = GreenhouseJobResponseSchema.safeParse(rawJson);
	if (!parsed.success) {
		return {
			kind: "err",
			reason: "ats_parse_failed",
			message: "Greenhouse job payload failed schema validation.",
		};
	}

	const bodyText = htmlToText(parsed.data.content);
	if (bodyText.length === 0) {
		return {
			kind: "err",
			reason: "ats_parse_failed",
			message: "Greenhouse job description was empty.",
		};
	}

	return {
		kind: "ok",
		title: parsed.data.title,
		company: parsed.data.company_name ?? options.boardToken,
		rawText: `${parsed.data.title}\n\n${bodyText}`,
	};
}
