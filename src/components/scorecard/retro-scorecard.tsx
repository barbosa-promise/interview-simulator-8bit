"use client";

import Link from "next/link";
import type { EvaluationReport } from "@/domain/evaluation";
import type { JobPosting } from "@/domain/job";
import { WEAK_POINT_MAX_SCORE } from "@/engine/session/weak-points-drill";

export interface RetroScorecardProps {
	report: EvaluationReport;
	job: JobPosting;
	interviewerName: string;
	onStartWeakPointsDrill?: () => void;
	isStartingDrill?: boolean;
	drillError?: string | null;
}

function getScoreBadgeClasses(score: number): string {
	if (score >= 4) {
		return "border-emerald-500 bg-emerald-950/70 text-emerald-300";
	}
	if (score >= 3) {
		return "border-amber-500 bg-amber-950/70 text-amber-300";
	}
	return "border-rose-500 bg-rose-950/70 text-rose-300";
}

function renderScoreBar(score: number) {
	const clamped = Math.max(0, Math.min(5, Math.round(score)));
	return (
		<div className="flex items-center gap-1" aria-label={`Nota ${score} de 5`}>
			{[1, 2, 3, 4, 5].map((pip) => (
				<span
					key={pip}
					className={`inline-block w-4 h-3 border border-slate-700 ${
						pip <= clamped ? "bg-amber-400" : "bg-slate-900"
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
	onStartWeakPointsDrill,
	isStartingDrill = false,
	drillError = null,
}: RetroScorecardProps) {
	const requirementById = new Map(
		job.requirements.map((req) => [req.id, req]),
	);
	const weakCriteriaCount = report.criteriaScores.filter(
		(item) => item.score <= WEAK_POINT_MAX_SCORE,
	).length;

	return (
		<section className="space-y-6" aria-label="Relatório de Avaliação">
			<div className="pixel-panel p-6 space-y-4">
				<div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b-2 border-slate-700 pb-4">
					<div>
						<p className="font-pixel-display text-[10px] uppercase text-amber-400">
							Missão Concluída — Scorecard
						</p>
						<h2 className="font-pixel-display text-lg text-slate-100 mt-1">
							{job.title} @ {job.company}
						</h2>
						<p className="text-base text-slate-400 mt-0.5">
							Entrevistador(a): {interviewerName}
						</p>
					</div>

					<div
						className={`px-4 py-3 border-2 text-center shrink-0 ${getScoreBadgeClasses(
							report.overallScore,
						)}`}
					>
						<div className="font-pixel-display text-[10px] uppercase opacity-80">
							Nota Geral
						</div>
						<div className="font-pixel-display text-2xl mt-1">
							{report.overallScore.toFixed(1)} / 5
						</div>
					</div>
				</div>

				<div className="space-y-2">
					<h3 className="font-pixel-display text-xs uppercase text-slate-300">
						Resumo Executivo
					</h3>
					<p className="text-xl leading-snug text-slate-200">{report.summary}</p>
				</div>
			</div>

			<div className="space-y-4">
				<h3 className="font-pixel-display text-xs uppercase text-amber-400">
					Critérios Avaliados ({report.criteriaScores.length})
				</h3>

				{report.criteriaScores.map((criterion) => {
					const requirement = requirementById.get(criterion.criterionId);
					return (
						<article
							key={criterion.criterionId}
							className="pixel-panel p-5 space-y-4"
						>
							<div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b-2 border-slate-800 pb-3">
								<div>
									<h4 className="font-pixel-display text-xs text-slate-100">
										{requirement ? requirement.label : criterion.criterionId}
									</h4>
									{requirement ? (
										<span className="text-sm text-slate-400 uppercase">
											{requirement.category} · {requirement.priority}
										</span>
									) : null}
								</div>
								<div className="flex items-center gap-3">
									{renderScoreBar(criterion.score)}
									<span
										className={`px-2 py-0.5 border-2 font-pixel-display text-xs ${getScoreBadgeClasses(
											criterion.score,
										)}`}
									>
										{criterion.score}/5
									</span>
								</div>
							</div>

							<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
								<div className="space-y-1.5">
									<h5 className="font-pixel-display text-[10px] uppercase text-emerald-400">
										Pontos Fortes
									</h5>
									{criterion.strengths.length > 0 ? (
										<ul className="list-disc list-inside space-y-1 text-lg text-slate-200">
											{criterion.strengths.map((item, idx) => (
												<li key={idx}>{item}</li>
											))}
										</ul>
									) : (
										<p className="text-base text-slate-500">
											Nenhum ponto forte destacado.
										</p>
									)}
								</div>

								<div className="space-y-1.5">
									<h5 className="font-pixel-display text-[10px] uppercase text-rose-400">
										Gaps Identificados
									</h5>
									{criterion.gaps.length > 0 ? (
										<ul className="list-disc list-inside space-y-1 text-lg text-slate-200">
											{criterion.gaps.map((item, idx) => (
												<li key={idx}>{item}</li>
											))}
										</ul>
									) : (
										<p className="text-base text-slate-500">
											Nenhum gap crítico identificado.
										</p>
									)}
								</div>
							</div>

							{criterion.citations.length > 0 ? (
								<div className="space-y-1.5 border-t border-slate-800 pt-3">
									<h5 className="font-pixel-display text-[10px] uppercase text-sky-400">
										Evidências Citadas
									</h5>
									<div className="space-y-2">
										{criterion.citations.map((citation, idx) => (
											<blockquote
												key={`${citation.turnId}-${idx}`}
												className="border-l-4 border-sky-600 bg-slate-950/70 px-3 py-2 text-base text-slate-300"
											>
												<p>&ldquo;{citation.quote}&rdquo;</p>
												<footer className="text-xs text-slate-500 mt-1">
													Turno: {citation.turnId}
												</footer>
											</blockquote>
										))}
									</div>
								</div>
							) : null}

							<div className="border-t border-slate-800 pt-3">
								<h5 className="font-pixel-display text-[10px] uppercase text-amber-400 mb-1">
									Sugestão de Reescrita
								</h5>
								<p className="text-lg text-slate-200 bg-slate-950/60 border border-slate-800 p-3">
									{criterion.rewriteSuggestion}
								</p>
							</div>
						</article>
					);
				})}
			</div>

			<div className="space-y-3 pt-2">
				{drillError ? (
					<div
						role="alert"
						className="pixel-panel border-rose-500 bg-rose-950/60 p-3 text-rose-200 text-base"
					>
						{drillError}
					</div>
				) : null}

				<div className="flex flex-wrap items-center justify-end gap-3">
					{weakCriteriaCount > 0 && onStartWeakPointsDrill ? (
						<button
							type="button"
							onClick={onStartWeakPointsDrill}
							disabled={isStartingDrill}
							className="pixel-button bg-amber-400 text-slate-950 font-bold px-4 py-2 text-base disabled:opacity-50 cursor-pointer"
						>
							{isStartingDrill
								? "Preparando treino..."
								: `Treinar Pontos Fracos (${weakCriteriaCount} ${
										weakCriteriaCount === 1 ? "critério" : "critérios"
									} · 4 turnos)`}
						</button>
					) : weakCriteriaCount === 0 ? (
						<p className="text-base text-emerald-300">
							Nenhum ponto fraco (nota &lt;= 3) nesta avaliação.
						</p>
					) : null}

					<Link href="/" className="pixel-button inline-block">
						Nova Entrevista (Outra Persona)
					</Link>
				</div>
			</div>
		</section>
	);
}
