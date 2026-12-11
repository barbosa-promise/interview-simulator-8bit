"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { startLocalSession } from "@/adapters/client-store/session-storage";
import { RecentSessionsList } from "@/components/history/recent-sessions-list";
import { JobIntakeForm } from "@/components/intake/job-intake-form";
import { RequirementsPreview } from "@/components/intake/requirements-preview";
import { PersonaControls } from "@/components/persona/persona-controls";
import { PresetSelector } from "@/components/persona/preset-selector";
import { OfficeScene } from "@/components/pixel/office-scene";
import { RetroDialogBox } from "@/components/pixel/retro-dialog-box";
import type { JobPosting } from "@/domain/job";
import type {
	InterviewerExpression,
	InterviewerPersona,
	PersonaTraits,
} from "@/domain/persona";
import type { PersonaPreset } from "@/engine/persona/presets";
import { mapTraitsToSpriteAppearance } from "@/engine/persona/sprite-mapper";

const INITIAL_TRAITS: PersonaTraits = {
	focus: "balanced",
	careerStage: "mid_career",
	rigor: "standard",
	depth: "hands_on",
	humorStyle: "office_awkward",
	language: "pt-BR",
};

export default function HomePage() {
	const router = useRouter();
	const [job, setJob] = useState<JobPosting | null>(null);
	const [traits, setTraits] = useState<PersonaTraits>(INITIAL_TRAITS);
	const [persona, setPersona] = useState<InterviewerPersona | null>(null);
	const [selectedPresetId, setSelectedPresetId] = useState<string | null>(null);
	const [isQuickStarting, setIsQuickStarting] = useState(false);
	const [quickStartError, setQuickStartError] = useState<string | null>(null);

	const appearance = persona
		? persona.appearance
		: mapTraitsToSpriteAppearance(traits);

	const expression: InterviewerExpression = persona
		? "enthusiastic"
		: traits.humorStyle === "office_awkward"
			? "awkward_smile"
			: "neutral";

	const speakerName = persona ? persona.displayName : "Gerente Regional";
	const speakerTitle = persona ? persona.roleTitle : "Entrevistador 8-Bit";

	const dialogText = persona
		? `${persona.communicationStyle} — "${persona.openingQuestion}"`
		: "Bem-vindo ao escritório! Escolha uma persona pronta abaixo para começar em 1 clique, ou cole a descrição / link da vaga.";

	function handleJobIngested(nextJob: JobPosting) {
		setJob(nextJob);
		setPersona(null);
		setSelectedPresetId(null);
	}

	function handleTraitsChange(nextTraits: PersonaTraits) {
		setTraits(nextTraits);
		setPersona(null);
		setSelectedPresetId(null);
	}

	function handleSelectPreset(preset: PersonaPreset) {
		setJob(preset.job);
		setTraits(preset.persona.traits);
		setPersona(preset.persona);
		setSelectedPresetId(preset.id);
		setQuickStartError(null);
	}

	function handleQuickStartPreset(preset: PersonaPreset) {
		handleSelectPreset(preset);
		setIsQuickStarting(true);
		setQuickStartError(null);
		try {
			const bundle = startLocalSession({
				job: preset.job,
				persona: preset.persona,
			});
			router.push(`/sessions/${bundle.session.id}`);
		} catch {
			setQuickStartError(
				"Não foi possível salvar a sessão localmente neste navegador.",
			);
			setIsQuickStarting(false);
		}
	}

	return (
		<main className="min-h-screen flex flex-col p-3 max-w-[1100px] mx-auto gap-3">
			<header className="shrink-0 flex flex-wrap items-center justify-between gap-1.5 border-b-2 border-slate-800 pb-2">
				<h1 className="font-pixel-display text-[11px] sm:text-xs text-amber-400 leading-relaxed">
					INTERVIEW SIMULATOR // 8-BIT STUDIO
				</h1>
				<span className="text-sm sm:text-base text-slate-400">
					Personas Prontas &amp; em Tempo de Execução
				</span>
			</header>

			<PresetSelector
				selectedPresetId={selectedPresetId}
				onSelectPreset={handleSelectPreset}
				onQuickStartPreset={handleQuickStartPreset}
				isStarting={isQuickStarting}
				error={quickStartError}
			/>

			<RecentSessionsList />

			<section className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
				<div className="md:col-span-5 flex flex-col gap-3">
					<OfficeScene
						appearance={appearance}
						expression={expression}
						className="shrink-0 max-w-[360px] mx-auto md:max-w-none"
					/>
					<div className="shrink-0">
						<RetroDialogBox speakerName={speakerName} speakerTitle={speakerTitle}>
							<p className="text-base leading-snug">{dialogText}</p>
						</RetroDialogBox>
					</div>
					{job ? <RequirementsPreview job={job} /> : null}
				</div>

				<div className="md:col-span-7 flex flex-col gap-3">
					<div className="shrink-0">
						<JobIntakeForm onJobIngested={handleJobIngested} />
					</div>
					<div className="shrink-0">
						<PersonaControls
							job={job}
							traits={traits}
							persona={persona}
							onTraitsChange={handleTraitsChange}
							onPersonaGenerated={(generated) => {
								setPersona(generated);
								setSelectedPresetId(null);
							}}
						/>
					</div>
				</div>
			</section>
		</main>
	);
}
