"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
	loadSessionBundle,
	saveSessionBundle,
	type StoredSessionBundle,
} from "@/adapters/client-store/session-storage";
import { InterviewStage } from "@/components/interview/interview-stage";
import { SessionIdSchema } from "@/domain/ids";

type SessionLoadState =
	| { readonly kind: "loading" }
	| { readonly kind: "not_found" }
	| { readonly kind: "ready"; readonly bundle: StoredSessionBundle };

export default function SessionPage() {
	const params = useParams();
	const rawId = typeof params.id === "string" ? params.id : undefined;
	const [loadState, setLoadState] = useState<SessionLoadState>({
		kind: "loading",
	});

	useEffect(() => {
		const parsedSessionId = SessionIdSchema.safeParse(rawId);
		if (!parsedSessionId.success) {
			setLoadState({ kind: "not_found" });
			return;
		}

		const bundle = loadSessionBundle(parsedSessionId.data);
		if (bundle === null) {
			setLoadState({ kind: "not_found" });
			return;
		}

		setLoadState({ kind: "ready", bundle });
	}, [rawId]);

	switch (loadState.kind) {
		case "loading":
			return (
				<main className="min-h-screen bg-slate-950 text-slate-100 py-8 px-4">
					<div className="max-w-4xl mx-auto">
						<section className="pixel-panel p-6 text-center space-y-3">
							<p className="font-pixel-display text-[10px] uppercase text-amber-400">
								Simulador de Entrevista 8-Bit
							</p>
							<p className="font-pixel-display text-xs text-slate-200">
								Carregando sessão...
							</p>
						</section>
					</div>
				</main>
			);
		case "not_found":
			return (
				<main className="min-h-screen bg-slate-950 text-slate-100 py-8 px-4">
					<div className="max-w-4xl mx-auto">
						<section className="pixel-panel p-6 text-center space-y-4">
							<p className="font-pixel-display text-[10px] uppercase text-amber-400">
								Simulador de Entrevista 8-Bit
							</p>
							<h1 className="font-pixel-display text-sm text-rose-300">
								Sessão não encontrada neste navegador
							</h1>
							<p className="text-lg text-slate-300">
								As sessões são salvas localmente neste navegador. Crie uma nova
								entrevista na página inicial para continuar.
							</p>
							<div>
								<Link
									href="/"
									className="pixel-button inline-block bg-amber-400 text-slate-950 font-bold px-4 py-2 text-base"
								>
									Voltar para o Início
								</Link>
							</div>
						</section>
					</div>
				</main>
			);
		case "ready": {
			const { bundle } = loadState;
			return (
				<main className="min-h-screen bg-slate-950 text-slate-100 py-8 px-4">
					<div className="max-w-4xl mx-auto space-y-6">
						<header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b-2 border-slate-800 pb-4">
							<div>
								<p className="font-pixel-display text-[10px] uppercase text-amber-400">
									Simulador de Entrevista 8-Bit
								</p>
								<h1 className="font-pixel-display text-base text-slate-100 mt-1">
									{bundle.job.title} — {bundle.job.company}
								</h1>
							</div>
							<Link
								href="/"
								className="pixel-button self-start sm:self-auto shrink-0 whitespace-nowrap bg-slate-800 text-slate-100 font-bold px-3 py-1.5 text-sm"
							>
								← Início
							</Link>
						</header>

						<InterviewStage
							key={bundle.session.id}
							initialSession={bundle.session}
							job={bundle.job}
							persona={bundle.persona}
							initialTurns={bundle.turns}
							initialReport={bundle.report}
							onBundleChange={saveSessionBundle}
						/>
					</div>
				</main>
			);
		}
		default: {
			const _exhaustive: never = loadState;
			return _exhaustive;
		}
	}
}
