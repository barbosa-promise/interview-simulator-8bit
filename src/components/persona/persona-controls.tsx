"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
	createLocalSessionBundle,
	saveSessionBundle,
} from "@/adapters/client-store/session-storage";
import type { JobPosting } from "@/domain/job";
import {
	InterviewerPersonaSchema,
	type CareerStage,
	type HumorStyle,
	type InterviewLanguage,
	type InterviewerPersona,
	type PersonaDepth,
	type PersonaFocus,
	type PersonaRigor,
	type PersonaTraits,
} from "@/domain/persona";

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
	const [isGenerating, setIsGenerating] = useState(false);
	const [isStarting, setIsStarting] = useState(false);
	const [error, setError] = useState<string | null>(null);

	function updateTrait<K extends keyof PersonaTraits>(
		key: K,
		value: PersonaTraits[K],
	) {
		onTraitsChange({
			...traits,
			[key]: value,
		});
	}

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
			const bundle = createLocalSessionBundle({ job, persona });
			saveSessionBundle(bundle);
			router.push(`/sessions/${bundle.session.id}`);
		} catch {
			setError("Não foi possível salvar a sessão localmente neste navegador.");
			setIsStarting(false);
		}
	}

	return (
		<section className="pixel-panel p-3 space-y-2.5">
			<h2 className="font-pixel-display text-[11px] text-amber-400 uppercase">
				2. Estúdio do Entrevistador
			</h2>

			{error ? (
				<div
					role="alert"
					className="border-2 border-rose-500 bg-rose-950/60 p-2 text-base text-rose-200"
				>
					{error}
				</div>
			) : null}

			<div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
				<label className="block space-y-0.5">
					<span className="text-base text-slate-300">Foco da Entrevista</span>
					<select
						value={traits.focus}
						onChange={(e) =>
							updateTrait("focus", e.target.value as PersonaFocus)
						}
						className="pixel-input w-full px-2 py-1 text-base"
					>
						<option value="technical">Técnico</option>
						<option value="balanced">Equilibrado</option>
						<option value="behavioral">Comportamental</option>
					</select>
				</label>

				<label className="block space-y-0.5">
					<span className="text-base text-slate-300">Experiência do Gestor</span>
					<select
						value={traits.careerStage}
						onChange={(e) =>
							updateTrait("careerStage", e.target.value as CareerStage)
						}
						className="pixel-input w-full px-2 py-1 text-base"
					>
						<option value="early_career">Início de Carreira</option>
						<option value="mid_career">Pleno / Experiente</option>
						<option value="veteran">Veterano</option>
					</select>
				</label>

				<label className="block space-y-0.5">
					<span className="text-base text-slate-300">Rigor</span>
					<select
						value={traits.rigor}
						onChange={(e) =>
							updateTrait("rigor", e.target.value as PersonaRigor)
						}
						className="pixel-input w-full px-2 py-1 text-base"
					>
						<option value="supportive">Acolhedor</option>
						<option value="standard">Padrão</option>
						<option value="challenging">Desafiador</option>
					</select>
				</label>

				<label className="block space-y-0.5">
					<span className="text-base text-slate-300">Profundidade</span>
					<select
						value={traits.depth}
						onChange={(e) =>
							updateTrait("depth", e.target.value as PersonaDepth)
						}
						className="pixel-input w-full px-2 py-1 text-base"
					>
						<option value="high_level">Visão Geral</option>
						<option value="hands_on">Mão na Massa</option>
					</select>
				</label>

				<label className="block space-y-0.5">
					<span className="text-base text-slate-300">Estilo de Humor</span>
					<select
						value={traits.humorStyle}
						onChange={(e) =>
							updateTrait("humorStyle", e.target.value as HumorStyle)
						}
						className="pixel-input w-full px-2 py-1 text-base"
					>
						<option value="office_awkward">Chefe Desajeitado</option>
						<option value="dry_professional">Seco e Profissional</option>
					</select>
				</label>

				<label className="block space-y-0.5">
					<span className="text-base text-slate-300">Idioma</span>
					<select
						value={traits.language}
						onChange={(e) =>
							updateTrait("language", e.target.value as InterviewLanguage)
						}
						className="pixel-input w-full px-2 py-1 text-base"
					>
						<option value="pt-BR">Português (BR)</option>
						<option value="en-US">English (US)</option>
					</select>
				</label>
			</div>

			<div className="flex flex-col sm:flex-row sm:flex-wrap gap-2.5 pt-1 sm:justify-end">
				<button
					type="button"
					disabled={!job || isGenerating || isStarting}
					onClick={handleGeneratePersona}
					className="pixel-button w-full sm:w-auto bg-sky-400 text-slate-950 font-bold px-3.5 py-1.5 text-base"
				>
					{isGenerating ? "Gerando..." : "Gerar Entrevistador"}
				</button>

				<button
					type="button"
					disabled={!job || !persona || isStarting || isGenerating}
					onClick={handleStartSession}
					className="pixel-button w-full sm:w-auto bg-emerald-500 text-slate-950 font-bold px-3.5 py-1.5 text-base"
				>
					{isStarting ? "Iniciando..." : "Iniciar Entrevista"}
				</button>
			</div>
		</section>
	);
}
