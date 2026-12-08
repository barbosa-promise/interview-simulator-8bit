"use client";

import {
	INTERVIEW_PHASE_ORDER,
	type InterviewPhase,
} from "@/domain/session";

export interface PhaseHudProps {
	currentPhase: InterviewPhase;
	turnCount: number;
	maxTurns: number;
	isCompleted?: boolean;
	className?: string;
}

function getPhaseLabel(phase: InterviewPhase): string {
	switch (phase) {
		case "intro":
			return "Intro";
		case "core_questions":
			return "Core";
		case "deep_dive":
			return "Deep Dive";
		case "candidate_questions":
			return "Suas Perguntas";
		case "closing":
			return "Closing";
		default: {
			const _exhaustive: never = phase;
			return _exhaustive;
		}
	}
}

export function PhaseHud({
	currentPhase,
	turnCount,
	maxTurns,
	isCompleted = false,
	className = "",
}: PhaseHudProps) {
	const currentIndex = INTERVIEW_PHASE_ORDER.indexOf(currentPhase);

	return (
		<div
			className={`pixel-panel p-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between ${className}`}
		>
			<div className="flex flex-wrap items-center gap-1.5" aria-label="Fases da entrevista">
				{INTERVIEW_PHASE_ORDER.map((phase, idx) => {
					const isActive = !isCompleted && phase === currentPhase;
					const isPast = isCompleted || idx < currentIndex;

					let badgeStyle =
						"border-slate-700 bg-slate-900/70 text-slate-500";
					if (isActive) {
						badgeStyle =
							"border-amber-400 bg-amber-500/20 text-amber-300 shadow-[0_0_0_1px_rgba(251,191,36,0.4)]";
					} else if (isPast) {
						badgeStyle =
							"border-emerald-600/80 bg-emerald-950/60 text-emerald-300";
					}

					return (
						<div key={phase} className="flex items-center gap-1.5">
							<span
								className={`px-2 py-1 border-2 font-pixel-display text-[10px] uppercase tracking-wider ${badgeStyle}`}
							>
								{isPast ? "✓ " : isActive ? "▶ " : ""}
								{getPhaseLabel(phase)}
							</span>
							{idx < INTERVIEW_PHASE_ORDER.length - 1 ? (
								<span className="text-slate-600 text-xs select-none" aria-hidden="true">
									-
								</span>
							) : null}
						</div>
					);
				})}
			</div>

			<div className="flex items-center gap-2 shrink-0">
				<span className="font-pixel-display text-[10px] uppercase text-slate-400">
					Turnos:
				</span>
				<span className="px-2 py-1 border-2 border-slate-600 bg-slate-950 font-pixel-display text-xs text-amber-300">
					{turnCount} / {maxTurns}
				</span>
			</div>
		</div>
	);
}
