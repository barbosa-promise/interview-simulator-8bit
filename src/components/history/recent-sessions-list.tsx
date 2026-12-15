"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
	deleteSessionBundle,
	listRecentSessions,
	type RecentSessionStatus,
	type RecentSessionSummary,
} from "@/adapters/client-store/session-storage";
import { CloseIcon } from "@/components/ui/icons";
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
		return "border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]";
	}
	if (overallScore >= 3) {
		return "border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]";
	}
	return "border-[var(--accent-rose)] bg-[var(--accent-rose-soft)] text-[var(--accent-rose)]";
}

function getStatusPresentation(status: RecentSessionStatus): StatusPresentation {
	switch (status.kind) {
		case "in_progress":
			return {
				badgeLabel: `Em andamento (${status.turnCount}/${status.maxTurns})`,
				badgeClassName:
					"border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]",
				actionLabel: "Continuar →",
				actionClassName: "neo-btn-primary neo-btn-emerald",
				scoreLabel: null,
				scoreClassName: null,
			};
		case "completed_without_report":
			return {
				badgeLabel: "Sem avaliação",
				badgeClassName:
					"border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]",
				actionLabel: "Avaliar →",
				actionClassName: "neo-btn-primary",
				scoreLabel: null,
				scoreClassName: null,
			};
		case "evaluated":
			return {
				badgeLabel: "Concluída",
				badgeClassName:
					"border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]",
				actionLabel: "Ver Scorecard",
				actionClassName: "neo-btn-ghost",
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
		<section
			className="neo-card w-full p-4 md:p-5 space-y-3 border-[1.5px] border-[var(--border-pixel)]"
			aria-label="Sessões Recentes"
		>
			<div className="flex flex-wrap items-center justify-between gap-2">
				<h2 className="font-pixel-hud text-[10px] font-bold text-[var(--accent-amber)] uppercase tracking-[0.03em]">
					Sessões Recentes
				</h2>
				<span className="font-tech-mono text-[11px] text-[var(--text-dim)]">
					Salvas localmente ({sessions.length})
				</span>
			</div>

			<ul className="space-y-2">
				{visibleSessions.map((item) => {
					const presentation = getStatusPresentation(item.status);
					return (
						<li
							key={item.sessionId}
							className="bg-[var(--bg-input)] border border-[var(--border-subtle)] hover:border-[var(--border-pixel)] rounded-[6px] px-3 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 transition-colors"
						>
							<div className="min-w-0 flex-1 space-y-0.5">
								<p className="text-sm font-semibold leading-snug text-[var(--text-primary)] truncate">
									{item.jobTitle} · {item.company}
								</p>
								<p className="font-tech-mono text-[11px] text-[var(--text-secondary)] truncate">
									Entrevistador:{" "}
									<span className="text-[var(--accent-amber)]">
										{item.interviewerName}
									</span>
								</p>
							</div>

							<div className="flex flex-wrap items-center gap-2 shrink-0">
								<span
									className={`inline-flex items-center rounded-[3px] border px-2 py-0.5 font-pixel-hud text-[9px] font-bold uppercase whitespace-nowrap ${presentation.badgeClassName}`}
								>
									{presentation.badgeLabel}
								</span>

								{presentation.scoreLabel !== null &&
								presentation.scoreClassName !== null ? (
									<span
										className={`inline-flex items-center rounded-[3px] border px-2 py-0.5 font-tech-mono text-[11px] font-bold whitespace-nowrap ${presentation.scoreClassName}`}
									>
										{presentation.scoreLabel}
									</span>
								) : null}

								<Link
									href={`/sessions/${item.sessionId}`}
									className={`${presentation.actionClassName} px-3 py-1.5 text-xs whitespace-nowrap`}
								>
									{presentation.actionLabel}
								</Link>

								<button
									type="button"
									onClick={() => handleRemove(item.sessionId)}
									aria-label={`Remover sessão ${item.jobTitle}`}
									title="Remover sessão"
									className="w-[28px] h-[28px] rounded-[3px] bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] hover:border-[var(--accent-rose)] hover:text-[var(--accent-rose)] text-[var(--text-secondary)] grid place-items-center cursor-pointer transition-colors"
								>
									<CloseIcon size={13} />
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
						className="font-pixel-hud text-[10px] font-bold uppercase text-[var(--accent-cyan)] hover:text-[var(--accent-amber)] cursor-pointer transition-colors"
					>
						{showAll ? "Mostrar menos" : `Ver todas (${sessions.length})`}
					</button>
				</div>
			) : null}
		</section>
	);
}
