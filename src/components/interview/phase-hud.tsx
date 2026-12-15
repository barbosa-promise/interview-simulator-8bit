"use client";

import {
	INTERVIEW_PHASE_ORDER,
	type InterviewPhase,
} from "@/domain/session";

export type PhaseHudVariant = "desktop" | "mobile";

export interface PhaseHudProps {
	currentPhase: InterviewPhase;
	turnCount: number;
	maxTurns: number;
	isCompleted?: boolean;
	variant?: PhaseHudVariant;
	focusLabel?: string;
	className?: string;
}

type PhaseStepState = "past" | "active" | "future";

const DESKTOP_PILL_CLASSES: Record<PhaseStepState, string> = {
	past: "text-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] border-[var(--accent-emerald)]",
	active:
		"text-[var(--accent-amber)] bg-[var(--accent-amber-soft)] border-[var(--accent-amber)] font-bold",
	future:
		"text-[var(--text-dim)] bg-[var(--bg-input)] border-[var(--border-subtle)]",
};

const MOBILE_DOT_CLASSES: Record<PhaseStepState, string> = {
	past: "w-2 h-[5px] bg-[var(--accent-emerald)]",
	active: "w-[18px] h-[5px] bg-[var(--accent-amber)]",
	future: "w-2 h-[5px] bg-[var(--border-subtle)]",
};

export function getPhaseLabel(phase: InterviewPhase): string {
	switch (phase) {
		case "intro":
			return "Intro";
		case "core_questions":
			return "Core";
		case "deep_dive":
			return "Deep Dive";
		case "candidate_questions":
			return "Perguntas";
		case "closing":
			return "Closing";
		default: {
			const _exhaustive: never = phase;
			return _exhaustive;
		}
	}
}

function getStepState(
	stepIndex: number,
	currentIndex: number,
	isCompleted: boolean,
): PhaseStepState {
	if (isCompleted || stepIndex < currentIndex) {
		return "past";
	}
	if (stepIndex === currentIndex) {
		return "active";
	}
	return "future";
}

function getStepPrefix(state: PhaseStepState): string {
	switch (state) {
		case "past":
			return "✓ ";
		case "active":
			return "> ";
		case "future":
			return "";
		default: {
			const _exhaustive: never = state;
			return _exhaustive;
		}
	}
}

export function PhaseHud({
	currentPhase,
	isCompleted = false,
	variant = "desktop",
	focusLabel,
	className = "",
}: PhaseHudProps) {
	const currentIndex = INTERVIEW_PHASE_ORDER.indexOf(currentPhase);

	switch (variant) {
		case "desktop":
			return (
				<div
					className={`flex items-center gap-1.5 ${className}`}
					aria-label="Fases da entrevista"
				>
					{INTERVIEW_PHASE_ORDER.map((phase, idx) => {
						const state = getStepState(idx, currentIndex, isCompleted);
						const isPast = state === "past";

						return (
							<div key={phase} className="flex items-center gap-1.5">
								<span
									className={`font-pixel-hud text-[10px] uppercase px-2.5 py-1 rounded-[3px] border whitespace-nowrap ${DESKTOP_PILL_CLASSES[state]}`}
								>
									{getStepPrefix(state)}
									{getPhaseLabel(phase)}
								</span>
								{idx < INTERVIEW_PHASE_ORDER.length - 1 ? (
									<span
										aria-hidden="true"
										className={`w-2.5 h-0.5 shrink-0 ${
											isPast
												? "bg-[var(--accent-emerald)]"
												: "bg-[var(--border-subtle)]"
										}`}
									/>
								) : null}
							</div>
						);
					})}
				</div>
			);
		case "mobile":
			return (
				<div
					className={`flex items-center justify-between gap-2 min-w-0 ${className}`}
					aria-label="Progresso da entrevista"
				>
					<div className="flex items-center gap-1 shrink-0">
						{INTERVIEW_PHASE_ORDER.map((phase, idx) => {
							const state = getStepState(idx, currentIndex, isCompleted);
							return (
								<span
									key={phase}
									aria-hidden="true"
									className={MOBILE_DOT_CLASSES[state]}
								/>
							);
						})}
						<span className="font-pixel-hud text-[9px] uppercase text-[var(--accent-amber)] ml-1 whitespace-nowrap">
							{isCompleted ? "Concluída" : getPhaseLabel(currentPhase)}
						</span>
					</div>

					{focusLabel ? (
						<span className="font-tech-mono text-[10px] text-[var(--text-secondary)] truncate">
							{focusLabel}
						</span>
					) : null}
				</div>
			);
		default: {
			const _exhaustive: never = variant;
			return _exhaustive;
		}
	}
}
