"use client";

import type { PersonaTraits } from "@/domain/persona";

interface TraitOption<K extends keyof PersonaTraits> {
	readonly value: PersonaTraits[K];
	readonly label: string;
}

interface TraitGroupSpec<K extends keyof PersonaTraits> {
	readonly key: K;
	readonly label: string;
	readonly options: readonly TraitOption<K>[];
}

const TRAIT_GROUP_SPECS = {
	focus: {
		key: "focus",
		label: "Foco",
		options: [
			{ value: "technical", label: "Técnico" },
			{ value: "balanced", label: "Equilibrado" },
			{ value: "behavioral", label: "Comportamental" },
		],
	} satisfies TraitGroupSpec<"focus">,
	rigor: {
		key: "rigor",
		label: "Rigor",
		options: [
			{ value: "supportive", label: "Acolhedor" },
			{ value: "standard", label: "Padrão" },
			{ value: "challenging", label: "Desafiador" },
		],
	} satisfies TraitGroupSpec<"rigor">,
	depth: {
		key: "depth",
		label: "Profundidade",
		options: [
			{ value: "hands_on", label: "Mão na Massa" },
			{ value: "high_level", label: "Visão Geral" },
		],
	} satisfies TraitGroupSpec<"depth">,
	careerStage: {
		key: "careerStage",
		label: "Experiência",
		options: [
			{ value: "early_career", label: "Início" },
			{ value: "mid_career", label: "Pleno" },
			{ value: "veteran", label: "Veterano" },
		],
	} satisfies TraitGroupSpec<"careerStage">,
	humorStyle: {
		key: "humorStyle",
		label: "Humor",
		options: [
			{ value: "office_awkward", label: "Chefe Desajeitado" },
			{ value: "dry_professional", label: "Seco e Profissional" },
		],
	} satisfies TraitGroupSpec<"humorStyle">,
	language: {
		key: "language",
		label: "Idioma",
		options: [
			{ value: "pt-BR", label: "Português (BR)" },
			{ value: "en-US", label: "English (US)" },
		],
	} satisfies TraitGroupSpec<"language">,
} as const;

const TRAIT_GROUP_ORDER: readonly (keyof PersonaTraits)[] = [
	"focus",
	"rigor",
	"depth",
	"careerStage",
	"humorStyle",
	"language",
];

function TraitChipGroup<K extends keyof PersonaTraits>({
	spec,
	value,
	onSelect,
}: {
	spec: TraitGroupSpec<K>;
	value: PersonaTraits[K];
	onSelect: (nextValue: PersonaTraits[K]) => void;
}) {
	return (
		<fieldset className="space-y-1.5 border-0 p-0 m-0">
			<legend className="font-pixel-hud text-[9px] font-bold uppercase tracking-[0.03em] text-[var(--text-secondary)]">
				{spec.label}
			</legend>
			<div className="flex flex-wrap gap-1.5">
				{spec.options.map((option) => {
					const isActive = option.value === value;
					return (
						<button
							key={option.value}
							type="button"
							aria-pressed={isActive}
							onClick={() => onSelect(option.value)}
							className={`px-2.5 py-1.5 rounded-[3px] text-[12px] transition-colors cursor-pointer ${
								isActive
									? "bg-[var(--accent-amber-soft)] border-[1.5px] border-[var(--accent-amber)] text-[var(--accent-amber)] font-bold"
									: "bg-[var(--bg-input)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-pixel)] hover:text-[var(--text-primary)] font-semibold"
							}`}
						>
							{option.label}
						</button>
					);
				})}
			</div>
		</fieldset>
	);
}

export interface PersonaTraitChipsProps {
	traits: PersonaTraits;
	onTraitsChange: (nextTraits: PersonaTraits) => void;
}

export function PersonaTraitChips({
	traits,
	onTraitsChange,
}: PersonaTraitChipsProps) {
	function renderGroup(key: keyof PersonaTraits) {
		switch (key) {
			case "focus":
				return (
					<TraitChipGroup
						key={key}
						spec={TRAIT_GROUP_SPECS.focus}
						value={traits.focus}
						onSelect={(focus) => onTraitsChange({ ...traits, focus })}
					/>
				);
			case "rigor":
				return (
					<TraitChipGroup
						key={key}
						spec={TRAIT_GROUP_SPECS.rigor}
						value={traits.rigor}
						onSelect={(rigor) => onTraitsChange({ ...traits, rigor })}
					/>
				);
			case "depth":
				return (
					<TraitChipGroup
						key={key}
						spec={TRAIT_GROUP_SPECS.depth}
						value={traits.depth}
						onSelect={(depth) => onTraitsChange({ ...traits, depth })}
					/>
				);
			case "careerStage":
				return (
					<TraitChipGroup
						key={key}
						spec={TRAIT_GROUP_SPECS.careerStage}
						value={traits.careerStage}
						onSelect={(careerStage) =>
							onTraitsChange({ ...traits, careerStage })
						}
					/>
				);
			case "humorStyle":
				return (
					<TraitChipGroup
						key={key}
						spec={TRAIT_GROUP_SPECS.humorStyle}
						value={traits.humorStyle}
						onSelect={(humorStyle) => onTraitsChange({ ...traits, humorStyle })}
					/>
				);
			case "language":
				return (
					<TraitChipGroup
						key={key}
						spec={TRAIT_GROUP_SPECS.language}
						value={traits.language}
						onSelect={(language) => onTraitsChange({ ...traits, language })}
					/>
				);
			default: {
				const _exhaustive: never = key;
				return _exhaustive;
			}
		}
	}

	return (
		<div className="space-y-3">
			{TRAIT_GROUP_ORDER.map((key) => renderGroup(key))}
		</div>
	);
}
