"use client";

import { useState } from "react";
import type {
	JobPosting,
	JobRequirementPriority,
	JobSeniority,
} from "@/domain/job";

export interface RequirementsPreviewProps {
	job: JobPosting;
	onChangeJob?: () => void;
}

function formatSeniority(seniority: JobSeniority): string {
	switch (seniority) {
		case "junior":
			return "Júnior";
		case "mid":
			return "Pleno";
		case "senior":
			return "Sênior";
		case "staff_plus":
			return "Staff+";
		case "unknown":
			return "Não especificado";
		default: {
			const _exhaustive: never = seniority;
			return _exhaustive;
		}
	}
}

function priorityBadgeClass(priority: JobRequirementPriority): string {
	switch (priority) {
		case "must_have":
			return "border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]";
		case "nice_to_have":
			return "border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]";
		default: {
			const _exhaustive: never = priority;
			return _exhaustive;
		}
	}
}

function priorityLabel(priority: JobRequirementPriority): string {
	switch (priority) {
		case "must_have":
			return "Obrigatório";
		case "nice_to_have":
			return "Diferencial";
		default: {
			const _exhaustive: never = priority;
			return _exhaustive;
		}
	}
}

export function RequirementsPreview({
	job,
	onChangeJob,
}: RequirementsPreviewProps) {
	const [isExpanded, setIsExpanded] = useState(false);

	return (
		<section className="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[6px] p-3 space-y-2.5">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<div className="min-w-0 space-y-1">
					<p className="text-[13px] sm:text-[14px] text-[var(--text-primary)] font-bold leading-snug truncate">
						{job.title} · {job.company}
					</p>
					<span className="inline-block font-tech-mono text-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] rounded-[3px] px-1.5 py-0.5 text-[var(--text-secondary)]">
						Senioridade: {formatSeniority(job.seniority)}
					</span>
				</div>

				<div className="flex items-center gap-1.5 shrink-0">
					<button
						type="button"
						aria-expanded={isExpanded}
						onClick={() => setIsExpanded((prev) => !prev)}
						className="neo-btn-ghost px-2.5 py-1 text-[11px]"
					>
						{isExpanded
							? `Ocultar (${job.requirements.length})`
							: `Requisitos (${job.requirements.length})`}
					</button>

					{onChangeJob ? (
						<button
							type="button"
							onClick={onChangeJob}
							className="neo-btn-ghost px-2.5 py-1 text-[11px] text-[var(--accent-amber)]"
						>
							Alterar
						</button>
					) : null}
				</div>
			</div>

			{isExpanded ? (
				<div className="pt-2.5 border-t border-[var(--border-subtle)]">
					<ul className="flex flex-wrap gap-1.5">
						{job.requirements.map((req) => (
							<li
								key={req.id}
								className={`border rounded-[3px] px-2 py-1 text-[12px] flex items-center gap-1.5 ${priorityBadgeClass(
									req.priority,
								)}`}
							>
								<span className="font-pixel-hud text-[9px] uppercase opacity-90">
									{priorityLabel(req.priority)}
								</span>
								<span className="text-[var(--text-primary)]">{req.label}</span>
							</li>
						))}
					</ul>
				</div>
			) : null}
		</section>
	);
}
