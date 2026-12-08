import { describe, expect, it } from "vitest";
import type {
	CareerStage,
	HumorStyle,
	InterviewLanguage,
	PersonaDepth,
	PersonaFocus,
	PersonaRigor,
	PersonaTraits,
} from "../../src/domain/persona";
import { mapTraitsToSpriteAppearance } from "../../src/engine/persona/sprite-mapper";
import { compileTraitDirectives } from "../../src/engine/persona/trait-directives";

const FOCUSES: readonly PersonaFocus[] = ["technical", "balanced", "behavioral"];
const CAREER_STAGES: readonly CareerStage[] = ["early_career", "mid_career", "veteran"];
const RIGORS: readonly PersonaRigor[] = ["supportive", "standard", "challenging"];
const DEPTHS: readonly PersonaDepth[] = ["high_level", "hands_on"];
const HUMOR_STYLES: readonly HumorStyle[] = ["office_awkward", "dry_professional"];
const LANGUAGES: readonly InterviewLanguage[] = ["pt-BR", "en-US"];

describe("compileTraitDirectives", () => {
	it("compiles non-empty directives for every PersonaTraits combination", () => {
		for (const focus of FOCUSES) {
			for (const careerStage of CAREER_STAGES) {
				for (const rigor of RIGORS) {
					for (const depth of DEPTHS) {
						for (const humorStyle of HUMOR_STYLES) {
							for (const language of LANGUAGES) {
								const traits: PersonaTraits = {
									focus,
									careerStage,
									rigor,
									depth,
									humorStyle,
									language,
								};
								const directives = compileTraitDirectives(traits);
								expect(directives.focusDirective.length).toBeGreaterThan(10);
								expect(directives.careerStageDirective.length).toBeGreaterThan(10);
								expect(directives.rigorDirective.length).toBeGreaterThan(10);
								expect(directives.depthDirective.length).toBeGreaterThan(10);
								expect(directives.humorDirective.length).toBeGreaterThan(10);
								expect(directives.languageDirective.length).toBeGreaterThan(10);
								expect(directives.combinedPrompt).toContain(directives.focusDirective);
								expect(directives.combinedPrompt).toContain(directives.languageDirective);
							}
						}
					}
				}
			}
		}
	});

	it("keeps office_awkward banter accurate to technical evaluation", () => {
		const directives = compileTraitDirectives({
			focus: "technical",
			careerStage: "mid_career",
			rigor: "challenging",
			depth: "hands_on",
			humorStyle: "office_awkward",
			language: "en-US",
		});

		expect(directives.humorDirective).toContain("regional-manager");
		expect(directives.humorDirective).toContain("accurate");
	});
});

describe("mapTraitsToSpriteAppearance", () => {
	it("maps careerStage, humorStyle+focus, and rigor deterministically", () => {
		expect(
			mapTraitsToSpriteAppearance({
				focus: "technical",
				careerStage: "early_career",
				rigor: "supportive",
				depth: "hands_on",
				humorStyle: "office_awkward",
				language: "pt-BR",
			}),
		).toEqual({
			hairVariant: "modern_short",
			deskProp: "top_boss_mug",
			lightingPalette: "warm_office",
		});

		expect(
			mapTraitsToSpriteAppearance({
				focus: "technical",
				careerStage: "mid_career",
				rigor: "standard",
				depth: "hands_on",
				humorStyle: "dry_professional",
				language: "en-US",
			}),
		).toEqual({
			hairVariant: "classic_swept",
			deskProp: "laptop_and_glasses",
			lightingPalette: "fluorescent_classic",
		});

		expect(
			mapTraitsToSpriteAppearance({
				focus: "behavioral",
				careerStage: "veteran",
				rigor: "challenging",
				depth: "high_level",
				humorStyle: "dry_professional",
				language: "en-US",
			}),
		).toEqual({
			hairVariant: "silver_temples",
			deskProp: "mug_and_notepad",
			lightingPalette: "dramatic_lamp",
		});
	});
});
