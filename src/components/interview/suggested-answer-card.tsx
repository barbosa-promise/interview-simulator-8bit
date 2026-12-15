"use client";

import { useState } from "react";
import type { TurnId } from "@/domain/ids";
import type { SuggestedAnswer } from "@/domain/session";

export interface SuggestedAnswerCardProps {
	questionTurnId: TurnId;
	suggestedAnswer: SuggestedAnswer | undefined;
	isLoading: boolean;
	error: string | null;
	disabled: boolean;
	onRequestSuggestion: () => void;
}

const BLURRED_PLACEHOLDER =
	"Estruture sua resposta com contexto do projeto, a decisão técnica tomada, os trade-offs avaliados e métricas concretas de impacto entregues.";

export function SuggestedAnswerCard({
	questionTurnId,
	suggestedAnswer,
	isLoading,
	error,
	disabled,
	onRequestSuggestion,
}: SuggestedAnswerCardProps) {
	const [revealedTurnId, setRevealedTurnId] = useState<TurnId | null>(null);
	const isRevealed = revealedTurnId === questionTurnId;

	function handleReveal() {
		setRevealedTurnId(questionTurnId);
		if (suggestedAnswer === undefined && !isLoading) {
			onRequestSuggestion();
		}
	}

	function handleToggle() {
		if (isRevealed) {
			setRevealedTurnId(null);
			return;
		}
		handleReveal();
	}

	return (
		<section
			aria-label="Resposta Sugerida para esta Pergunta"
			className="neo-card border-[var(--border-subtle)] p-3.5 space-y-2.5"
		>
			<div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
				<h3 className="font-pixel-hud text-[9px] font-bold uppercase tracking-wide text-[var(--accent-cyan)]">
					Resposta Sugerida para esta Pergunta
				</h3>
				<button
					type="button"
					onClick={handleToggle}
					disabled={!isRevealed && disabled}
					aria-expanded={isRevealed}
					className="px-2.5 py-1 rounded-[3px] border border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] font-pixel-hud text-[9px] font-bold uppercase text-[var(--accent-cyan)] hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition"
				>
					{isRevealed ? "Ocultar (Blur)" : "Revelar"}
				</button>
			</div>

			{!isRevealed ? (
				<div className="relative min-h-[72px] flex items-center justify-center overflow-hidden rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-input)] p-3">
					<p
						aria-hidden="true"
						className="text-sm leading-relaxed text-[var(--text-secondary)] blur-sm select-none pointer-events-none opacity-75"
					>
						{suggestedAnswer ? suggestedAnswer.answer : BLURRED_PLACEHOLDER}
					</p>
					<div className="absolute inset-0 flex items-center justify-center bg-[rgba(11,14,23,0.45)] p-2">
						<button
							type="button"
							onClick={handleReveal}
							disabled={disabled}
							className="px-3 py-1.5 rounded-[3px] border border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] font-pixel-hud text-[10px] font-bold uppercase text-[var(--accent-amber)] hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition"
						>
							Ver resposta sugerida
						</button>
					</div>
				</div>
			) : isLoading ? (
				<p
					role="status"
					aria-live="polite"
					className="text-sm text-[var(--accent-cyan)] animate-pulse"
				>
					Gerando resposta sugerida para esta pergunta...
				</p>
			) : error ? (
				<div className="flex flex-wrap items-center justify-between gap-2.5 rounded-[3px] border border-[var(--accent-rose)] bg-[var(--accent-rose-soft)] p-2.5">
					<p role="alert" className="text-sm text-[var(--text-primary)]">
						{error}
					</p>
					<button
						type="button"
						onClick={onRequestSuggestion}
						disabled={disabled || isLoading}
						className="px-2.5 py-1 rounded-[3px] border border-[var(--accent-rose)] bg-[var(--bg-surface-alt)] font-pixel-hud text-[9px] font-bold uppercase text-[var(--accent-rose)] hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition"
					>
						Tentar novamente
					</button>
				</div>
			) : suggestedAnswer ? (
				<div className="space-y-2.5">
					<p className="text-sm leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap">
						{suggestedAnswer.answer}
					</p>
					<div className="border-t border-[var(--border-subtle)] pt-2.5 space-y-1.5">
						<h4 className="font-pixel-hud text-[9px] font-bold uppercase tracking-wide text-[var(--accent-amber)]">
							Pontos-chave
						</h4>
						<ul className="list-disc list-inside space-y-1 text-sm leading-relaxed text-[var(--text-secondary)]">
							{suggestedAnswer.keyPoints.map((point, index) => (
								<li key={index}>{point}</li>
							))}
						</ul>
					</div>
				</div>
			) : (
				<div className="flex justify-center py-1.5">
					<button
						type="button"
						onClick={onRequestSuggestion}
						disabled={disabled}
						className="px-3 py-1.5 rounded-[3px] border border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] font-pixel-hud text-[10px] font-bold uppercase text-[var(--accent-cyan)] hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition"
					>
						Gerar resposta sugerida
					</button>
				</div>
			)}
		</section>
	);
}
