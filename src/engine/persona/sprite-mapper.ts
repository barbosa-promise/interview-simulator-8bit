import type {
	CareerStage,
	DeskProp,
	HairVariant,
	HumorStyle,
	LightingPalette,
	PersonaFocus,
	PersonaRigor,
	PersonaTraits,
	SpriteAppearance,
} from "../../domain/persona";

function mapHairVariant(careerStage: CareerStage): HairVariant {
	switch (careerStage) {
		case "early_career":
			return "modern_short";
		case "mid_career":
			return "classic_swept";
		case "veteran":
			return "silver_temples";
		default: {
			const _exhaustive: never = careerStage;
			return _exhaustive;
		}
	}
}

function mapDeskProp(humorStyle: HumorStyle, focus: PersonaFocus): DeskProp {
	switch (humorStyle) {
		case "office_awkward":
			return "top_boss_mug";
		case "dry_professional": {
			switch (focus) {
				case "technical":
					return "laptop_and_glasses";
				case "balanced":
				case "behavioral":
					return "mug_and_notepad";
				default: {
					const _exhaustive: never = focus;
					return _exhaustive;
				}
			}
		}
		default: {
			const _exhaustive: never = humorStyle;
			return _exhaustive;
		}
	}
}

function mapLightingPalette(rigor: PersonaRigor): LightingPalette {
	switch (rigor) {
		case "supportive":
			return "warm_office";
		case "standard":
			return "fluorescent_classic";
		case "challenging":
			return "dramatic_lamp";
		default: {
			const _exhaustive: never = rigor;
			return _exhaustive;
		}
	}
}

/**
 * Deterministically maps `PersonaTraits` to an 8-bit `SpriteAppearance`.
 */
export function mapTraitsToSpriteAppearance(traits: PersonaTraits): SpriteAppearance {
	return {
		hairVariant: mapHairVariant(traits.careerStage),
		deskProp: mapDeskProp(traits.humorStyle, traits.focus),
		lightingPalette: mapLightingPalette(traits.rigor),
	};
}
