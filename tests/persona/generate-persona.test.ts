import { describe, expect, it } from "vitest";
import { FakeLlmClient } from "../../src/adapters/llm/fake-client";
import { parseCriterionId, parseJobId, parsePersonaId } from "../../src/domain/ids";
import type { JobPosting } from "../../src/domain/job";
import type { PersonaTraits } from "../../src/domain/persona";
import { generatePersona } from "../../src/engine/persona/generate-persona";

const SAMPLE_JOB: JobPosting = {
	id: parseJobId("job-1"),
	source: { kind: "manual" },
	title: "Senior TypeScript Engineer",
	company: "Acme Corp",
	seniority: "senior",
	rawText: "Build reliable TypeScript services and lead architecture reviews.",
	requirements: [
		{
			id: parseCriterionId("crit-ts"),
			label: "TypeScript and Node.js",
			category: "technical",
			priority: "must_have",
		},
		{
			id: parseCriterionId("crit-arch"),
			label: "Distributed systems architecture",
			category: "technical",
			priority: "must_have",
		},
	],
};

const SAMPLE_TRAITS: PersonaTraits = {
	focus: "technical",
	careerStage: "mid_career",
	rigor: "standard",
	depth: "hands_on",
	humorStyle: "office_awkward",
	language: "en-US",
};

describe("generatePersona", () => {
	it("generates a valid InterviewerPersona with deterministic SpriteAppearance", async () => {
		const fakeClient = new FakeLlmClient({
			structuredResponses: {
				InterviewerPersonaDraft: {
					displayName: "Carlos Mendes",
					roleTitle: "Engineering Manager",
					communicationStyle: "Enthusiastic regional-manager banter with crisp technical probes",
					backgroundSummary: "10 years leading backend TypeScript teams.",
					focusCriteria: ["crit-arch", "crit-ts"],
					openingQuestion: "Welcome! Before we dive in, what is the toughest TypeScript bug you solved?",
					probingRules: ["Ask for concrete latency or error-rate numbers."],
				},
			},
		});

		const persona = await generatePersona(
			{
				job: SAMPLE_JOB,
				traits: SAMPLE_TRAITS,
				personaId: parsePersonaId("persona-fixed"),
			},
			{ llmClient: fakeClient },
		);

		expect(persona.id).toBe("persona-fixed");
		expect(persona.jobId).toBe("job-1");
		expect(persona.appearance).toEqual({
			hairVariant: "classic_swept",
			deskProp: "top_boss_mug",
			lightingPalette: "fluorescent_classic",
		});
		expect(persona.focusCriteria).toEqual(["crit-arch", "crit-ts"]);
	});

	it("filters out hallucinated CriterionIds and preserves valid ones", async () => {
		const fakeClient = new FakeLlmClient({
			structuredResponses: {
				InterviewerPersonaDraft: {
					displayName: "Ana Silva",
					roleTitle: "Staff Engineer",
					communicationStyle: "Direct and structured",
					backgroundSummary: "Principal systems engineer.",
					focusCriteria: ["hallucinated-1", "crit-ts", "crit-ts", "hallucinated-2"],
					openingQuestion: "Tell me about your TypeScript experience.",
					probingRules: ["Probe type-safety tradeoffs."],
				},
			},
		});

		const persona = await generatePersona(
			{ job: SAMPLE_JOB, traits: SAMPLE_TRAITS },
			{ llmClient: fakeClient },
		);

		expect(persona.focusCriteria).toEqual(["crit-ts"]);
	});

	it("falls back to job.requirements[0].id when all CriterionIds are hallucinated", async () => {
		const fakeClient = new FakeLlmClient({
			structuredResponses: {
				InterviewerPersonaDraft: {
					displayName: "Ana Silva",
					roleTitle: "Staff Engineer",
					communicationStyle: "Direct and structured",
					backgroundSummary: "Principal systems engineer.",
					focusCriteria: ["unknown-crit-1", "unknown-crit-2"],
					openingQuestion: "Tell me about your TypeScript experience.",
					probingRules: ["Probe type-safety tradeoffs."],
				},
			},
		});

		const persona = await generatePersona(
			{ job: SAMPLE_JOB, traits: SAMPLE_TRAITS },
			{ llmClient: fakeClient },
		);

		expect(persona.focusCriteria).toEqual(["crit-ts"]);
	});
});
