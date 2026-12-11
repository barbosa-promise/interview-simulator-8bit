"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
	deleteSessionBundle,
	listRecentSessions,
	type RecentSessionStatus,
	type RecentSessionSummary,
} from "@/adapters/client-store/session-storage";
import type { SessionId } from "@/domain/ids";

const INITIAL_VISIBLE_COUNT = 5;

interface StatusPresentation {
	readonly badgeLabel: string;
	readonly badgeClassName: string;
	readonly actionLabel: string;
	readonly actionClassName: string;
	readonly scoreLabel: string | null;
	readonly scoreClassName: string | null;
}

function getScoreBadgeClassName(overallScore: number): string {
	if (overallScore >= 4) {
		return "border-emerald-500/80 bg-emerald-950/60 text-emerald-300";
	}
	if (overallScore >= 3) {
		return "border-amber-500/80 bg-amber-950/60 text-amber-300";
	}
	return "border-rose-500/80 bg-rose-950/60 text-rose-300";
}

function getStatusPresentation(status: RecentSessionStatus): StatusPresentation {
	switch (status.kind) {
		case "in_progress":
			return {
				badgeLabel: `Em andamento (${status.turnCount}/${status.maxTurns})`,
				badgeClassName: "border-sky-500/70 bg-sky-950/50 text-sky-300",
				actionLabel: "Continuar ▶",
				actionClassName: "bg-emerald-500 text-slate-950",
				scoreLabel: null,
				scoreClassName: null,
			};
		case "completed_without_report":
			return {
				badgeLabel: "Sem avaliação",
				badgeClassName: "border-amber-500/70 bg-amber-950/50 text-amber-300",
				actionLabel: "Avaliar ▶",
				actionClassName: "bg-amber-400 text-slate-950",
				scoreLabel: null,
				scoreClassName: null,
			};
		case "evaluated":
			return {
				badgeLabel: "Concluída",
				badgeClassName: "border-emerald-500/70 bg-emerald-950/50 text-emerald-300",
				actionLabel: "Ver Scorecard",
				actionClassName: "bg-sky-400 text-slate-950",
				scoreLabel: `${status.overallScore.toFixed(1)}/5`,
				scoreClassName: getScoreBadgeClassName(status.overallScore),
			};
		default: {
			const _exhaustive: never = status;
			return _exhaustive;
		}
	}
}

export function RecentSessionsList() {
	const [sessions, setSessions] = useState<readonly RecentSessionSummary[]>([]);
	const [showAll, setShowAll] = useState(false);

	useEffect(() => {
		const syncSessions = () => {
			setSessions(listRecentSessions());
		};

		syncSessions();
		window.addEventListener("storage", syncSessions);
		return () => {
			window.removeEventListener("storage", syncSessions);
		};
	}, []);

	if (sessions.length === 0) {
		return null;
	}

	const visibleSessions = showAll
		? sessions
		: sessions.slice(0, INITIAL_VISIBLE_COUNT);
	const hasMore = sessions.length > INITIAL_VISIBLE_COUNT;

	function handleRemove(sessionId: SessionId) {
		deleteSessionBundle(sessionId);
		setSessions((prev) => prev.filter((item) => item.sessionId !== sessionId));
	}

	return (
		<section className="pixel-panel p-3 space-y-2.5" aria-label="Sessões Recentes">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<h2 className="font-pixel-display text-[11px] text-amber-400 uppercase">
					Sessões Recentes
				</h2>
				<span className="text-sm text-slate-400">
					Salvas localmente ({sessions.length})
				</span>
			</div>

			<ul className="space-y-1.5">
				{visibleSessions.map((item) => {
					const presentation = getStatusPresentation(item.status);
					return (
						<li
							key={item.sessionId}
							className="border-2 border-slate-700 bg-slate-900/70 px-2.5 py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
						>
							<div className="min-w-0 flex-1 space-y-0.5">
								<p className="font-pixel-display text-[10px] leading-snug text-slate-100 truncate">
									{item.jobTitle} — {item.company}
								</p>
								<p className="text-xs text-slate-400 truncate">
									Entrevistador:{" "}
									<span className="text-amber-300/90">
										{item.interviewerName}
									</span>
								</p>
							</div>

							<div className="flex flex-wrap items-center gap-2 shrink-0">
								<span
									className={`inline-block border px-1.5 py-0.5 text-xs ${presentation.badgeClassName}`}
								>
									{presentation.badgeLabel}
								</span>

								{presentation.scoreLabel !== null &&
								presentation.scoreClassName !== null ? (
									<span
										className={`font-pixel-display text-[10px] border-2 px-1.5 py-0.5 ${presentation.scoreClassName}`}
									>
										{presentation.scoreLabel}
									</span>
								) : null}

								<Link
									href={`/sessions/${item.sessionId}`}
									className={`pixel-button inline-block font-bold px-2.5 py-1 text-sm ${presentation.actionClassName}`}
								>
									{presentation.actionLabel}
								</Link>

								<button
									type="button"
									onClick={() => handleRemove(item.sessionId)}
									aria-label={`Remover sessão ${item.jobTitle}`}
									title="Remover sessão"
									className="border-2 border-slate-700 bg-slate-800/80 hover:border-rose-500 hover:text-rose-300 text-slate-400 px-2 py-1 text-sm leading-none cursor-pointer transition-colors"
								>
									×
								</button>
							</div>
						</li>
					);
				})}
			</ul>

			{hasMore ? (
				<div className="flex justify-end pt-0.5">
					<button
						type="button"
						onClick={() => setShowAll((prev) => !prev)}
						className="font-pixel-display text-[10px] text-sky-300 hover:text-amber-300 cursor-pointer"
					>
						{showAll ? "Mostrar menos" : `Ver todas (${sessions.length})`}
					</button>
				</div>
			) : null}
		</section>
	);
}
