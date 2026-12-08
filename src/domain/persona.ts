import { z } from "zod";
import { CriterionIdSchema, JobIdSchema, PersonaIdSchema } from "./ids";

export const PersonaFocusSchema = z.enum(["technical", "balanced", "behavioral"]);
export type PersonaFocus = z.infer<typeof PersonaFocusSchema>;

export const CareerStageSchema = z.enum(["early_career", "mid_career", "veteran"]);
export type CareerStage = z.infer<typeof CareerStageSchema>;

export const PersonaRigorSchema = z.enum(["supportive", "standard", "challenging"]);
export type PersonaRigor = z.infer<typeof PersonaRigorSchema>;

export const PersonaDepthSchema = z.enum(["high_level", "hands_on"]);
export type PersonaDepth = z.infer<typeof PersonaDepthSchema>;

export const HumorStyleSchema = z.enum(["office_awkward", "dry_professional"]);
export type HumorStyle = z.infer<typeof HumorStyleSchema>;

export const InterviewLanguageSchema = z.enum(["pt-BR", "en-US"]);
export type InterviewLanguage = z.infer<typeof InterviewLanguageSchema>;

export const PersonaTraitsSchema = z
	.object({
		focus: PersonaFocusSchema,
		careerStage: CareerStageSchema,
		rigor: PersonaRigorSchema,
		depth: PersonaDepthSchema,
		humorStyle: HumorStyleSchema,
		language: InterviewLanguageSchema,
	})
	.readonly();
export type PersonaTraits = z.infer<typeof PersonaTraitsSchema>;

export const InterviewerExpressionSchema = z.enum([
	"neutral",
	"enthusiastic",
	"awkward_smile",
	"skeptical",
	"impressed",
	"thinking",
]);
export type InterviewerExpression = z.infer<typeof InterviewerExpressionSchema>;

export const HairVariantSchema = z.enum([
	"modern_short",
	"classic_swept",
	"silver_temples",
]);
export type HairVariant = z.infer<typeof HairVariantSchema>;

export const DeskPropSchema = z.enum([
	"laptop_and_glasses",
	"top_boss_mug",
	"mug_and_notepad",
]);
export type DeskProp = z.infer<typeof DeskPropSchema>;

export const LightingPaletteSchema = z.enum([
	"warm_office",
	"fluorescent_classic",
	"dramatic_lamp",
]);
export type LightingPalette = z.infer<typeof LightingPaletteSchema>;

export const SpriteAppearanceSchema = z
	.object({
		hairVariant: HairVariantSchema,
		deskProp: DeskPropSchema,
		lightingPalette: LightingPaletteSchema,
	})
	.readonly();
export type SpriteAppearance = z.infer<typeof SpriteAppearanceSchema>;

export const InterviewerPersonaSchema = z
	.object({
		id: PersonaIdSchema,
		jobId: JobIdSchema,
		displayName: z.string().trim().min(1),
		roleTitle: z.string().trim().min(1),
		traits: PersonaTraitsSchema,
		appearance: SpriteAppearanceSchema,
		communicationStyle: z.string().trim().min(1),
		backgroundSummary: z.string().trim().min(1),
		focusCriteria: z.array(CriterionIdSchema).nonempty().readonly(),
		openingQuestion: z.string().trim().min(1),
		probingRules: z.array(z.string().trim().min(1)).nonempty().readonly(),
	})
	.readonly();
export type InterviewerPersona = z.infer<typeof InterviewerPersonaSchema>;
