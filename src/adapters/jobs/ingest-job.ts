import { z } from "zod";
import type { LlmClient } from "@/adapters/llm/client";
import { CriterionIdSchema, JobIdSchema } from "@/domain/ids";
import {
	JobPostingSchema,
	JobRequirementCategorySchema,
	JobRequirementPrioritySchema,
	JobSenioritySchema,
	type IngestJobOutcome,
	type JobSource,
} from "@/domain/job";
import { fetchAshbyJob } from "./ashby";
import { fetchGreenhouseJob } from "./greenhouse";
import { fetchLeverJob } from "./lever";
import { routeJobUrl } from "./url-router";

export const IngestJobInputSchema = z.discriminatedUnion("kind", [
	z.object({
		kind: z.literal("text"),
		rawText: z.string().trim().min(1),
	}),
	z.object({
		kind: z.literal("url"),
		url: z.string().trim().min(1),
	}),
]);

export type IngestJobInput = z.infer<typeof IngestJobInputSchema>;

const ExtractedRequirementSchema = z.object({
	label: z.string().trim().min(1),
	category: JobRequirementCategorySchema,
	priority: JobRequirementPrioritySchema,
});

const ExtractedJobSchema = z.object({
	title: z.string().trim().min(1),
	company: z.string().trim().min(1),
	seniority: JobSenioritySchema,
	requirements: z.array(ExtractedRequirementSchema).nonempty(),
});

export interface IngestJobDeps {
	readonly llmClient: LlmClient;
	readonly fetchImpl?: typeof fetch;
}

type ResolvedJobText =
	| {
			readonly kind: "ok";
			readonly source: JobSource;
			readonly rawText: string;
	  }
	| {
			readonly kind: "manual_paste_required";
			readonly outcome: Extract<
				IngestJobOutcome,
				{ readonly kind: "manual_paste_required" }
			>;
	  };

async function resolveJobText(
	input: IngestJobInput,
	fetchImpl?: typeof fetch,
): Promise<ResolvedJobText> {
	switch (input.kind) {
		case "text":
			return {
				kind: "ok",
				source: { kind: "manual" },
				rawText: input.rawText,
			};
		case "url": {
			const route = routeJobUrl(input.url);
			switch (route.kind) {
				case "linkedin_unsupported":
					return {
						kind: "manual_paste_required",
						outcome: {
							kind: "manual_paste_required",
							reason: "linkedin_unsupported",
							message:
								"LinkedIn blocks automated job fetching. Please copy and paste the job description.",
						},
					};
				case "unsupported_url":
					return {
						kind: "manual_paste_required",
						outcome: {
							kind: "manual_paste_required",
							reason: "unsupported_url",
							message:
								"This URL is not from a supported ATS (Greenhouse, Lever, or Ashby). Please paste the job description.",
						},
					};
				case "greenhouse": {
					const result = await fetchGreenhouseJob({
						boardToken: route.boardToken,
						externalId: route.externalId,
						fetchImpl,
					});
					if (result.kind === "err") {
						return {
							kind: "manual_paste_required",
							outcome: {
								kind: "manual_paste_required",
								reason: result.reason,
								message: result.message,
							},
						};
					}
					return {
						kind: "ok",
						source: {
							kind: "greenhouse",
							boardToken: route.boardToken,
							externalId: route.externalId,
							url: route.url,
						},
						rawText: result.rawText,
					};
				}
				case "lever": {
					const result = await fetchLeverJob({
						company: route.company,
						region: route.region,
						externalId: route.externalId,
						fetchImpl,
					});
					if (result.kind === "err") {
						return {
							kind: "manual_paste_required",
							outcome: {
								kind: "manual_paste_required",
								reason: result.reason,
								message: result.message,
							},
						};
					}
					return {
						kind: "ok",
						source: {
							kind: "lever",
							company: route.company,
							region: route.region,
							externalId: route.externalId,
							url: route.url,
						},
						rawText: result.rawText,
					};
				}
				case "ashby": {
					const result = await fetchAshbyJob({
						boardName: route.boardName,
						externalId: route.externalId,
						fetchImpl,
					});
					if (result.kind === "err") {
						return {
							kind: "manual_paste_required",
							outcome: {
								kind: "manual_paste_required",
								reason: result.reason,
								message: result.message,
							},
						};
					}
					return {
						kind: "ok",
						source: {
							kind: "ashby",
							boardName: route.boardName,
							externalId: route.externalId,
							url: route.url,
						},
						rawText: result.rawText,
					};
				}
				default: {
					const _exhaustive: never = route;
					return _exhaustive;
				}
			}
		}
		default: {
			const _exhaustive: never = input;
			return _exhaustive;
		}
	}
}

/**
 * Ingests a job posting from either a supported ATS URL or manual pasted text,
 * falling back to `manual_paste_required` when URLs are unsupported or fail to fetch.
 */
export async function ingestJob(
	input: IngestJobInput,
	deps: IngestJobDeps,
): Promise<IngestJobOutcome> {
	const resolved = await resolveJobText(input, deps.fetchImpl);
	if (resolved.kind === "manual_paste_required") {
		return resolved.outcome;
	}

	const extracted = await deps.llmClient.generateStructured({
		schemaName: "ExtractedJobPosting",
		schema: ExtractedJobSchema,
		messages: [
			{
				role: "system",
				content:
					"Extract structured job posting details (title, company, seniority, and concrete interview requirements) from the provided job description.",
			},
			{
				role: "user",
				content: resolved.rawText,
			},
		],
		temperature: 0.1,
	});

	const job = JobPostingSchema.parse({
		id: JobIdSchema.parse(`job_${crypto.randomUUID()}`),
		source: resolved.source,
		title: extracted.title,
		company: extracted.company,
		seniority: extracted.seniority,
		rawText: resolved.rawText,
		requirements: extracted.requirements.map((req, index) => ({
			id: CriterionIdSchema.parse(`req_${index + 1}`),
			label: req.label,
			category: req.category,
			priority: req.priority,
		})),
	});

	return {
		kind: "ok",
		job,
	};
}
