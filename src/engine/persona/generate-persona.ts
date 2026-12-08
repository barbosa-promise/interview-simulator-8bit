import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { LlmClient } from "../../adapters/llm/client";
import {
	CriterionIdSchema,
	parsePersonaId,
	type CriterionId,
	type PersonaId,
} from "../../domain/ids";
import type { JobPosting } from "../../domain/job";
import {
	InterviewerPersonaSchema,
	type InterviewerPersona,
	type PersonaTraits,
} from "../../domain/persona";
import { mapTraitsToSpriteAppearance } from "./sprite-mapper";
import { compileTraitDirectives } from "./trait-directives";

export const PersonaDraftSchema = z
	.object({
		displayName: z.string().trim().min(1),
		roleTitle: z.string().trim().min(1),
		communicationStyle: z.string().trim().min(1),
		backgroundSummary: z.string().trim().min(1),
		focusCriteria: z.array(CriterionIdSchema).nonempty().readonly(),
		openingQuestion: z.string().trim().min(1),
		probingRules: z.array(z.string().trim().min(1)).nonempty().readonly(),
	})
	.readonly();

export type PersonaDraft = z.infer<typeof PersonaDraftSchema>;

export interface GeneratePersonaInput {
	readonly job: JobPosting;
	readonly traits: PersonaTraits;
	readonly personaId?: PersonaId;
}

export interface GeneratePersonaDeps {
	readonly llmClient: LlmClient;
}

function resolveFocusCriteria(
	candidateIds: readonly CriterionId[],
	job: JobPosting,
): readonly [CriterionId, ...CriterionId[]] {
	const validIds = new Set<CriterionId>(job.requirements.map((req) => req.id));
	const filtered: CriterionId[] = [];
	const seen = new Set<CriterionId>();

	for (const id of candidateIds) {
		if (validIds.has(id) && !seen.has(id)) {
			seen.add(id);
			filtered.push(id);
		}
	}

	const [first, ...rest] = filtered;
	if (first !== undefined) {
		return [first, ...rest];
	}

	return [job.requirements[0].id];
}

function buildPersonaPrompt(job: JobPosting, traits: PersonaTraits): string {
	const directives = compileTraitDirectives(traits);
	const requirementsList = job.requirements
		.map((req) => `- ${req.id} [${req.priority}, ${req.category}]: ${req.label}`)
		.join("\n");

	return [
		`Job Title: ${job.title}`,
		`Company: ${job.company}`,
		`Seniority: ${job.seniority}`,
		"",
		"Requirements (use ONLY these CriterionId values in focusCriteria):",
		requirementsList,
		"",
		"Behavioral Directives:",
		directives.combinedPrompt,
	].join("\n");
}

/**
 * Generates an `InterviewerPersona` at runtime from a `JobPosting` and `PersonaTraits`,
 * ensuring `focusCriteria` only references valid `job.requirements` IDs.
 */
export async function generatePersona(
	input: GeneratePersonaInput,
	deps: GeneratePersonaDeps,
): Promise<InterviewerPersona> {
	const { job, traits, personaId } = input;
	const prompt = buildPersonaPrompt(job, traits);

	const draft = await deps.llmClient.generateStructured({
		schemaName: "InterviewerPersonaDraft",
		schema: PersonaDraftSchema,
		messages: [
			{
				role: "system",
				content:
					"You create original, realistic interviewer personas for an 8-bit interview simulator. Never use copyrighted character names. Return valid JSON matching the schema.",
			},
			{
				role: "user",
				content: prompt,
			},
		],
		temperature: 0.4,
	});

	const resolvedCriteria = resolveFocusCriteria(draft.focusCriteria, job);
	const appearance = mapTraitsToSpriteAppearance(traits);
	const id = personaId ?? parsePersonaId(`persona-${randomUUID()}`);

	return InterviewerPersonaSchema.parse({
		id,
		jobId: job.id,
		displayName: draft.displayName,
		roleTitle: draft.roleTitle,
		traits,
		appearance,
		communicationStyle: draft.communicationStyle,
		backgroundSummary: draft.backgroundSummary,
		focusCriteria: resolvedCriteria,
		openingQuestion: draft.openingQuestion,
		probingRules: draft.probingRules,
	});
}
