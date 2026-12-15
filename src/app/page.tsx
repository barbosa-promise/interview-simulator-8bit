"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { startLocalSession } from "@/adapters/client-store/session-storage";
import { RecentSessionsList } from "@/components/history/recent-sessions-list";
import { JobIntakeForm } from "@/components/intake/job-intake-form";
import { RequirementsPreview } from "@/components/intake/requirements-preview";
import { PersonaTraitChips } from "@/components/persona/persona-controls";
import { OfficeScene } from "@/components/pixel/office-scene";
import {
	CloseIcon,
	LinkIcon,
	SlidersIcon,
	ZapIcon,
} from "@/components/ui/icons";
import type { JobPosting } from "@/domain/job";
import {
	InterviewerPersonaSchema,
	type InterviewLanguage,
	type InterviewerExpression,
	type InterviewerPersona,
	type PersonaRigor,
	type PersonaTraits,
} from "@/domain/persona";
import { PERSONA_PRESETS, type PersonaPreset } from "@/engine/persona/presets";
import { mapTraitsToSpriteAppearance } from "@/engine/persona/sprite-mapper";

type HomeSheet =
	| { readonly kind: "closed" }
	| { readonly kind: "custom_job" }
	| { readonly kind: "tune_persona" };

type HomeSource =
	| { readonly kind: "preset"; readonly preset: PersonaPreset }
	| {
			readonly kind: "custom";
			readonly job: JobPosting;
			readonly generatedPersona: InterviewerPersona | null;
	  };

type StartStatus = "idle" | "generating" | "starting";

const PRESET_SHORT_LABELS: Readonly<Record<string, string>> = {
	"backend-java-senior": "Backend Java",
	"frontend-react-ts": "Frontend React",
	"fullstack-node-react": "Fullstack",
	"devops-cloud-sre": "DevOps SRE",
	"tech-lead-staff": "Tech Lead",
};

function getDefaultPreset(): PersonaPreset {
	const first = PERSONA_PRESETS[0];
	if (!first) {
		throw new Error("PERSONA_PRESETS must define at least one preset.");
	}
	return first;
}

function getPresetShortLabel(preset: PersonaPreset): string {
	return PRESET_SHORT_LABELS[preset.id] ?? preset.label;
}

function formatRigorLabel(rigor: PersonaRigor): string {
	switch (rigor) {
		case "supportive":
			return "acolhedor";
		case "standard":
			return "padrão";
		case "challenging":
			return "desafiador";
		default: {
			const _exhaustive: never = rigor;
			return _exhaustive;
		}
	}
}

function getNextLanguage(language: InterviewLanguage): InterviewLanguage {
	switch (language) {
		case "pt-BR":
			return "en-US";
		case "en-US":
			return "pt-BR";
		default: {
			const _exhaustive: never = language;
			return _exhaustive;
		}
	}
}

function formatStartButtonLabel(status: StartStatus): string {
	switch (status) {
		case "idle":
			return "Quickstart · Começar Agora →";
		case "generating":
			return "Gerando...";
		case "starting":
			return "Iniciando...";
		default: {
			const _exhaustive: never = status;
			return _exhaustive;
		}
	}
}

const DEFAULT_PRESET = getDefaultPreset();

export default function HomePage() {
	const router = useRouter();
	const [source, setSource] = useState<HomeSource>({
		kind: "preset",
		preset: DEFAULT_PRESET,
	});
	const [traits, setTraits] = useState<PersonaTraits>(
		DEFAULT_PRESET.persona.traits,
	);
	const [sheet, setSheet] = useState<HomeSheet>({ kind: "closed" });
	const [startStatus, setStartStatus] = useState<StartStatus>("idle");
	const [startError, setStartError] = useState<string | null>(null);

	useEffect(() => {
		if (sheet.kind === "closed") {
			return;
		}

		function handleKeyDown(event: KeyboardEvent) {
			if (event.key === "Escape") {
				setSheet({ kind: "closed" });
			}
		}

		window.addEventListener("keydown", handleKeyDown);
		return () => {
			window.removeEventListener("keydown", handleKeyDown);
		};
	}, [sheet.kind]);

	const appearance = mapTraitsToSpriteAppearance(traits);

	const expression: InterviewerExpression =
		traits.humorStyle === "office_awkward"
			? "awkward_smile"
			: source.kind === "preset" || source.generatedPersona
				? "impressed"
				: "neutral";

	const sceneSpeaker = (() => {
		switch (source.kind) {
			case "preset":
				return {
					name: source.preset.persona.displayName,
					roleTitle: source.preset.persona.roleTitle,
				};
			case "custom":
				return source.generatedPersona
					? {
							name: source.generatedPersona.displayName,
							roleTitle: source.generatedPersona.roleTitle,
						}
					: {
							name: "Entrevistador 8-Bit",
							roleTitle: source.job.title,
						};
			default: {
				const _exhaustive: never = source;
				return _exhaustive;
			}
		}
	})();

	const summary = (() => {
		switch (source.kind) {
			case "preset":
				return {
					title: `${source.preset.label} · ${source.preset.job.company}`,
					sub: `${source.preset.tagline.replaceAll("•", "·")} | Rigor ${formatRigorLabel(traits.rigor)}`,
				};
			case "custom":
				return {
					title: `${source.job.title} · ${source.job.company}`,
					sub: `${source.job.requirements.length} requisitos | Rigor ${formatRigorLabel(traits.rigor)} | ${traits.language}`,
				};
			default: {
				const _exhaustive: never = source;
				return _exhaustive;
			}
		}
	})();

	function handleTraitsChange(nextTraits: PersonaTraits) {
		setTraits(nextTraits);
		setStartError(null);
		setSource((prev) =>
			prev.kind === "custom" ? { ...prev, generatedPersona: null } : prev,
		);
	}

	function handleToggleLanguage() {
		handleTraitsChange({
			...traits,
			language: getNextLanguage(traits.language),
		});
	}

	function handleSelectPreset(preset: PersonaPreset) {
		setSource({ kind: "preset", preset });
		setTraits({
			...preset.persona.traits,
			language: traits.language,
		});
		setStartError(null);
	}

	function handleCustomJobIngested(job: JobPosting) {
		setSource({
			kind: "custom",
			job,
			generatedPersona: null,
		});
		setStartError(null);
		setSheet({ kind: "closed" });
	}

	async function handleStartInterview() {
		setStartError(null);

		switch (source.kind) {
			case "preset": {
				setStartStatus("starting");
				try {
					const persona: InterviewerPersona = {
						...source.preset.persona,
						traits,
						appearance: mapTraitsToSpriteAppearance(traits),
					};
					const bundle = startLocalSession({
						job: source.preset.job,
						persona,
					});
					router.push(`/sessions/${bundle.session.id}`);
				} catch {
					setStartError(
						"Não foi possível salvar a sessão localmente neste navegador.",
					);
					setStartStatus("idle");
				}
				return;
			}
			case "custom": {
				let personaToUse = source.generatedPersona;

				if (!personaToUse) {
					setStartStatus("generating");
					try {
						const response = await fetch("/api/personas/generate", {
							method: "POST",
							headers: { "Content-Type": "application/json" },
							body: JSON.stringify({ job: source.job, traits }),
						});

						const data: unknown = await response.json();
						if (!response.ok) {
							setStartError("Não foi possível gerar o entrevistador.");
							setStartStatus("idle");
							return;
						}

						const parsed = InterviewerPersonaSchema.safeParse(data);
						if (!parsed.success) {
							setStartError("Resposta inválida ao gerar o entrevistador.");
							setStartStatus("idle");
							return;
						}

						personaToUse = parsed.data;
						setSource({
							kind: "custom",
							job: source.job,
							generatedPersona: parsed.data,
						});
					} catch {
						setStartError("Erro de rede ao gerar o entrevistador.");
						setStartStatus("idle");
						return;
					}
				}

				setStartStatus("starting");
				try {
					const bundle = startLocalSession({
						job: source.job,
						persona: personaToUse,
					});
					router.push(`/sessions/${bundle.session.id}`);
				} catch {
					setStartError(
						"Não foi possível salvar a sessão localmente neste navegador.",
					);
					setStartStatus("idle");
				}
				return;
			}
			default: {
				const _exhaustive: never = source;
				return _exhaustive;
			}
		}
	}

	function renderSheet(activeSheet: HomeSheet) {
		switch (activeSheet.kind) {
			case "closed":
				return null;
			case "custom_job":
				return (
					<div
						className="fixed inset-0 z-50 bg-[rgba(5,7,12,0.72)] backdrop-blur-[2px] flex items-end md:items-center justify-center md:p-5"
						onClick={(event) => {
							if (event.target === event.currentTarget) {
								setSheet({ kind: "closed" });
							}
						}}
					>
						<div
							role="dialog"
							aria-modal="true"
							aria-labelledby="home-sheet-title"
							className="w-full max-w-[520px] max-h-[88dvh] overflow-y-auto bg-[var(--bg-surface)] border-t-2 md:border-2 border-[var(--accent-amber)] rounded-t-[14px] md:rounded-[8px] p-4 sm:p-5 space-y-4 shadow-[0_24px_70px_rgba(0,0,0,0.65)]"
						>
							<div className="flex items-center justify-between gap-2">
								<h2
									id="home-sheet-title"
									className="font-pixel-hud text-[11px] font-bold text-[var(--accent-amber)] tracking-[0.03em]"
								>
									COLAR SUA VAGA
								</h2>
								<button
									type="button"
									aria-label="Fechar"
									onClick={() => setSheet({ kind: "closed" })}
									className="w-[30px] h-[30px] rounded-[3px] bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] hover:border-[var(--accent-amber)] text-[var(--text-primary)] grid place-items-center cursor-pointer transition-colors"
								>
									<CloseIcon size={14} />
								</button>
							</div>

							<JobIntakeForm onJobIngested={handleCustomJobIngested} embedded />
						</div>
					</div>
				);
			case "tune_persona":
				return (
					<div
						className="fixed inset-0 z-50 bg-[rgba(5,7,12,0.72)] backdrop-blur-[2px] flex items-end md:items-center justify-center md:p-5"
						onClick={(event) => {
							if (event.target === event.currentTarget) {
								setSheet({ kind: "closed" });
							}
						}}
					>
						<div
							role="dialog"
							aria-modal="true"
							aria-labelledby="home-sheet-title"
							className="w-full max-w-[520px] max-h-[88dvh] overflow-y-auto bg-[var(--bg-surface)] border-t-2 md:border-2 border-[var(--accent-amber)] rounded-t-[14px] md:rounded-[8px] p-4 sm:p-5 space-y-4 shadow-[0_24px_70px_rgba(0,0,0,0.65)]"
						>
							<div className="flex items-center justify-between gap-2">
								<h2
									id="home-sheet-title"
									className="font-pixel-hud text-[11px] font-bold text-[var(--accent-amber)] tracking-[0.03em]"
								>
									CALIBRAR ENTREVISTADOR
								</h2>
								<button
									type="button"
									aria-label="Fechar"
									onClick={() => setSheet({ kind: "closed" })}
									className="w-[30px] h-[30px] rounded-[3px] bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] hover:border-[var(--accent-amber)] text-[var(--text-primary)] grid place-items-center cursor-pointer transition-colors"
								>
									<CloseIcon size={14} />
								</button>
							</div>

							<PersonaTraitChips
								traits={traits}
								onTraitsChange={handleTraitsChange}
							/>

							<p className="text-[12px] text-[var(--text-dim)]">
								Os ajustes atualizam o visual e o estilo do entrevistador na
								hora.
							</p>

							<button
								type="button"
								onClick={() => setSheet({ kind: "closed" })}
								className="neo-btn-primary w-full py-3 text-[14px]"
							>
								Aplicar
							</button>
						</div>
					</div>
				);
			default: {
				const _exhaustive: never = activeSheet;
				return _exhaustive;
			}
		}
	}

	const isBusy = startStatus !== "idle";

	return (
		<div className="min-h-dvh flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
			<header className="w-full px-5 py-3 md:px-9 md:py-4 flex items-center justify-between shrink-0">
				<div className="flex items-center gap-2.5">
					<div className="w-[26px] h-[26px] rounded-[3px] bg-[var(--accent-amber)] text-[#0b0e17] grid place-items-center font-pixel-display text-[8px] shrink-0">
						8B
					</div>
					<span className="font-pixel-display text-[9px] sm:text-[11px] tracking-[0.04em] text-[var(--text-primary)]">
						INTERVIEW SIMULATOR
					</span>
				</div>

				<button
					type="button"
					onClick={handleToggleLanguage}
					aria-label={`Alternar idioma da entrevista. Atual: ${traits.language}`}
					className="font-pixel-hud text-[10px] font-bold text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-pixel)] rounded-[3px] px-2.5 py-1 cursor-pointer transition-colors"
				>
					{traits.language.toUpperCase()}
				</button>
			</header>

			<main className="flex-1 flex flex-col items-center md:justify-center px-[18px] pt-1 pb-5 md:px-10 md:py-6">
				<div className="max-w-[740px] mx-auto w-full flex flex-col items-center gap-3.5 md:gap-5">
					<div className="relative w-full h-[174px] max-w-[354px] md:max-w-[290px] mx-auto rounded-[8px] overflow-hidden border-2 border-[var(--border-pixel)] bg-[#111827] shrink-0">
						<OfficeScene
							appearance={appearance}
							expression={expression}
							className="w-full h-full border-0 rounded-none"
						/>

						<div className="absolute top-2.5 left-2.5 right-2.5 z-30 flex items-center justify-between pointer-events-none">
							<span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-[3px] font-pixel-hud text-[10px] font-bold tracking-[0.03em] text-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] border border-[var(--accent-emerald)] whitespace-nowrap">
								<span className="w-1.5 h-1.5 bg-current inline-block" />
								PRONTO
							</span>
						</div>

						<div className="absolute bottom-2 left-2 right-2 z-30 bg-[rgba(11,14,23,0.88)] border border-[var(--border-pixel)] rounded-[3px] px-2 py-1 text-[11px] font-semibold flex items-center justify-between gap-1.5 whitespace-nowrap overflow-hidden">
							<span className="truncate text-[var(--text-primary)]">
								{sceneSpeaker.name}
							</span>
							<span className="font-tech-mono text-[10px] font-normal text-[var(--accent-amber)] truncate">
								{sceneSpeaker.roleTitle}
							</span>
						</div>
					</div>

					<div className="w-full flex flex-col gap-1.5 text-left md:text-center md:items-center">
						<h1 className="text-[24px] md:text-[32px] font-bold leading-[1.18] tracking-tight text-[var(--text-primary)]">
							Treine sua entrevista em 8 bits
						</h1>
						<p className="text-[14px] md:text-[15px] leading-[1.45] text-[var(--text-secondary)] max-w-[540px]">
							Comece agora com um toque em uma vaga pronta ou cole a sua para
							praticar por voz ou texto.
						</p>
					</div>

					<section className="neo-card w-full p-4 md:p-6 space-y-3.5 md:space-y-4 border-[1.5px] border-[var(--border-pixel)]">
						<div className="flex items-center justify-between gap-2">
							<span className="inline-flex items-center gap-1.5 whitespace-nowrap font-pixel-hud text-[10px] font-bold text-[var(--accent-amber)]">
								<ZapIcon size={12} />
								QUICKSTART
							</span>

							<button
								type="button"
								onClick={() => setSheet({ kind: "tune_persona" })}
								className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 px-1.5 py-1 rounded-[3px] text-[12px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] transition-colors cursor-pointer"
							>
								<SlidersIcon size={12} />
								Ajustar
							</button>
						</div>

						<div className="flex flex-wrap gap-2">
							{PERSONA_PRESETS.map((preset) => {
								const isSelected =
									source.kind === "preset" && source.preset.id === preset.id;
								return (
									<button
										key={preset.id}
										type="button"
										aria-pressed={isSelected}
										disabled={isBusy}
										onClick={() => handleSelectPreset(preset)}
										className={`flex-1 min-w-[100px] px-2.5 py-2 rounded-[3px] text-[13px] text-center transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
											isSelected
												? "bg-[var(--accent-amber-soft)] border-[1.5px] border-[var(--accent-amber)] text-[var(--accent-amber)] font-bold"
												: "bg-[var(--bg-input)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-pixel)] hover:text-[var(--text-primary)] font-semibold"
										}`}
									>
										{getPresetShortLabel(preset)}
									</button>
								);
							})}
						</div>

						{source.kind === "custom" ? (
							<div className="space-y-2.5">
								<div className="flex items-center justify-between gap-2 flex-wrap">
									<span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-[3px] font-pixel-hud text-[9px] font-bold text-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] border border-[var(--accent-cyan)]">
										<span className="w-1.5 h-1.5 bg-current inline-block" />
										VAGA PERSONALIZADA ATIVA
									</span>
									<button
										type="button"
										onClick={() => handleSelectPreset(DEFAULT_PRESET)}
										className="text-[12px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline underline-offset-4 cursor-pointer"
									>
										Voltar aos presets
									</button>
								</div>

								<RequirementsPreview
									job={source.job}
									onChangeJob={() => setSheet({ kind: "custom_job" })}
								/>
							</div>
						) : null}

						{startError ? (
							<div
								role="alert"
								className="border border-[var(--accent-rose)] bg-[var(--accent-rose-soft)] rounded-[3px] p-2.5 text-[13px] text-[var(--text-primary)]"
							>
								{startError}
							</div>
						) : null}

						<div className="pt-3 border-t border-[var(--border-subtle)] flex flex-col md:flex-row md:items-center md:justify-between gap-3">
							<div className="min-w-0">
								<div className="text-[14px] font-bold text-[var(--text-primary)] truncate">
									{summary.title}
								</div>
								<div className="font-tech-mono text-[11px] text-[var(--text-secondary)] mt-0.5 truncate">
									{summary.sub}
								</div>
							</div>

							<button
								type="button"
								disabled={isBusy}
								onClick={handleStartInterview}
								className="neo-btn-primary neo-btn-emerald w-full md:w-auto px-5 py-3 text-[15px] shrink-0"
							>
								{formatStartButtonLabel(startStatus)}
							</button>
						</div>
					</section>

					<button
						type="button"
						onClick={() => setSheet({ kind: "custom_job" })}
						className="w-full bg-[var(--bg-input)] border border-[var(--border-subtle)] hover:border-[var(--border-pixel)] rounded-[8px] px-4 py-3 flex items-center justify-between gap-3 cursor-pointer transition-colors text-left"
					>
						<div className="flex items-center gap-3 min-w-0">
							<LinkIcon
								size={15}
								className="text-[var(--text-secondary)] shrink-0"
							/>
							<div className="min-w-0">
								<strong className="block text-[13px] font-bold text-[var(--text-primary)]">
									Usar sua própria vaga
								</strong>
								<span className="block text-[12px] text-[var(--text-dim)] leading-snug">
									Cole o texto ou link do LinkedIn, Greenhouse, Lever ou Ashby
								</span>
							</div>
						</div>
						<span className="text-[13px] font-bold text-[var(--accent-amber)] whitespace-nowrap shrink-0">
							Colar →
						</span>
					</button>

					<RecentSessionsList />
				</div>
			</main>

			{renderSheet(sheet)}
		</div>
	);
}
