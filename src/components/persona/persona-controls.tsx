"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { startLocalSession } from "@/adapters/client-store/session-storage";
import type { JobPosting } from "@/domain/job";
import {
	InterviewerPersonaSchema,
	type InterviewerPersona,
	type PersonaTraits,
} from "@/domain/persona";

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

export interface PersonaControlsProps {
	job: JobPosting | null;
	traits: PersonaTraits;
	persona: InterviewerPersona | null;
	onTraitsChange: (nextTraits: PersonaTraits) => void;
	onPersonaGenerated: (persona: InterviewerPersona) => void;
}

export function PersonaControls({
	job,
	traits,
	persona,
	onTraitsChange,
	onPersonaGenerated,
}: PersonaControlsProps) {
	const router = useRouter();
	const [isTraitsOpen, setIsTraitsOpen] = useState(false);
	const [isGenerating, setIsGenerating] = useState(false);
	const [isStarting, setIsStarting] = useState(false);
	const [error, setError] = useState<string | null>(null);

	async function handleGeneratePersona() {
		if (!job) {
			setError("Analise uma vaga primeiro antes de gerar o entrevistador.");
			return;
		}

		setError(null);
		setIsGenerating(true);
		try {
			const response = await fetch("/api/personas/generate", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ job, traits }),
			});

			const data: unknown = await response.json();
			if (!response.ok) {
				setError("Não foi possível gerar o entrevistador.");
				return;
			}

			const parsed = InterviewerPersonaSchema.safeParse(data);
			if (!parsed.success) {
				setError("Resposta inválida ao gerar o entrevistador.");
				return;
			}

			onPersonaGenerated(parsed.data);
		} catch {
			setError("Erro de rede ao gerar o entrevistador.");
		} finally {
			setIsGenerating(false);
		}
	}

	function handleStartSession() {
		if (!job || !persona) {
			setError("Gere o entrevistador antes de iniciar a entrevista.");
			return;
		}

		setError(null);
		setIsStarting(true);
		try {
			const bundle = startLocalSession({ job, persona });
			router.push(`/sessions/${bundle.session.id}`);
		} catch {
			setError("Não foi possível salvar a sessão localmente neste navegador.");
			setIsStarting(false);
		}
	}

	return (
		<section className="neo-card p-4 space-y-3 border-[var(--border-pixel)]">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<h2 className="font-pixel-hud text-[10px] font-bold text-[var(--accent-amber)] uppercase tracking-[0.03em]">
					Entrevistador
				</h2>
				<button
					type="button"
					aria-expanded={isTraitsOpen}
					onClick={() => setIsTraitsOpen((prev) => !prev)}
					className="neo-btn-ghost px-2.5 py-1 text-[12px] text-[var(--accent-cyan)]"
				>
					{isTraitsOpen
						? "Ocultar perfil (6 opções)"
						: "Ajustar perfil (6 opções)"}
				</button>
			</div>

			{error ? (
				<div
					role="alert"
					className="border border-[var(--accent-rose)] bg-[var(--accent-rose-soft)] rounded-[3px] p-2.5 text-[13px] text-[var(--text-primary)]"
				>
					{error}
				</div>
			) : null}

			{isTraitsOpen ? (
				<div className="pt-1">
					<PersonaTraitChips traits={traits} onTraitsChange={onTraitsChange} />
				</div>
			) : null}

			<div className="flex flex-col sm:flex-row sm:flex-wrap gap-2.5 pt-1 sm:justify-end">
				<button
					type="button"
					disabled={!job || isGenerating || isStarting}
					onClick={handleGeneratePersona}
					className="neo-btn-ghost w-full sm:w-auto px-4 py-2 text-[13px] text-[var(--accent-cyan)]"
				>
					{isGenerating ? "Gerando..." : "Gerar Entrevistador"}
				</button>

				<button
					type="button"
					disabled={!job || !persona || isStarting || isGenerating}
					onClick={handleStartSession}
					className="neo-btn-primary neo-btn-emerald w-full sm:w-auto px-4 py-2 text-[14px]"
				>
					{isStarting ? "Iniciando..." : "Iniciar Entrevista →"}
				</button>
			</div>
		</section>
	);
}
