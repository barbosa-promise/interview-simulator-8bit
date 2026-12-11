"use client";

import { useRef, useState } from "react";
import { IngestJobOutcomeSchema, type JobPosting } from "@/domain/job";

export interface JobIntakeFormProps {
	onJobIngested: (job: JobPosting) => void;
}

type IntakeTab = "text" | "url";

export function JobIntakeForm({ onJobIngested }: JobIntakeFormProps) {
	const [activeTab, setActiveTab] = useState<IntakeTab>("text");
	const [rawText, setRawText] = useState("");
	const [url, setUrl] = useState("");
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const textareaRef = useRef<HTMLTextAreaElement>(null);

	async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setError(null);
		setNotice(null);

		const payload =
			activeTab === "text"
				? { kind: "text" as const, rawText: rawText.trim() }
				: { kind: "url" as const, url: url.trim() };

		if (activeTab === "text" && payload.kind === "text" && !payload.rawText) {
			setError("Cole a descrição da vaga antes de continuar.");
			return;
		}

		if (activeTab === "url" && payload.kind === "url" && !payload.url) {
			setError("Informe uma URL pública do LinkedIn, Greenhouse, Lever ou Ashby.");
			return;
		}

		setIsSubmitting(true);
		try {
			const response = await fetch("/api/jobs/ingest", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(payload),
			});

			const data: unknown = await response.json();
			if (!response.ok) {
				setError("Não foi possível processar a vaga. Verifique os dados.");
				return;
			}

			const parsed = IngestJobOutcomeSchema.safeParse(data);
			if (!parsed.success) {
				setError("Resposta inesperada do servidor ao processar a vaga.");
				return;
			}

			const outcome = parsed.data;
			switch (outcome.kind) {
				case "ok":
					onJobIngested(outcome.job);
					break;
				case "manual_paste_required":
					setActiveTab("text");
					setNotice(outcome.message);
					setTimeout(() => {
						textareaRef.current?.focus();
					}, 0);
					break;
				default: {
					const _exhaustive: never = outcome;
					return _exhaustive;
				}
			}
		} catch {
			setError("Erro de rede ao enviar a vaga.");
		} finally {
			setIsSubmitting(false);
		}
	}

	return (
		<section className="pixel-panel p-3 space-y-2.5">
			<div className="flex items-center justify-between gap-2 flex-wrap">
				<h2 className="font-pixel-display text-[11px] text-amber-400 uppercase">
					1. Dados da Vaga
				</h2>
				<div className="flex flex-wrap gap-2 w-full sm:w-auto">
					<button
						type="button"
						onClick={() => {
							setActiveTab("text");
							setError(null);
						}}
						className={`pixel-button flex-1 sm:flex-none px-2.5 py-1 text-base ${
							activeTab === "text"
								? "bg-amber-500 text-slate-950 font-bold"
								: "bg-slate-800 text-slate-200"
						}`}
					>
						Colar Texto
					</button>
					<button
						type="button"
						onClick={() => {
							setActiveTab("url");
							setError(null);
						}}
						className={`pixel-button flex-1 sm:flex-none px-2.5 py-1 text-base ${
							activeTab === "url"
								? "bg-amber-500 text-slate-950 font-bold"
								: "bg-slate-800 text-slate-200"
						}`}
					>
						Link (LinkedIn / ATS)
					</button>
				</div>
			</div>

			{notice ? (
				<div
					role="status"
					className="border-2 border-amber-400 bg-amber-950/60 p-3 text-lg text-amber-200"
				>
					{notice}
				</div>
			) : null}

			{error ? (
				<div
					role="alert"
					className="border-2 border-rose-500 bg-rose-950/60 p-3 text-lg text-rose-200"
				>
					{error}
				</div>
			) : null}

			<form onSubmit={handleSubmit} className="space-y-2.5">
				{activeTab === "text" ? (
					<div>
						<label
							htmlFor="job-raw-text"
							className="block text-base text-slate-300 mb-1"
						>
							Descrição completa da vaga:
						</label>
						<textarea
							ref={textareaRef}
							id="job-raw-text"
							rows={4}
							value={rawText}
							onChange={(e) => setRawText(e.target.value)}
							placeholder="Cole aqui o título, responsabilidades e requisitos da vaga..."
							className="pixel-input w-full p-2 text-base leading-snug resize-none"
						/>
					</div>
				) : (
					<div>
						<label
							htmlFor="job-url"
							className="block text-base text-slate-300 mb-1"
						>
							URL da vaga (LinkedIn, Greenhouse, Lever ou Ashby):
						</label>
						<input
							id="job-url"
							type="url"
							value={url}
							onChange={(e) => setUrl(e.target.value)}
							placeholder="https://www.linkedin.com/jobs/view/1234567890/"
							className="pixel-input w-full p-2 text-base"
						/>
					</div>
				)}

				<div className="flex justify-end">
					<button
						type="submit"
						disabled={isSubmitting}
						className="pixel-button w-full sm:w-auto bg-emerald-500 text-slate-950 font-bold px-3.5 py-1.5 text-base"
					>
						{isSubmitting ? "Analisando vaga..." : "Analisar Vaga"}
					</button>
				</div>
			</form>
		</section>
	);
}
