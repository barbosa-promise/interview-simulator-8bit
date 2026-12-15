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
				<main className="min-h-dvh w-full flex items-center justify-center p-4 bg-[var(--bg-canvas)] text-[var(--text-primary)]">
					<section className="neo-card border-[1.5px] border-[var(--border-pixel)] max-w-md w-full p-6 text-center space-y-3">
						<p className="font-pixel-hud text-[10px] uppercase tracking-wider text-[var(--accent-amber)]">
							Simulador de Entrevista 8-Bit
						</p>
						<p className="text-sm font-medium text-[var(--text-secondary)]">
							Carregando sessão...
						</p>
					</section>
				</main>
			);
		case "not_found":
			return (
				<main className="min-h-dvh w-full flex items-center justify-center p-4 bg-[var(--bg-canvas)] text-[var(--text-primary)]">
					<section className="neo-card border-[1.5px] border-[var(--border-pixel)] max-w-md w-full p-6 text-center space-y-4">
						<p className="font-pixel-hud text-[10px] uppercase tracking-wider text-[var(--accent-amber)]">
							Simulador de Entrevista 8-Bit
						</p>
						<h1 className="text-lg font-bold text-[var(--accent-rose)]">
							Sessão não encontrada neste navegador
						</h1>
						<p className="text-sm leading-relaxed text-[var(--text-secondary)]">
							As sessões são salvas localmente neste navegador. Crie uma nova
							entrevista na página inicial para continuar.
						</p>
						<div className="pt-1">
							<Link
								href="/"
								className="neo-btn-primary px-5 py-2.5 text-sm"
							>
								Voltar para o Início
							</Link>
						</div>
					</section>
				</main>
			);
		case "ready": {
			const { bundle } = loadState;
			return (
				<main className="h-dvh w-full overflow-hidden flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
					<InterviewStage
						key={bundle.session.id}
						initialSession={bundle.session}
						job={bundle.job}
						persona={bundle.persona}
						initialTurns={bundle.turns}
						initialReport={bundle.report}
						onBundleChange={saveSessionBundle}
					/>
				</main>
			);
		}
		default: {
			const _exhaustive: never = loadState;
			return _exhaustive;
		}
	}
}
