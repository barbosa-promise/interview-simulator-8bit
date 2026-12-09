import { z } from "zod";
import { CriterionIdSchema, JobIdSchema } from "./ids";

export const LeverRegionSchema = z.enum(["global", "eu"]);
export type LeverRegion = z.infer<typeof LeverRegionSchema>;

export const JobSourceSchema = z
	.discriminatedUnion("kind", [
		z.object({
			kind: z.literal("manual"),
		}),
		z.object({
			kind: z.literal("greenhouse"),
			boardToken: z.string().trim().min(1),
			externalId: z.string().trim().min(1),
			url: z.string().url(),
		}),
		z.object({
			kind: z.literal("lever"),
			company: z.string().trim().min(1),
			region: LeverRegionSchema,
			externalId: z.string().trim().min(1),
			url: z.string().url(),
		}),
		z.object({
			kind: z.literal("ashby"),
			boardName: z.string().trim().min(1),
			externalId: z.string().trim().min(1),
			url: z.string().url(),
		}),
		z.object({
			kind: z.literal("linkedin"),
			externalId: z.string().trim().min(1),
			url: z.string().url(),
		}),
	])
	.readonly();
export type JobSource = z.infer<typeof JobSourceSchema>;

export const JobRequirementCategorySchema = z.enum([
	"technical",
	"behavioral",
	"domain",
	"leadership",
]);
export type JobRequirementCategory = z.infer<typeof JobRequirementCategorySchema>;

export const JobRequirementPrioritySchema = z.enum(["must_have", "nice_to_have"]);
export type JobRequirementPriority = z.infer<typeof JobRequirementPrioritySchema>;

export const JobRequirementSchema = z
	.object({
		id: CriterionIdSchema,
		label: z.string().trim().min(1),
		category: JobRequirementCategorySchema,
		priority: JobRequirementPrioritySchema,
	})
	.readonly();
export type JobRequirement = z.infer<typeof JobRequirementSchema>;

export const JobSenioritySchema = z.enum([
	"junior",
	"mid",
	"senior",
	"staff_plus",
	"unknown",
]);
export type JobSeniority = z.infer<typeof JobSenioritySchema>;

export const JobPostingSchema = z
	.object({
		id: JobIdSchema,
		source: JobSourceSchema,
		title: z.string().trim().min(1),
		company: z.string().trim().min(1),
		seniority: JobSenioritySchema,
		rawText: z.string().trim().min(1),
		requirements: z.array(JobRequirementSchema).nonempty().readonly(),
	})
	.readonly();
export type JobPosting = z.infer<typeof JobPostingSchema>;

export const ManualPasteReasonSchema = z.enum([
	"linkedin_unsupported",
	"linkedin_blocked",
	"unsupported_url",
	"ats_fetch_failed",
	"ats_parse_failed",
]);
export type ManualPasteReason = z.infer<typeof ManualPasteReasonSchema>;

export const IngestJobOutcomeSchema = z
	.discriminatedUnion("kind", [
		z.object({
			kind: z.literal("ok"),
			job: JobPostingSchema,
		}),
		z.object({
			kind: z.literal("manual_paste_required"),
			reason: ManualPasteReasonSchema,
			message: z.string().trim().min(1),
		}),
	])
	.readonly();
export type IngestJobOutcome = z.infer<typeof IngestJobOutcomeSchema>;
