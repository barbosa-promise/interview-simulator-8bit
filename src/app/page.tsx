"use client";

import { useState } from "react";
import { JobIntakeForm } from "@/components/intake/job-intake-form";
import { RequirementsPreview } from "@/components/intake/requirements-preview";
import { PersonaControls } from "@/components/persona/persona-controls";
import { OfficeScene } from "@/components/pixel/office-scene";
import { RetroDialogBox } from "@/components/pixel/retro-dialog-box";
import type { JobPosting } from "@/domain/job";
import type {
	InterviewerExpression,
	InterviewerPersona,
	PersonaTraits,
} from "@/domain/persona";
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
	const [job, setJob] = useState<JobPosting | null>(null);
	const [traits, setTraits] = useState<PersonaTraits>(INITIAL_TRAITS);
	const [persona, setPersona] = useState<InterviewerPersona | null>(null);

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
		: "Bem-vindo ao escritório! Cole a descrição da vaga ou informe uma URL pública abaixo para começarmos a configurar sua entrevista.";

	function handleJobIngested(nextJob: JobPosting) {
		setJob(nextJob);
		setPersona(null);
	}

	function handleTraitsChange(nextTraits: PersonaTraits) {
		setTraits(nextTraits);
		setPersona(null);
	}

	return (
		<main className="min-h-screen md:h-screen md:overflow-hidden flex flex-col p-3 max-w-[1024px] mx-auto gap-3">
			<header className="shrink-0 flex flex-wrap items-center justify-between gap-1.5 border-b-2 border-slate-800 pb-2">
				<h1 className="font-pixel-display text-[11px] sm:text-xs text-amber-400 leading-relaxed">
					INTERVIEW SIMULATOR // 8-BIT STUDIO
				</h1>
				<span className="text-sm sm:text-base text-slate-400">
					Personas em Tempo de Execução
				</span>
			</header>

			<section className="flex-1 md:min-h-0 grid grid-cols-1 md:grid-cols-12 gap-3 items-stretch">
				<div className="md:col-span-5 flex flex-col gap-3 md:min-h-0">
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
					{job ? (
						<div className="md:flex-1 md:min-h-0 md:overflow-y-auto">
							<RequirementsPreview job={job} />
						</div>
					) : null}
				</div>

				<div className="md:col-span-7 flex flex-col gap-3 md:min-h-0">
					<div className="shrink-0">
						<JobIntakeForm onJobIngested={handleJobIngested} />
					</div>
					<div className="shrink-0">
						<PersonaControls
							job={job}
							traits={traits}
							persona={persona}
							onTraitsChange={handleTraitsChange}
							onPersonaGenerated={setPersona}
						/>
					</div>
				</div>
			</section>
		</main>
	);
}
