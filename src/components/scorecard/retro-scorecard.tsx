"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CloseIcon } from "@/components/ui/icons";
import type { EvaluationReport } from "@/domain/evaluation";
import type {
	JobPosting,
	JobRequirementCategory,
	JobRequirementPriority,
} from "@/domain/job";
import type { InterviewTurn } from "@/domain/session";
import { extractWeakCriteria } from "@/engine/session/weak-points-drill";

export interface RetroScorecardProps {
	report: EvaluationReport;
	job: JobPosting;
	interviewerName: string;
	turns?: readonly InterviewTurn[];
	onStartWeakPointsDrill?: () => void;
	isStartingDrill?: boolean;
	drillError?: string | null;
}

type RankTone = "emerald" | "amber" | "rose";

interface RankResult {
	readonly letter: string;
	readonly tone: RankTone;
}

const RANK_THRESHOLDS: readonly {
	readonly minScore: number;
	readonly letter: string;
	readonly tone: RankTone;
}[] = [
	{ minScore: 4.7, letter: "S", tone: "emerald" },
	{ minScore: 4.4, letter: "A+", tone: "emerald" },
	{ minScore: 4.1, letter: "A", tone: "emerald" },
	{ minScore: 3.8, letter: "A-", tone: "emerald" },
	{ minScore: 3.4, letter: "B+", tone: "amber" },
	{ minScore: 3.0, letter: "B", tone: "amber" },
	{ minScore: 2.5, letter: "C+", tone: "amber" },
	{ minScore: 2.0, letter: "C", tone: "rose" },
	{ minScore: 0, letter: "D", tone: "rose" },
];

const RANK_TONE_CLASSES: Record<
	RankTone,
	{ readonly box: string; readonly letter: string; readonly badge: string }
> = {
	emerald: {
		box: "bg-[var(--accent-emerald-soft)] border-[var(--accent-emerald)]",
		letter: "text-[var(--accent-emerald)]",
		badge:
			"border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]",
	},
	amber: {
		box: "bg-[var(--accent-amber-soft)] border-[var(--accent-amber)]",
		letter: "text-[var(--accent-amber)]",
		badge:
			"border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]",
	},
	rose: {
		box: "bg-[var(--accent-rose-soft)] border-[var(--accent-rose)]",
		letter: "text-[var(--accent-rose)]",
		badge:
			"border-[var(--accent-rose)] bg-[var(--accent-rose-soft)] text-[var(--accent-rose)]",
	},
};

const CATEGORY_LABELS: Record<JobRequirementCategory, string> = {
	technical: "Técnico",
	behavioral: "Comportamental",
	domain: "Domínio",
	leadership: "Liderança",
};

const PRIORITY_LABELS: Record<JobRequirementPriority, string> = {
	must_have: "Essencial",
	nice_to_have: "Diferencial",
};

export function computeRank(score: number): RankResult {
	for (const threshold of RANK_THRESHOLDS) {
		if (score >= threshold.minScore) {
			return { letter: threshold.letter, tone: threshold.tone };
		}
	}
	return { letter: "D", tone: "rose" };
}

function getScoreTone(score: number): RankTone {
	if (score >= 4) {
		return "emerald";
	}
	if (score >= 3) {
		return "amber";
	}
	return "rose";
}

function getShortTabLabel(label: string): string {
	const cleaned = label.trim();
	if (cleaned.length <= 18) {
		return cleaned;
	}
	const prefix = cleaned.split(/[:(—–-]/)[0]?.trim() ?? cleaned;
	if (prefix.length >= 4 && prefix.length <= 18) {
		return prefix;
	}
	return `${cleaned.slice(0, 17).trimEnd()}…`;
}

function renderScorePips(score: number) {
	const clamped = Math.max(0, Math.min(5, Math.round(score)));
	const activeClass =
		score >= 4
			? "bg-[var(--accent-emerald)] border-[var(--accent-emerald)]"
			: score >= 3
				? "bg-[var(--accent-amber)] border-[var(--accent-amber)]"
				: "bg-[var(--accent-rose)] border-[var(--accent-rose)]";

	return (
		<div
			className="inline-flex items-center gap-1 shrink-0"
			aria-label={`Nota ${score} de 5`}
		>
			{[1, 2, 3, 4, 5].map((pip) => (
				<span
					key={pip}
					className={`inline-block w-[13px] h-[9px] border ${
						pip <= clamped
							? activeClass
							: "bg-[var(--bg-surface-alt)] border-[var(--border-subtle)]"
					}`}
				/>
			))}
		</div>
	);
}

export function RetroScorecard({
	report,
	job,
	interviewerName,
	turns,
	onStartWeakPointsDrill,
	isStartingDrill = false,
	drillError = null,
}: RetroScorecardProps) {
	const [selectedCriterionId, setSelectedCriterionId] = useState<string | null>(
		report.criteriaScores[0]?.criterionId ?? null,
	);
	const [isTranscriptOpen, setIsTranscriptOpen] = useState(false);

	useEffect(() => {
		if (!isTranscriptOpen) {
			return;
		}
		function handleKeyDown(event: KeyboardEvent) {
			if (event.key === "Escape") {
				setIsTranscriptOpen(false);
			}
		}
		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [isTranscriptOpen]);

	const requirementById = new Map(
		job.requirements.map((req) => [req.id, req]),
	);
	const turnNumberById = new Map(
		(turns ?? []).map((turn, idx) => [turn.id, idx + 1]),
	);

	const rank = computeRank(report.overallScore);
	const rankStyle = RANK_TONE_CLASSES[rank.tone];
	const selectedCriterion =
		report.criteriaScores.find(
			(item) => item.criterionId === selectedCriterionId,
		) ?? report.criteriaScores[0];
	const selectedRequirement = selectedCriterion
		? requirementById.get(selectedCriterion.criterionId)
		: undefined;
	const hasTranscript = Boolean(turns && turns.length > 0);
	const weakCriteriaCount = extractWeakCriteria(job, report).length;
	const showWeakPointsDrill =
		weakCriteriaCount > 0 && onStartWeakPointsDrill !== undefined;
	const drillButtonLabel = isStartingDrill
		? "Preparando treino..."
		: `Treinar Pontos Fracos (${weakCriteriaCount} · 4 turnos)`;

	return (
		<section
			className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]"
			aria-label="Relatório de Avaliação"
		>
			<header className="shrink-0 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] px-3.5 lg:px-8 py-2.5 flex items-center justify-between gap-2.5">
				<div className="flex items-center gap-2.5 min-w-0">
					<span className="font-pixel-hud text-[10px] font-bold text-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] border border-[var(--accent-emerald)] px-2 py-1 rounded-[3px] whitespace-nowrap shrink-0">
						✓ SCORECARD
					</span>
					<h1 className="font-bold text-sm truncate">
						{job.title}
						<span className="hidden sm:inline font-normal text-[var(--text-secondary)]">
							{" "}
							· {job.company}
						</span>
					</h1>
				</div>

				<div className="flex items-center gap-2 shrink-0">
					{hasTranscript ? (
						<button
							type="button"
							onClick={() => setIsTranscriptOpen(true)}
							className="hidden lg:inline-flex neo-btn-ghost px-3 py-1.5 text-xs"
						>
							Revisar Transcrição
						</button>
					) : null}
					{showWeakPointsDrill ? (
						<button
							type="button"
							onClick={onStartWeakPointsDrill}
							disabled={isStartingDrill}
							className="hidden lg:inline-flex neo-btn-primary px-3 py-1.5 text-xs whitespace-nowrap"
						>
							{drillButtonLabel}
						</button>
					) : null}
					<Link
						href="/"
						className="hidden lg:inline-flex neo-btn-primary neo-btn-emerald px-3 py-1.5 text-xs whitespace-nowrap"
					>
						Nova Entrevista →
					</Link>
				</div>
			</header>

			<div className="flex-1 min-h-0 flex flex-col px-4 py-3.5 lg:px-8 lg:py-5 gap-3.5 lg:gap-5 overflow-y-auto lg:overflow-hidden">
				{drillError ? (
					<div
						role="alert"
						className="shrink-0 bg-[var(--accent-rose-soft)] border border-[var(--accent-rose)] rounded-[3px] px-3 py-2 text-xs text-[var(--text-primary)]"
					>
						{drillError}
					</div>
				) : null}
				<div className="shrink-0 neo-card p-3.5 lg:p-5 flex items-center gap-3.5 lg:gap-6 border-[1.5px] border-[var(--border-pixel)]">
					<div
						className={`border-2 rounded-[3px] px-3.5 py-2.5 text-center shrink-0 ${rankStyle.box}`}
					>
						<span
							className={`font-pixel-display text-xl block mb-1 ${rankStyle.letter}`}
						>
							{rank.letter}
						</span>
						<span className="font-tech-mono text-[11px] text-[var(--text-primary)] whitespace-nowrap">
							{report.overallScore.toFixed(1)} / 5
						</span>
					</div>

					<div className="min-w-0 flex flex-col gap-1.5">
						<span className="font-pixel-hud text-[9px] uppercase tracking-wide text-[var(--accent-amber)]">
							{hasTranscript && turns
								? `${String(turns.length).padStart(2, "0")} TURNOS · `
								: ""}
							{report.criteriaScores.length} CRITÉRIOS · {interviewerName}
						</span>
						<p className="text-[13px] lg:text-sm leading-relaxed text-[var(--text-primary)]">
							{report.summary}
						</p>
					</div>
				</div>

				<div
					className="flex lg:hidden gap-1.5 overflow-x-auto shrink-0 pb-0.5 [scrollbar-width:none]"
					role="tablist"
					aria-label="Critérios avaliados"
				>
					{report.criteriaScores.map((criterion) => {
						const req = requirementById.get(criterion.criterionId);
						const isActive =
							selectedCriterion?.criterionId === criterion.criterionId;
						const tabLabel = getShortTabLabel(
							req ? req.label : criterion.criterionId,
						);

						return (
							<button
								key={criterion.criterionId}
								type="button"
								role="tab"
								aria-selected={isActive}
								onClick={() => setSelectedCriterionId(criterion.criterionId)}
								className={`shrink-0 whitespace-nowrap rounded-[3px] px-2.5 py-2 font-pixel-hud text-[10px] cursor-pointer transition-colors ${
									isActive
										? "bg-[var(--accent-amber-soft)] border-[1.5px] border-[var(--accent-amber)] text-[var(--accent-amber)] font-bold"
										: "bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)]"
								}`}
							>
								{tabLabel} {criterion.score}/5
							</button>
						);
					})}
				</div>

				<div className="flex-1 lg:min-h-0 lg:grid lg:grid-cols-[380px_1fr] lg:gap-5 flex flex-col">
					<aside
						className="hidden lg:flex lg:flex-col gap-2.5 overflow-y-auto pr-1"
						aria-label="Lista de critérios avaliados"
					>
						{report.criteriaScores.map((criterion) => {
							const req = requirementById.get(criterion.criterionId);
							const isActive =
								selectedCriterion?.criterionId === criterion.criterionId;
							const tone = getScoreTone(criterion.score);

							return (
								<button
									key={criterion.criterionId}
									type="button"
									aria-pressed={isActive}
									onClick={() => setSelectedCriterionId(criterion.criterionId)}
									className={`w-full text-left rounded-[8px] p-3.5 flex flex-col gap-2 cursor-pointer transition-colors ${
										isActive
											? "bg-[var(--bg-surface-alt)] border-[1.5px] border-[var(--accent-amber)]"
											: "bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-pixel)]"
									}`}
								>
									<div className="flex items-start justify-between gap-2">
										<div className="min-w-0 space-y-0.5">
											{req ? (
												<span className="font-pixel-hud text-[9px] uppercase text-[var(--text-dim)] block">
													{CATEGORY_LABELS[req.category]} ·{" "}
													{PRIORITY_LABELS[req.priority]}
												</span>
											) : null}
											<span className="text-sm font-semibold text-[var(--text-primary)] block leading-snug">
												{req ? req.label : criterion.criterionId}
											</span>
										</div>
										<span
											className={`font-pixel-hud text-[10px] font-bold px-2 py-0.5 rounded-[3px] border shrink-0 ${RANK_TONE_CLASSES[tone].badge}`}
										>
											{criterion.score}/5
										</span>
									</div>
									{renderScorePips(criterion.score)}
								</button>
							);
						})}
					</aside>

					{selectedCriterion ? (
						<article
							className="shrink-0 lg:shrink lg:min-h-0 lg:overflow-y-auto neo-card p-4 lg:p-6 space-y-3.5"
							aria-label="Detalhes do critério selecionado"
						>
							<div className="flex flex-wrap items-center justify-between gap-2.5 pb-2 border-b border-[var(--border-subtle)]">
								<div className="min-w-0">
									<h2 className="text-base lg:text-lg font-bold text-[var(--text-primary)] leading-snug">
										{selectedRequirement
											? selectedRequirement.label
											: selectedCriterion.criterionId}
									</h2>
									{selectedRequirement ? (
										<span className="font-pixel-hud text-[9px] uppercase text-[var(--text-dim)] mt-0.5 block">
											{CATEGORY_LABELS[selectedRequirement.category]} ·{" "}
											{PRIORITY_LABELS[selectedRequirement.priority]}
										</span>
									) : null}
								</div>
								<div className="flex items-center gap-2.5 shrink-0">
									{renderScorePips(selectedCriterion.score)}
									<span
										className={`font-pixel-hud text-[10px] font-bold px-2 py-0.5 rounded-[3px] border ${
											RANK_TONE_CLASSES[getScoreTone(selectedCriterion.score)]
												.badge
										}`}
									>
										{selectedCriterion.score}/5
									</span>
								</div>
							</div>

							<div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 lg:gap-3.5">
								<div className="bg-[var(--bg-input)] border border-[var(--border-subtle)] border-l-[3px] border-l-[var(--accent-emerald)] rounded-[3px] p-3 space-y-1.5">
									<h3 className="font-pixel-hud text-[9px] uppercase tracking-wide text-[var(--accent-emerald)]">
										✓ Pontos Fortes
									</h3>
									{selectedCriterion.strengths.length > 0 ? (
										<ul className="space-y-1 text-[13px] leading-relaxed text-[var(--text-primary)]">
											{selectedCriterion.strengths.map((item, idx) => (
												<li key={idx}>{item}</li>
											))}
										</ul>
									) : (
										<p className="text-[13px] text-[var(--text-dim)]">
											Nenhum ponto forte destacado.
										</p>
									)}
								</div>

								<div className="bg-[var(--bg-input)] border border-[var(--border-subtle)] border-l-[3px] border-l-[var(--accent-rose)] rounded-[3px] p-3 space-y-1.5">
									<h3 className="font-pixel-hud text-[9px] uppercase tracking-wide text-[var(--accent-rose)]">
										! Gaps Identificados
									</h3>
									{selectedCriterion.gaps.length > 0 ? (
										<ul className="space-y-1 text-[13px] leading-relaxed text-[var(--text-primary)]">
											{selectedCriterion.gaps.map((item, idx) => (
												<li key={idx}>{item}</li>
											))}
										</ul>
									) : (
										<p className="text-[13px] text-[var(--text-dim)]">
											Nenhum gap crítico identificado.
										</p>
									)}
								</div>
							</div>

							{selectedCriterion.citations.length > 0 ? (
								<div className="bg-[var(--accent-cyan-soft)] border-l-[3px] border-l-[var(--accent-cyan)] rounded-[3px] p-3 space-y-2">
									<h3 className="font-pixel-hud text-[9px] uppercase tracking-wide text-[var(--accent-cyan)]">
										Evidência Citada
									</h3>
									<div className="space-y-2">
										{selectedCriterion.citations.map((citation, idx) => {
											const resolvedTurn = turnNumberById.get(citation.turnId);
											const turnTag = resolvedTurn
												? `TURNO #${String(resolvedTurn).padStart(2, "0")}`
												: citation.turnId;

											return (
												<blockquote
													key={`${citation.turnId}-${idx}`}
													className="text-[13px] leading-relaxed text-[var(--text-primary)] space-y-1"
												>
													<p>&ldquo;{citation.quote}&rdquo;</p>
													<footer className="font-tech-mono text-[10px] text-[var(--accent-cyan)]">
														{turnTag}
													</footer>
												</blockquote>
											);
										})}
									</div>
								</div>
							) : null}

							<div className="bg-[var(--bg-surface-alt)] border border-[var(--accent-amber)] rounded-[3px] p-3 space-y-1.5">
								<h3 className="font-pixel-hud text-[9px] uppercase tracking-wide text-[var(--accent-amber)]">
									★ Como elevar para 5/5
								</h3>
								<p className="text-[13px] leading-relaxed text-[var(--text-primary)]">
									{selectedCriterion.rewriteSuggestion}
								</p>
							</div>
						</article>
					) : null}
				</div>
			</div>

			<div className="flex flex-col lg:hidden shrink-0 bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] px-4 py-2.5 gap-2 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
				{showWeakPointsDrill ? (
					<button
						type="button"
						onClick={onStartWeakPointsDrill}
						disabled={isStartingDrill}
						className="neo-btn-primary w-full py-2.5 px-3 text-[13px]"
					>
						{drillButtonLabel}
					</button>
				) : null}
				<div className="flex items-center gap-2.5">
					{hasTranscript ? (
						<button
							type="button"
							onClick={() => setIsTranscriptOpen(true)}
							className="neo-btn-ghost flex-1 py-2.5 text-[13px]"
						>
							Ver Conversa
						</button>
					) : null}
					<Link
						href="/"
						className="neo-btn-primary neo-btn-emerald flex-1 py-2.5 text-[13px]"
					>
						Nova Entrevista →
					</Link>
				</div>
			</div>

			{isTranscriptOpen && hasTranscript && turns ? (
				<div
					className="fixed inset-0 z-50 bg-[#05070c]/80 flex items-end lg:items-center justify-center lg:p-6"
					onClick={(event) => {
						if (event.target === event.currentTarget) {
							setIsTranscriptOpen(false);
						}
					}}
				>
					<div
						role="dialog"
						aria-modal="true"
						aria-label="Transcrição da conversa"
						className="w-full max-w-2xl max-h-[82dvh] flex flex-col bg-[var(--bg-surface)] border-t-2 lg:border-2 border-[var(--accent-amber)] rounded-t-[14px] lg:rounded-[8px] overflow-hidden"
					>
						<div className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 border-b border-[var(--border-subtle)]">
							<span className="font-pixel-hud text-[10px] uppercase text-[var(--accent-cyan)]">
								Transcrição da Conversa ({turns.length} turnos)
							</span>
							<button
								type="button"
								onClick={() => setIsTranscriptOpen(false)}
								aria-label="Fechar transcrição"
								className="w-7 h-7 rounded-[3px] bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] hover:border-[var(--accent-amber)] text-[var(--text-primary)] grid place-items-center cursor-pointer"
							>
								<CloseIcon size={14} />
							</button>
						</div>

						<div className="flex-1 overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))] lg:pb-4 space-y-2.5">
							{turns.map((turn, idx) => {
								switch (turn.speaker) {
									case "interviewer":
										return (
											<div
												key={`${turn.id}-${idx}`}
												className="rounded-[6px] p-3 bg-[var(--bg-input)] border border-[var(--border-subtle)] space-y-1"
											>
												<div className="font-pixel-hud text-[9px] uppercase text-[var(--accent-amber)]">
													{interviewerName} · Turno #
													{String(idx + 1).padStart(2, "0")}
												</div>
												<p className="text-[13px] leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap">
													{turn.content}
												</p>
											</div>
										);
									case "candidate":
										return (
											<div
												key={`${turn.id}-${idx}`}
												className="ml-5 rounded-[6px] p-3 bg-[var(--accent-cyan-soft)] border border-[var(--accent-cyan)] border-r-[3px] space-y-1"
											>
												<div className="font-pixel-hud text-[9px] uppercase text-[var(--accent-cyan)]">
													Você · Turno #{String(idx + 1).padStart(2, "0")}
												</div>
												<p className="text-[13px] leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap">
													{turn.content}
												</p>
											</div>
										);
									default: {
										const _exhaustive: never = turn;
										return _exhaustive;
									}
								}
							})}
						</div>
					</div>
				</div>
			) : null}
		</section>
	);
}
