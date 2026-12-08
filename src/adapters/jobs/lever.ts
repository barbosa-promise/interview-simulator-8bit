import { z } from "zod";
import type { LeverRegion } from "@/domain/job";
import type { AtsFetchResult } from "./greenhouse";
import { htmlToText } from "./html-to-text";

const DEFAULT_TIMEOUT_MS = 10_000;

const LeverListSectionSchema = z.object({
	text: z.string().optional().default(""),
	content: z.string().optional().default(""),
});

const LeverJobResponseSchema = z.object({
	text: z.string().trim().min(1),
	descriptionPlain: z.string().optional(),
	description: z.string().optional(),
	additionalPlain: z.string().optional(),
	additional: z.string().optional(),
	lists: z.array(LeverListSectionSchema).optional().default([]),
});

export interface FetchLeverJobOptions {
	readonly company: string;
	readonly region: LeverRegion;
	readonly externalId: string;
	readonly fetchImpl?: typeof fetch;
	readonly timeoutMs?: number;
}

function resolveLeverHost(region: LeverRegion): string {
	switch (region) {
		case "global":
			return "api.lever.co";
		case "eu":
			return "api.eu.lever.co";
		default: {
			const _exhaustive: never = region;
			return _exhaustive;
		}
	}
}

/**
 * Fetches and parses a job posting from Lever's public Postings API.
 */
export async function fetchLeverJob(
	options: FetchLeverJobOptions,
): Promise<AtsFetchResult> {
	const fetchFn = options.fetchImpl ?? fetch;
	const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
	const host = resolveLeverHost(options.region);
	const endpoint = `https://${host}/v0/postings/${encodeURIComponent(options.company)}/${encodeURIComponent(options.externalId)}`;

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
			message: `Failed to fetch Lever job: ${message}`,
		};
	}

	if (!response.ok) {
		return {
			kind: "err",
			reason: "ats_fetch_failed",
			message: `Lever API returned HTTP ${response.status}.`,
		};
	}

	let rawJson: unknown;
	try {
		rawJson = await response.json();
	} catch {
		return {
			kind: "err",
			reason: "ats_parse_failed",
			message: "Lever API returned invalid JSON.",
		};
	}

	const parsed = LeverJobResponseSchema.safeParse(rawJson);
	if (!parsed.success) {
		return {
			kind: "err",
			reason: "ats_parse_failed",
			message: "Lever job payload failed schema validation.",
		};
	}

	const sections: string[] = [];
	const intro =
		parsed.data.descriptionPlain?.trim() ||
		htmlToText(parsed.data.description ?? "");
	if (intro.length > 0) {
		sections.push(intro);
	}

	for (const list of parsed.data.lists) {
		const heading = list.text.trim();
		const items = htmlToText(list.content);
		if (heading.length > 0 || items.length > 0) {
			sections.push([heading, items].filter((part) => part.length > 0).join("\n"));
		}
	}

	const closing =
		parsed.data.additionalPlain?.trim() ||
		htmlToText(parsed.data.additional ?? "");
	if (closing.length > 0) {
		sections.push(closing);
	}

	const bodyText = sections.join("\n\n").trim();
	if (bodyText.length === 0) {
		return {
			kind: "err",
			reason: "ats_parse_failed",
			message: "Lever job description was empty.",
		};
	}

	return {
		kind: "ok",
		title: parsed.data.text,
		company: options.company,
		rawText: `${parsed.data.text}\n\n${bodyText}`,
	};
}
