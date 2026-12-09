import { describe, expect, it } from "vitest";
import { JobPostingSchema } from "@/domain/job";
import { InterviewerPersonaSchema } from "@/domain/persona";
import {
	PERSONA_PRESETS,
	getPersonaPresetById,
} from "@/engine/persona/presets";
import { mapTraitsToSpriteAppearance } from "@/engine/persona/sprite-mapper";

describe("PERSONA_PRESETS", () => {
	it("provides all 5 requested built-in developer interview presets", () => {
		expect(PERSONA_PRESETS).toHaveLength(5);
		const ids = PERSONA_PRESETS.map((preset) => preset.id);
		expect(new Set(ids).size).toBe(5);
		expect(ids).toEqual([
			"backend-java-senior",
			"frontend-react-ts",
			"fullstack-node-react",
			"devops-cloud-sre",
			"tech-lead-staff",
		]);
	});

	it("validates every preset against JobPosting and InterviewerPersona schemas with aligned focusCriteria", () => {
		for (const preset of PERSONA_PRESETS) {
			const parsedJob = JobPostingSchema.parse(preset.job);
			const parsedPersona = InterviewerPersonaSchema.parse(preset.persona);

			expect(parsedPersona.jobId).toBe(parsedJob.id);
			expect(parsedPersona.appearance).toEqual(
				mapTraitsToSpriteAppearance(parsedPersona.traits),
			);

			const requirementIds = new Set(parsedJob.requirements.map((r) => r.id));
			for (const criterionId of parsedPersona.focusCriteria) {
				expect(requirementIds.has(criterionId)).toBe(true);
			}
		}
	});

	it("finds presets by id and returns undefined for unknown ids", () => {
		expect(getPersonaPresetById("backend-java-senior")?.label).toBe(
			"Backend Java Sênior",
		);
		expect(getPersonaPresetById("non-existent")).toBeUndefined();
	});
});
