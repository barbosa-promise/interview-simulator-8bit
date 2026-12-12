"use client";

import { useRouter } from "next/navigation";
import {
	useCallback,
	useEffect,
	useRef,
	useState,
	type FormEvent,
} from "react";
import { z } from "zod";
import {
	startLocalSession,
	type StoredSessionBundle,
} from "@/adapters/client-store/session-storage";
import { OfficeScene } from "@/components/pixel/office-scene";
import { RetroDialogBox } from "@/components/pixel/retro-dialog-box";
import { RetroScorecard } from "@/components/scorecard/retro-scorecard";
import {
	EvaluationReportSchema,
	type EvaluationReport,
} from "@/domain/evaluation";
import { parseTurnId, type TurnId } from "@/domain/ids";
import type { JobPosting } from "@/domain/job";
import {
	InterviewerExpressionSchema,
	type InterviewerExpression,
	type InterviewerPersona,
} from "@/domain/persona";
import {
	InterviewPhaseSchema,
	InterviewSessionSchema,
	InterviewTurnSchema,
	SuggestedAnswerSchema,
	reduceSession,
	type InterviewPhase,
	type InterviewSession,
	type InterviewTurn,
} from "@/domain/session";
import { buildWeakPointsDrillConfig } from "@/engine/session/weak-points-drill";
import { appendTranscript } from "@/lib/voice/speech-utils";
import { PhaseHud } from "./phase-hud";
import { SuggestedAnswerCard } from "./suggested-answer-card";
import { useVoiceInterview } from "./use-voice-interview";

export interface InterviewStageProps {
	initialSession: InterviewSession;
	job: JobPosting;
	persona: InterviewerPersona;
	initialTurns: readonly InterviewTurn[];
	initialReport: EvaluationReport | null;
	onBundleChange?: (bundle: StoredSessionBundle) => void;
}

const SseEventSchema = z.discriminatedUnion("type", [
	z.object({
		type: z.literal("token"),
		data: z.object({ token: z.string() }),
	}),
	z.object({
		type: z.literal("expression"),
		data: z.object({ expression: InterviewerExpressionSchema }),
	}),
	z.object({
		type: z.literal("phase"),
		data: z.object({ phase: InterviewPhaseSchema }),
	}),
	z.object({
		type: z.literal("done"),
		data: z.object({
			session: InterviewSessionSchema,
			candidateTurn: InterviewTurnSchema,
			interviewerTurn: InterviewTurnSchema,
			idempotent: z.boolean(),
		}),
	}),
	z.object({
		type: z.literal("error"),
		data: z.object({
			code: z.string(),
			message: z.string(),
		}),
	}),
]);

type ParsedSseEvent = z.infer<typeof SseEventSchema>;

function parseSseChunk(rawEvent: string): ParsedSseEvent | null {
	const lines = rawEvent.split(/\r?\n/);
	let eventName = "";
	const dataLines: string[] = [];

	for (const line of lines) {
		if (line.startsWith("event:")) {
			eventName = line.slice("event:".length).trim();
		} else if (line.startsWith("data:")) {
			dataLines.push(line.slice("data:".length).trim());
		}
	}

	if (!eventName || dataLines.length === 0) {
		return null;
	}

	let parsedJson: unknown;
	try {
		parsedJson = JSON.parse(dataLines.join("\n"));
	} catch {
		return null;
	}

	const result = SseEventSchema.safeParse({
		type: eventName,
		data: parsedJson,
	});
	return result.success ? result.data : null;
}

type InterviewerTurn = Extract<
	InterviewTurn,
	{ readonly speaker: "interviewer" }
>;

function getLatestInterviewerTurn(
	turns: readonly InterviewTurn[],
): InterviewerTurn | null {
	for (let i = turns.length - 1; i >= 0; i -= 1) {
		const turn = turns[i];
		if (turn && turn.speaker === "interviewer") {
			return turn;
		}
	}
	return null;
}

function getLatestInterviewerMessage(
	turns: readonly InterviewTurn[],
	fallbackOpening: string,
): string {
	return getLatestInterviewerTurn(turns)?.content ?? fallbackOpening;
}

function getSessionHudState(session: InterviewSession): {
	phase: InterviewPhase;
	turnCount: number;
	maxTurns: number;
	expression: InterviewerExpression;
	isCompleted: boolean;
} {
	switch (session.kind) {
		case "in_progress":
			return {
				phase: session.phase,
				turnCount: session.turnCount,
				maxTurns: session.maxTurns,
				expression: session.currentExpression,
				isCompleted: false,
			};
		case "completed":
			return {
				phase: "closing",
				turnCount: 0,
				maxTurns: 1,
				expression: "neutral",
				isCompleted: true,
			};
		default: {
			const _exhaustive: never = session;
			return _exhaustive;
		}
	}
}

function completeSessionWithReport(
	session: InterviewSession,
	report: EvaluationReport,
): InterviewSession {
	let completedSession: InterviewSession;
	switch (session.kind) {
		case "completed":
			completedSession = session;
			break;
		case "in_progress": {
			const completeResult = reduceSession(session, {
				kind: "complete",
				completedAtIso: report.createdAtIso,
			});
			switch (completeResult.kind) {
				case "ok":
					completedSession = completeResult.session;
					break;
				case "err":
					return session;
				default: {
					const _exhaustiveComplete: never = completeResult;
					return _exhaustiveComplete;
				}
			}
			break;
		}
		default: {
			const _exhaustiveSession: never = session;
			return _exhaustiveSession;
		}
	}

	const attachResult = reduceSession(completedSession, {
		kind: "attach_report",
		reportId: report.id,
	});
	switch (attachResult.kind) {
		case "ok":
			return attachResult.session;
		case "err":
			return completedSession;
		default: {
			const _exhaustiveAttach: never = attachResult;
			return _exhaustiveAttach;
		}
	}
}

export function InterviewStage({
	initialSession,
	job,
	persona,
	initialTurns,
	initialReport,
	onBundleChange,
}: InterviewStageProps) {
	const router = useRouter();
	const [session, setSession] = useState<InterviewSession>(initialSession);
	const [turns, setTurns] = useState<readonly InterviewTurn[]>(initialTurns);
	const [report, setReport] = useState<EvaluationReport | null>(initialReport);

	const initialHud = getSessionHudState(initialSession);
	const [expression, setExpression] = useState<InterviewerExpression>(
		initialHud.expression,
	);
	const [phase, setPhase] = useState<InterviewPhase>(initialHud.phase);

	const [candidateInput, setCandidateInput] = useState("");
	const [streamingMessage, setStreamingMessage] = useState<string | null>(null);
	const [isStreaming, setIsStreaming] = useState(false);
	const [isEvaluating, setIsEvaluating] = useState(false);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [historyOpen, setHistoryOpen] = useState(false);

	const [isStartingDrill, setIsStartingDrill] = useState(false);
	const [drillError, setDrillError] = useState<string | null>(null);
	const [loadingSuggestionTurnId, setLoadingSuggestionTurnId] =
		useState<TurnId | null>(null);
	const [suggestionErrors, setSuggestionErrors] = useState<
		Readonly<Record<string, string>>
	>({});

	const sessionRef = useRef<InterviewSession>(session);
	const turnsRef = useRef<readonly InterviewTurn[]>(turns);
	const reportRef = useRef<EvaluationReport | null>(report);
	const inFlightSuggestionsRef = useRef<Set<TurnId>>(new Set());
	const optimisticTurnIdRef = useRef<TurnId | null>(null);
	const isMountedRef = useRef(true);

	sessionRef.current = session;
	turnsRef.current = turns;
	reportRef.current = report;

	useEffect(() => {
		isMountedRef.current = true;
		return () => {
			isMountedRef.current = false;
		};
	}, []);

	const handleFinalTranscript = useCallback((spoken: string) => {
		setCandidateInput((prev) => appendTranscript(prev, spoken));
	}, []);

	const voice = useVoiceInterview({
		language: persona.traits.language,
		onFinalTranscript: handleFinalTranscript,
	});

	function handleStartWeakPointsDrill() {
		if (!report || isStartingDrill) {
			return;
		}
		setDrillError(null);
		setIsStartingDrill(true);

		try {
			const plan = buildWeakPointsDrillConfig({ job, persona, report });
			switch (plan.kind) {
				case "no_weak_points":
					setDrillError(
						"Nenhum ponto fraco (nota <= 3) encontrado nesta avaliação.",
					);
					setIsStartingDrill(false);
					return;
				case "ready": {
					const bundle = startLocalSession({
						job: plan.job,
						persona: plan.persona,
						maxTurns: plan.maxTurns,
					});
					router.push(`/sessions/${bundle.session.id}`);
					return;
				}
				default: {
					const _exhaustive: never = plan;
					return _exhaustive;
				}
			}
		} catch (error) {
			setDrillError(
				error instanceof Error
					? error.message
					: "Não foi possível iniciar o treino de pontos fracos.",
			);
			setIsStartingDrill(false);
		}
	}

	if (report) {
		return (
			<RetroScorecard
				report={report}
				job={job}
				interviewerName={persona.displayName}
				onStartWeakPointsDrill={handleStartWeakPointsDrill}
				isStartingDrill={isStartingDrill}
				drillError={drillError}
			/>
		);
	}

	const hudState = getSessionHudState(session);
	const activeInterviewerTurn = getLatestInterviewerTurn(turns);
	const latestInterviewerMessage =
		streamingMessage !== null
			? streamingMessage
			: getLatestInterviewerMessage(turns, persona.openingQuestion);

	async function handleRequestSuggestedAnswer(questionTurnId: TurnId) {
		if (inFlightSuggestionsRef.current.has(questionTurnId)) {
			return;
		}
		const targetTurn = turnsRef.current.find(
			(turn) => turn.id === questionTurnId,
		);
		if (
			!targetTurn ||
			targetTurn.speaker !== "interviewer" ||
			targetTurn.suggestedAnswer !== undefined
		) {
			return;
		}

		inFlightSuggestionsRef.current.add(questionTurnId);
		setLoadingSuggestionTurnId(questionTurnId);
		setSuggestionErrors((prev) => {
			if (!(questionTurnId in prev)) {
				return prev;
			}
			const next = { ...prev };
			delete next[questionTurnId];
			return next;
		});

		const requestSession = sessionRef.current;
		const requestTurns = turnsRef.current;

		try {
			const response = await fetch(
				`/api/sessions/${requestSession.id}/suggested-answer`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						job,
						persona,
						session: requestSession,
						turns: requestTurns,
						questionTurnId,
					}),
				},
			);
			const payload: unknown = await response.json().catch(() => null);
			if (!response.ok) {
				const msg =
					payload &&
					typeof payload === "object" &&
					"error" in payload &&
					typeof payload.error === "string"
						? payload.error
						: `Falha ao gerar resposta sugerida (${response.status}).`;
				throw new Error(msg);
			}

			const parsed = SuggestedAnswerSchema.safeParse(payload);
			if (!parsed.success) {
				throw new Error(
					"Formato de resposta sugerida inválido retornado pela API.",
				);
			}

			if (!isMountedRef.current) {
				return;
			}

			let didUpdate = false;
			const nextTurns = turnsRef.current.map((turn) => {
				if (turn.speaker === "interviewer" && turn.id === questionTurnId) {
					didUpdate = true;
					return {
						...turn,
						suggestedAnswer: parsed.data,
					};
				}
				return turn;
			});

			if (didUpdate) {
				turnsRef.current = nextTurns;
				setTurns(nextTurns);
				const pendingOptimisticId = optimisticTurnIdRef.current;
				const persistableTurns =
					pendingOptimisticId === null
						? nextTurns
						: nextTurns.filter((turn) => turn.id !== pendingOptimisticId);
				onBundleChange?.({
					job,
					persona,
					session: sessionRef.current,
					turns: persistableTurns,
					report: reportRef.current,
				});
			}
		} catch (error) {
			if (isMountedRef.current) {
				const message =
					error instanceof Error
						? error.message
						: "Erro inesperado ao gerar resposta sugerida.";
				setSuggestionErrors((prev) => ({
					...prev,
					[questionTurnId]: message,
				}));
			}
		} finally {
			inFlightSuggestionsRef.current.delete(questionTurnId);
			if (isMountedRef.current) {
				setLoadingSuggestionTurnId((current) =>
					current === questionTurnId ? null : current,
				);
			}
		}
	}

	async function handleSubmitTurn(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const mergedInput = appendTranscript(
			candidateInput,
			voice.interimTranscript,
		);
		const trimmed = mergedInput.trim();
		if (!trimmed || isStreaming || isEvaluating) {
			return;
		}

		voice.cancelListening();
		voice.stopSpeaking();
		voice.clearVoiceError();
		setErrorMessage(null);
		setIsStreaming(true);
		setStreamingMessage("");

		const currentSession = session;
		const currentTurns = turns;
		const clientTurnId = crypto.randomUUID();
		const optimisticCandidateTurn: InterviewTurn = {
			speaker: "candidate",
			id: parseTurnId(`turn_${clientTurnId}`),
			sessionId: currentSession.id,
			turnIndex: currentTurns.length,
			phase,
			content: trimmed,
			createdAtIso: new Date().toISOString(),
		};

		optimisticTurnIdRef.current = optimisticCandidateTurn.id;
		setTurns([...currentTurns, optimisticCandidateTurn]);
		setCandidateInput("");

		let didCommit = false;
		try {
			const response = await fetch(
				`/api/sessions/${currentSession.id}/turns`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						job,
						persona,
						session: currentSession,
						turns: currentTurns,
						clientTurnId,
						candidateMessage: trimmed,
					}),
				},
			);

			if (!response.ok || !response.body) {
				const errBody = await response.json().catch(() => null);
				const msg =
					errBody && typeof errBody.error === "string"
						? errBody.error
						: `Erro ao enviar resposta (${response.status}).`;
				throw new Error(msg);
			}

			const reader = response.body.getReader();
			const decoder = new TextDecoder();
			let buffer = "";
			let accumulated = "";

			while (true) {
				const { done, value } = await reader.read();
				if (done) {
					break;
				}
				buffer += decoder.decode(value, { stream: true });
				const parts = buffer.split(/\r?\n\r?\n/);
				buffer = parts.pop() ?? "";

				for (const part of parts) {
					const parsed = parseSseChunk(part);
					if (!parsed) {
						continue;
					}

					switch (parsed.type) {
						case "token":
							accumulated += parsed.data.token;
							setStreamingMessage(accumulated);
							break;
						case "expression":
							setExpression(parsed.data.expression);
							break;
						case "phase":
							setPhase(parsed.data.phase);
							break;
						case "done": {
							const nextSession = parsed.data.session;
							const latestById = new Map(
								turnsRef.current.map((turn) => [turn.id, turn]),
							);
							const preservedTurns = currentTurns.map(
								(turn) => latestById.get(turn.id) ?? turn,
							);
							const nextTurns = [
								...preservedTurns,
								parsed.data.candidateTurn,
								parsed.data.interviewerTurn,
							];
							didCommit = true;
							optimisticTurnIdRef.current = null;
							sessionRef.current = nextSession;
							turnsRef.current = nextTurns;
							setSession(nextSession);
							const nextHud = getSessionHudState(nextSession);
							setPhase(nextHud.phase);
							setExpression(nextHud.expression);
							setTurns(nextTurns);
							setStreamingMessage(null);
							voice.speakIfAutoEnabled(parsed.data.interviewerTurn.content);
							onBundleChange?.({
								job,
								persona,
								session: nextSession,
								turns: nextTurns,
								report: reportRef.current,
							});
							break;
						}
						case "error":
							throw new Error(parsed.data.message);
						default: {
							const _exhaustive: never = parsed;
							return _exhaustive;
						}
					}
				}
			}
		} catch (error) {
			if (!didCommit) {
				const latestById = new Map(
					turnsRef.current.map((turn) => [turn.id, turn]),
				);
				const restoredTurns = currentTurns.map(
					(turn) => latestById.get(turn.id) ?? turn,
				);
				turnsRef.current = restoredTurns;
				setTurns(restoredTurns);
			}
			setErrorMessage(
				error instanceof Error
					? error.message
					: "Erro inesperado durante a entrevista.",
			);
			setStreamingMessage(null);
		} finally {
			optimisticTurnIdRef.current = null;
			setIsStreaming(false);
		}
	}

	async function handleEvaluate() {
		if (isStreaming || isEvaluating) {
			return;
		}
		voice.cancelListening();
		voice.stopSpeaking();
		setErrorMessage(null);
		setIsEvaluating(true);
		try {
			const response = await fetch(`/api/sessions/${session.id}/evaluate`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					job,
					persona,
					session,
					turns,
				}),
			});
			const payload: unknown = await response.json().catch(() => null);
			if (!response.ok) {
				const msg =
					payload &&
					typeof payload === "object" &&
					"error" in payload &&
					typeof payload.error === "string"
						? payload.error
						: `Falha ao avaliar sessão (${response.status}).`;
				throw new Error(msg);
			}

			const parsedReport = EvaluationReportSchema.safeParse(payload);
			if (!parsedReport.success) {
				throw new Error("Formato de relatório inválido retornado pela API.");
			}
			const nextSession = completeSessionWithReport(session, parsedReport.data);
			sessionRef.current = nextSession;
			reportRef.current = parsedReport.data;
			setSession(nextSession);
			setReport(parsedReport.data);
			onBundleChange?.({
				job,
				persona,
				session: nextSession,
				turns: turnsRef.current,
				report: parsedReport.data,
			});
		} catch (error) {
			setErrorMessage(
				error instanceof Error
					? error.message
					: "Erro inesperado ao gerar avaliação.",
			);
		} finally {
			setIsEvaluating(false);
		}
	}

	const canSubmit =
		!isStreaming &&
		!isEvaluating &&
		!hudState.isCompleted &&
		appendTranscript(candidateInput, voice.interimTranscript).trim().length > 0;

	return (
		<div className="space-y-4">
			<OfficeScene
				appearance={persona.appearance}
				expression={expression}
				isSpeaking={isStreaming || voice.isSpeaking}
				className="max-w-[440px] mx-auto"
			/>

			<PhaseHud
				currentPhase={phase}
				turnCount={hudState.turnCount}
				maxTurns={hudState.maxTurns}
				isCompleted={hudState.isCompleted}
			/>

			<RetroDialogBox
				speakerName={persona.displayName}
				speakerTitle={persona.roleTitle}
				headerAction={
					voice.ttsSupported ? (
						<>
							<button
								type="button"
								onClick={voice.toggleAutoSpeak}
								aria-pressed={voice.autoSpeak}
								className={`px-2 py-1 border-2 text-xs font-pixel-display uppercase cursor-pointer ${
									voice.autoSpeak
										? "border-amber-400 bg-amber-950/70 text-amber-300"
										: "border-slate-600 bg-slate-900 text-slate-400"
								}`}
							>
								{voice.autoSpeak ? "🔊 Voz ON" : "🔇 Voz OFF"}
							</button>
							<button
								type="button"
								disabled={isStreaming}
								onClick={() => {
									if (voice.isSpeaking) {
										voice.stopSpeaking();
									} else {
										voice.speak(latestInterviewerMessage);
									}
								}}
								className="px-2 py-1 border-2 border-sky-400 bg-sky-950/70 text-xs font-pixel-display uppercase text-sky-200 hover:bg-sky-900/70 disabled:opacity-50 cursor-pointer"
							>
								{voice.isSpeaking ? "■ Parar" : "▶ Ouvir"}
							</button>
						</>
					) : null
				}
			>
				<p className="whitespace-pre-wrap">
					{latestInterviewerMessage}
					{isStreaming ? (
						<span className="inline-block w-2 h-5 ml-1 bg-amber-400 animate-pulse align-middle" />
					) : null}
				</p>
			</RetroDialogBox>

			{!isStreaming && !hudState.isCompleted && activeInterviewerTurn !== null ? (
				<SuggestedAnswerCard
					questionTurnId={activeInterviewerTurn.id}
					suggestedAnswer={activeInterviewerTurn.suggestedAnswer}
					isLoading={loadingSuggestionTurnId === activeInterviewerTurn.id}
					error={suggestionErrors[activeInterviewerTurn.id] ?? null}
					disabled={isEvaluating}
					onRequestSuggestion={() => {
						void handleRequestSuggestedAnswer(activeInterviewerTurn.id);
					}}
				/>
			) : null}

			{turns.length > 0 ? (
				<div className="pixel-panel p-3">
					<button
						type="button"
						onClick={() => setHistoryOpen((prev) => !prev)}
						className="w-full flex items-center justify-between font-pixel-display text-[10px] uppercase text-slate-300 hover:text-amber-300"
					>
						<span>Histórico da Conversa ({turns.length} turnos)</span>
						<span>{historyOpen ? "▲ Ocultar" : "▼ Expandir"}</span>
					</button>

					{historyOpen ? (
						<div className="mt-3 pt-3 border-t-2 border-slate-800 space-y-2 max-h-72 overflow-y-auto pr-1">
							{turns.map((turn, idx) => {
								switch (turn.speaker) {
									case "interviewer":
										return (
											<div
												key={`${turn.id}-${idx}`}
												className="p-2 border border-slate-700 bg-slate-900/70"
											>
												<div className="font-pixel-display text-[10px] text-amber-400 uppercase">
													{persona.displayName}
												</div>
												<p className="text-lg text-slate-200 whitespace-pre-wrap mt-0.5">
													{turn.content}
												</p>
											</div>
										);
									case "candidate":
										return (
											<div
												key={`${turn.id}-${idx}`}
												className="p-2 border border-sky-800 bg-sky-950/30"
											>
												<div className="font-pixel-display text-[10px] text-sky-400 uppercase">
													Você
												</div>
												<p className="text-lg text-slate-200 whitespace-pre-wrap mt-0.5">
													{turn.content}
												</p>
											</div>
										);
									default: {
										const _exhaustive: never = turn;
										return _exhaustive;
									}
								}
							})}
						</div>
					) : null}
				</div>
			) : null}

			{errorMessage ? (
				<div
					role="alert"
					className="pixel-panel border-rose-500 bg-rose-950/60 p-3 text-rose-200 text-lg"
				>
					{errorMessage}
				</div>
			) : null}

			{voice.voiceError ? (
				<div
					role="status"
					className="pixel-panel border-amber-400 bg-amber-950/60 p-3 text-amber-200 text-base flex items-center justify-between gap-2"
				>
					<span>{voice.voiceError}</span>
					<button
						type="button"
						onClick={voice.clearVoiceError}
						className="border border-amber-400 px-2 py-0.5 text-xs font-pixel-display uppercase cursor-pointer"
					>
						OK
					</button>
				</div>
			) : null}

			<form onSubmit={handleSubmitTurn} className="pixel-panel p-4 space-y-3">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<label
						htmlFor="candidate-response"
						className="block font-pixel-display text-[10px] uppercase text-slate-300"
					>
						Sua Resposta ({persona.traits.language})
					</label>

					{voice.sttSupported ? (
						<button
							type="button"
							disabled={isStreaming || isEvaluating || hudState.isCompleted}
							onClick={voice.toggleListening}
							aria-pressed={voice.isListening}
							className={`px-3 py-1 border-2 font-pixel-display text-[10px] uppercase flex items-center gap-2 cursor-pointer disabled:opacity-50 ${
								voice.isListening
									? "border-rose-400 bg-rose-950/80 text-rose-200 animate-pulse"
									: "border-sky-400 bg-sky-950/70 text-sky-200 hover:bg-sky-900/70"
							}`}
						>
							{voice.isListening ? "● REC — Parar Microfone" : "🎤 Responder por Voz"}
						</button>
					) : (
						<span className="text-sm text-slate-500">
							Microfone indisponível neste navegador (use Chrome/Edge ou digite)
						</span>
					)}
				</div>

				<textarea
					id="candidate-response"
					rows={4}
					value={candidateInput}
					onChange={(e) => setCandidateInput(e.target.value)}
					disabled={isStreaming || isEvaluating || hudState.isCompleted}
					placeholder={
						voice.isListening
							? "Ouvindo sua voz... fale naturalmente e clique em Parar ou Enviar."
							: "Digite sua resposta ou clique em Responder por Voz..."
					}
					className="w-full bg-slate-950 border-2 border-slate-700 p-3 text-xl text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-amber-400 disabled:opacity-50"
				/>

				{voice.isListening && voice.interimTranscript ? (
					<div
						aria-live="polite"
						className="border-2 border-sky-700 bg-sky-950/40 px-3 py-2 text-lg text-sky-200"
					>
						<span className="font-pixel-display text-[9px] uppercase text-sky-400 mr-2">
							Transcrevendo:
						</span>
						{voice.interimTranscript}
					</div>
				) : null}

				<div className="flex flex-wrap items-center justify-between gap-3">
					<button
						type="button"
						onClick={handleEvaluate}
						disabled={isStreaming || isEvaluating}
						className="px-4 py-2 border-2 border-emerald-500 bg-emerald-950/70 font-pixel-display text-xs uppercase text-emerald-300 hover:bg-emerald-900/80 disabled:opacity-50"
					>
						{isEvaluating ? "Avaliando..." : "Encerrar e Avaliar"}
					</button>

					<button
						type="submit"
						disabled={!canSubmit}
						className="pixel-button bg-amber-400 text-slate-950 font-bold px-4 py-2 text-base disabled:opacity-50"
					>
						{isStreaming ? "Aguardando..." : "Enviar Resposta"}
					</button>
				</div>
			</form>
		</div>
	);
}
