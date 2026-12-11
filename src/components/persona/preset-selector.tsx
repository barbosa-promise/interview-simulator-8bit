"use client";

import { PERSONA_PRESETS, type PersonaPreset } from "@/engine/persona/presets";

export interface PresetSelectorProps {
	selectedPresetId: string | null;
	onSelectPreset: (preset: PersonaPreset) => void;
	onQuickStartPreset: (preset: PersonaPreset) => void;
	isStarting?: boolean;
	error?: string | null;
}

export function PresetSelector({
	selectedPresetId,
	onSelectPreset,
	onQuickStartPreset,
	isStarting = false,
	error = null,
}: PresetSelectorProps) {
	return (
		<section className="pixel-panel p-3 space-y-2.5">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<h2 className="font-pixel-display text-[11px] text-amber-400 uppercase">
					Início Rápido // Personas Prontas
				</h2>
				<span className="text-sm text-slate-400">
					Clique para carregar vaga + entrevistador na hora
				</span>
			</div>

			{error ? (
				<div
					role="alert"
					className="border-2 border-rose-500 bg-rose-950/60 p-2 text-base text-rose-200"
				>
					{error}
				</div>
			) : null}

			<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
				{PERSONA_PRESETS.map((preset) => {
					const isSelected = selectedPresetId === preset.id;
					return (
						<div
							key={preset.id}
							className={`border-2 p-2.5 flex flex-col justify-between gap-2 transition-colors ${
								isSelected
									? "border-amber-400 bg-amber-950/35"
									: "border-slate-700 bg-slate-900/70 hover:border-slate-500"
							}`}
						>
							<button
								type="button"
								onClick={() => onSelectPreset(preset)}
								aria-pressed={isSelected}
								className="text-left space-y-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 focus-visible:outline-offset-2"
							>
								<div className="flex items-start justify-between gap-1.5">
									<span className="font-pixel-display text-[10px] leading-snug text-slate-100">
										{preset.label}
									</span>
								</div>
								<span className="inline-block border border-slate-600 bg-slate-800 px-1.5 py-0.5 text-xs text-sky-300">
									{preset.badge}
								</span>
								<p className="text-sm text-slate-300 leading-tight">
									{preset.tagline}
								</p>
								<p className="text-xs text-amber-300/90">
									Entrevistador: {preset.persona.displayName}
								</p>
							</button>

							<div className="flex items-center justify-end gap-1.5 pt-1 border-t border-slate-800">
								<button
									type="button"
									disabled={isStarting}
									onClick={() => onQuickStartPreset(preset)}
									className="pixel-button w-full bg-emerald-500 text-slate-950 font-bold px-2.5 py-1 text-sm"
								>
									{isStarting && isSelected ? "Iniciando..." : "Iniciar Agora ▶"}
								</button>
							</div>
						</div>
					);
				})}
			</div>
		</section>
	);
}
