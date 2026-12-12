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
			className="pixel-panel p-4 space-y-3"
		>
			<div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-slate-800 pb-2">
				<h3 className="font-pixel-display text-[10px] uppercase text-sky-400">
					Resposta Sugerida para esta Pergunta
				</h3>
				<button
					type="button"
					onClick={handleToggle}
					disabled={!isRevealed && disabled}
					aria-expanded={isRevealed}
					className="px-2 py-1 border-2 border-sky-500 bg-sky-950/70 font-pixel-display text-[10px] uppercase text-sky-200 hover:bg-sky-900/70 disabled:opacity-50 cursor-pointer"
				>
					{isRevealed ? "Ocultar (Blur)" : "Revelar"}
				</button>
			</div>

			{!isRevealed ? (
				<div className="relative min-h-[76px] flex items-center justify-center overflow-hidden border border-slate-800 bg-slate-950/70 p-3">
					<p
						aria-hidden="true"
						className="text-lg leading-snug text-slate-300 blur-sm select-none pointer-events-none opacity-75"
					>
						{suggestedAnswer ? suggestedAnswer.answer : BLURRED_PLACEHOLDER}
					</p>
					<div className="absolute inset-0 flex items-center justify-center bg-slate-950/40 p-2">
						<button
							type="button"
							onClick={handleReveal}
							disabled={disabled}
							className="px-3 py-2 border-2 border-amber-400 bg-slate-950/95 font-pixel-display text-[10px] uppercase text-amber-300 hover:bg-amber-950/80 disabled:opacity-50 cursor-pointer"
						>
							👁 Ver resposta sugerida
						</button>
					</div>
				</div>
			) : isLoading ? (
				<p
					role="status"
					aria-live="polite"
					className="text-lg text-sky-300 animate-pulse"
				>
					Gerando resposta sugerida para esta pergunta...
				</p>
			) : error ? (
				<div className="flex flex-wrap items-center justify-between gap-3 border border-rose-700 bg-rose-950/50 p-3">
					<p role="alert" className="text-base text-rose-200">
						{error}
					</p>
					<button
						type="button"
						onClick={onRequestSuggestion}
						disabled={disabled || isLoading}
						className="px-3 py-1 border-2 border-rose-400 bg-rose-950/80 font-pixel-display text-[10px] uppercase text-rose-200 hover:bg-rose-900/80 disabled:opacity-50 cursor-pointer"
					>
						Tentar novamente
					</button>
				</div>
			) : suggestedAnswer ? (
				<div className="space-y-3">
					<p className="text-lg leading-snug text-slate-100 whitespace-pre-wrap">
						{suggestedAnswer.answer}
					</p>
					<div className="border-t border-slate-800 pt-2 space-y-1.5">
						<h4 className="font-pixel-display text-[9px] uppercase text-amber-400">
							Pontos-chave
						</h4>
						<ul className="list-disc list-inside space-y-1 text-base text-slate-300">
							{suggestedAnswer.keyPoints.map((point, index) => (
								<li key={index}>{point}</li>
							))}
						</ul>
					</div>
				</div>
			) : (
				<div className="flex justify-center py-2">
					<button
						type="button"
						onClick={onRequestSuggestion}
						disabled={disabled}
						className="px-3 py-2 border-2 border-sky-400 bg-sky-950/70 font-pixel-display text-[10px] uppercase text-sky-200 hover:bg-sky-900/70 disabled:opacity-50 cursor-pointer"
					>
						Gerar resposta sugerida
					</button>
				</div>
			)}
		</section>
	);
}
