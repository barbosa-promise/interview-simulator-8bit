"use client";

import { useEffect, useRef, useState } from "react";
import { IngestJobOutcomeSchema, type JobPosting } from "@/domain/job";

export interface JobIntakeFormProps {
	onJobIngested: (job: JobPosting) => void;
	embedded?: boolean;
}

type IntakeTab = "text" | "url";

export function JobIntakeForm({
	onJobIngested,
	embedded = false,
}: JobIntakeFormProps) {
	const [activeTab, setActiveTab] = useState<IntakeTab>("text");
	const [rawText, setRawText] = useState("");
	const [url, setUrl] = useState("");
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [shouldFocusTextarea, setShouldFocusTextarea] = useState(false);
	const textareaRef = useRef<HTMLTextAreaElement>(null);

	useEffect(() => {
		if (!shouldFocusTextarea || activeTab !== "text") {
			return;
		}
		textareaRef.current?.focus();
		setShouldFocusTextarea(false);
	}, [shouldFocusTextarea, activeTab]);

	async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setError(null);
		setNotice(null);

		const payload = (() => {
			switch (activeTab) {
				case "text":
					return { kind: "text" as const, rawText: rawText.trim() };
				case "url":
					return { kind: "url" as const, url: url.trim() };
				default: {
					const _exhaustive: never = activeTab;
					return _exhaustive;
				}
			}
		})();

		if (payload.kind === "text" && !payload.rawText) {
			setError("Cole a descrição da vaga antes de continuar.");
			return;
		}

		if (payload.kind === "url" && !payload.url) {
			setError(
				"Informe uma URL pública do LinkedIn, Greenhouse, Lever ou Ashby.",
			);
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
					setShouldFocusTextarea(true);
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

	const containerClass = embedded
		? "space-y-3.5"
		: "neo-card p-4 space-y-3.5 border-[var(--border-pixel)]";

	return (
		<section className={containerClass}>
			<div className="flex items-center justify-between gap-2 flex-wrap">
				{embedded ? (
					<p className="text-[13px] text-[var(--text-secondary)]">
						Cole a descrição completa ou informe o link público da vaga.
					</p>
				) : (
					<h2 className="font-pixel-hud text-[10px] font-bold text-[var(--accent-amber)] uppercase tracking-[0.03em]">
						Dados da Vaga
					</h2>
				)}

				<div
					role="tablist"
					aria-label="Formato de entrada da vaga"
					className="inline-flex w-full sm:w-auto bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[3px] p-1 gap-1"
				>
					<button
						type="button"
						role="tab"
						aria-selected={activeTab === "text"}
						onClick={() => {
							setActiveTab("text");
							setError(null);
						}}
						className={`flex-1 sm:flex-none px-3 py-1.5 rounded-[2px] text-[12px] font-semibold transition-colors cursor-pointer ${
							activeTab === "text"
								? "bg-[var(--accent-amber)] text-[#0b0e17] font-bold"
								: "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
						}`}
					>
						Colar Texto
					</button>
					<button
						type="button"
						role="tab"
						aria-selected={activeTab === "url"}
						onClick={() => {
							setActiveTab("url");
							setError(null);
						}}
						className={`flex-1 sm:flex-none px-3 py-1.5 rounded-[2px] text-[12px] font-semibold transition-colors cursor-pointer ${
							activeTab === "url"
								? "bg-[var(--accent-amber)] text-[#0b0e17] font-bold"
								: "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
						}`}
					>
						Link (ATS)
					</button>
				</div>
			</div>

			{notice ? (
				<div
					role="status"
					className="border border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] rounded-[3px] p-2.5 text-[13px] text-[var(--accent-amber)]"
				>
					{notice}
				</div>
			) : null}

			{error ? (
				<div
					role="alert"
					className="border border-[var(--accent-rose)] bg-[var(--accent-rose-soft)] rounded-[3px] p-2.5 text-[13px] text-[var(--text-primary)]"
				>
					{error}
				</div>
			) : null}

			<form onSubmit={handleSubmit} className="space-y-3">
				{activeTab === "text" ? (
					<div className="space-y-1.5">
						<label
							htmlFor="job-raw-text"
							className="block font-pixel-hud text-[9px] text-[var(--text-secondary)] uppercase tracking-[0.03em]"
						>
							Descrição completa da vaga
						</label>
						<textarea
							ref={textareaRef}
							id="job-raw-text"
							rows={4}
							value={rawText}
							onChange={(e) => setRawText(e.target.value)}
							placeholder="Cole aqui o título, responsabilidades e requisitos da vaga..."
							className="neo-input w-full p-2.5 text-[13px] leading-relaxed resize-none placeholder:text-[var(--text-dim)]"
						/>
					</div>
				) : (
					<div className="space-y-1.5">
						<label
							htmlFor="job-url"
							className="block font-pixel-hud text-[9px] text-[var(--text-secondary)] uppercase tracking-[0.03em]"
						>
							URL pública (LinkedIn, Greenhouse, Lever ou Ashby)
						</label>
						<input
							id="job-url"
							type="url"
							value={url}
							onChange={(e) => setUrl(e.target.value)}
							placeholder="https://www.linkedin.com/jobs/view/1234567890/"
							className="neo-input w-full px-3 py-2.5 text-[13px] font-tech-mono placeholder:text-[var(--text-dim)]"
						/>
					</div>
				)}

				<div className="flex justify-end pt-1">
					<button
						type="submit"
						disabled={isSubmitting}
						className="neo-btn-primary neo-btn-emerald w-full sm:w-auto px-4 py-2.5 text-[14px]"
					>
						{isSubmitting ? "Analisando vaga..." : "Analisar Vaga →"}
					</button>
				</div>
			</form>
		</section>
	);
}
