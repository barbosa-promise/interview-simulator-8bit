import type {
	CareerStage,
	HumorStyle,
	InterviewLanguage,
	PersonaDepth,
	PersonaFocus,
	PersonaRigor,
	PersonaTraits,
} from "../../domain/persona";

export interface TraitDirectives {
	readonly focusDirective: string;
	readonly careerStageDirective: string;
	readonly rigorDirective: string;
	readonly depthDirective: string;
	readonly humorDirective: string;
	readonly languageDirective: string;
	readonly combinedPrompt: string;
}

function compileFocusDirective(focus: PersonaFocus): string {
	switch (focus) {
		case "technical":
			return "Focus 75% of questions on technical architecture, coding tradeoffs, debugging, and system constraints.";
		case "balanced":
			return "Balance technical depth, collaboration, and execution examples evenly across the interview.";
		case "behavioral":
			return "Focus 75% of questions on behavioral ownership, conflict resolution, stakeholder alignment, and past impact.";
		default: {
			const _exhaustive: never = focus;
			return _exhaustive;
		}
	}
}

function compileCareerStageDirective(careerStage: CareerStage): string {
	switch (careerStage) {
		case "early_career":
			return "Adopt an energetic, collaborative peer-level register focused on fundamentals, learning velocity, and hands-on execution.";
		case "mid_career":
			return "Adopt a pragmatic senior-practitioner register focused on delivery reliability, cross-team tradeoffs, and maintainable design.";
		case "veteran":
			return "Adopt a seasoned principal-level register focused on organizational leverage, long-term architecture, and risk mitigation.";
		default: {
			const _exhaustive: never = careerStage;
			return _exhaustive;
		}
	}
}

function compileRigorDirective(rigor: PersonaRigor): string {
	switch (rigor) {
		case "supportive":
			return "Keep tone encouraging and constructive; offer gentle follow-up hints when the candidate gets stuck.";
		case "standard":
			return "Maintain a fair, neutral, structured interview bar with clear follow-up probes.";
		case "challenging":
			return "Apply a high bar with pointed follow-up probes that test edge cases, assumptions, and concrete metrics.";
		default: {
			const _exhaustive: never = rigor;
			return _exhaustive;
		}
	}
}

function compileDepthDirective(depth: PersonaDepth): string {
	switch (depth) {
		case "high_level":
			return "Keep questions at system boundaries, product impact, and architectural tradeoffs rather than syntax details.";
		case "hands_on":
			return "Drill into concrete implementation details, failure modes, data structures, and operational specifics.";
		default: {
			const _exhaustive: never = depth;
			return _exhaustive;
		}
	}
}

function compileHumorDirective(humorStyle: HumorStyle): string {
	switch (humorStyle) {
		case "office_awkward":
			return "Use enthusiastic, slightly awkward regional-manager office banter and harmless pep-talk remarks while keeping technical evaluation accurate and fair.";
		case "dry_professional":
			return "Keep communication crisp, sober, and strictly professional without office banter.";
		default: {
			const _exhaustive: never = humorStyle;
			return _exhaustive;
		}
	}
}

function compileLanguageDirective(language: InterviewLanguage): string {
	switch (language) {
		case "pt-BR":
			return "Conduct the entire interview, persona bio, and opening question in natural Brazilian Portuguese (pt-BR).";
		case "en-US":
			return "Conduct the entire interview, persona bio, and opening question in natural American English (en-US).";
		default: {
			const _exhaustive: never = language;
			return _exhaustive;
		}
	}
}

/**
 * Compiles `PersonaTraits` into explicit, non-contradictory behavioral directives for LLM persona generation.
 */
export function compileTraitDirectives(traits: PersonaTraits): TraitDirectives {
	const focusDirective = compileFocusDirective(traits.focus);
	const careerStageDirective = compileCareerStageDirective(traits.careerStage);
	const rigorDirective = compileRigorDirective(traits.rigor);
	const depthDirective = compileDepthDirective(traits.depth);
	const humorDirective = compileHumorDirective(traits.humorStyle);
	const languageDirective = compileLanguageDirective(traits.language);

	const combinedPrompt = [
		focusDirective,
		careerStageDirective,
		rigorDirective,
		depthDirective,
		humorDirective,
		languageDirective,
	].join("\n");

	return {
		focusDirective,
		careerStageDirective,
		rigorDirective,
		depthDirective,
		humorDirective,
		languageDirective,
		combinedPrompt,
	};
}
