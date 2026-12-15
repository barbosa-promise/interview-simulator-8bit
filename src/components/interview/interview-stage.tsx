"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
	useCallback,
	useEffect,
	useRef,
	useState,
	type FormEvent,
	type KeyboardEvent,
} from "react";
import { z } from "zod";
import {
	startLocalSession,
	type StoredSessionBundle,
} from "@/adapters/client-store/session-storage";
import { OfficeScene } from "@/components/pixel/office-scene";
import { RetroScorecard } from "@/components/scorecard/retro-scorecard";
import {
	ArrowLeftIcon,
	CloseIcon,
	MicIcon,
	ReplayIcon,
} from "@/components/ui/icons";
import {
	EvaluationReportSchema,
	type EvaluationReport,
} from "@/domain/evaluation";
import { parseTurnId, type TurnId } from "@/domain/ids";
import type { JobPosting, JobRequirement } from "@/domain/job";
import {
	InterviewerExpressionSchema,
	type InterviewerExpression,
	type InterviewerPersona,
	type PersonaRigor,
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
import { getPhaseLabel, PhaseHud } from "./phase-hud";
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

const EXPRESSION_BADGE_MAP: Record<
	InterviewerExpression,
	{ readonly label: string; readonly className: string }
> = {
	neutral: {
		label: "NEUTRO",
		className:
			"text-[var(--text-secondary)] bg-[var(--bg-surface-alt)] border-[var(--border-pixel)]",
	},
	enthusiastic: {
		label: "ENTUSIASMADO",
		className:
			"text-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] border-[var(--accent-emerald)]",
	},
	awkward_smile: {
		label: "SORRISO SECO",
		className:
			"text-[var(--accent-amber)] bg-[var(--accent-amber-soft)] border-[var(--accent-amber)]",
	},
	skeptical: {
		label: "CÉTICO",
		className:
			"text-[var(--accent-amber)] bg-[var(--accent-amber-soft)] border-[var(--accent-amber)]",
	},
	impressed: {
		label: "IMPRESSIONADO",
		className:
			"text-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] border-[var(--accent-emerald)]",
	},
	thinking: {
		label: "ANALISANDO",
		className:
			"text-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] border-[var(--accent-cyan)]",
	},
};

const RIGOR_LABELS: Record<PersonaRigor, string> = {
	supportive: "Acolhedor",
	standard: "Padrão",
	challenging: "Desafiador",
};

const STATIC_WAVE_BAR_HEIGHTS = [
	"h-[6px]",
	"h-[10px]",
	"h-[8px]",
	"h-[5px]",
] as const;

type RadarItemStatus = "explored" | "focus" | "pending";

interface RadarItem {
	readonly requirement: JobRequirement;
	readonly status: RadarItemStatus;
}

const RADAR_STATUS_META: Record<
	RadarItemStatus,
	{
		readonly label: string;
		readonly containerClass: string;
		readonly titleClass: string;
		readonly tagClass: string;
	}
> = {
	explored: {
		label: "EXPLORADO",
		containerClass: "bg-[var(--bg-input)] border-[var(--border-subtle)]",
		titleClass: "text-[var(--text-primary)]",
		tagClass: "text-[var(--accent-emerald)]",
	},
	focus: {
		label: "EM FOCO",
		containerClass:
			"bg-[var(--bg-surface-alt)] border-[var(--accent-amber)] font-semibold",
		titleClass: "text-[var(--text-primary)]",
		tagClass: "text-[var(--accent-amber)]",
	},
	pending: {
		label: "PENDENTE",
		containerClass: "bg-[var(--bg-input)] border-[var(--border-subtle)]",
		titleClass: "text-[var(--text-secondary)]",
		tagClass: "text-[var(--text-dim)]",
	},
};

type FeedMessage =
	| {
			readonly kind: "interviewer";
			readonly key: string;
			readonly phase: InterviewPhase;
			readonly content: string;
			readonly turnLabel: string;
	  }
	| {
			readonly kind: "candidate";
			readonly key: string;
			readonly phase: InterviewPhase;
			readonly content: string;
			readonly turnLabel: string;
	  };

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

function buildRadarItems(
	job: JobPosting,
	persona: InterviewerPersona,
	turnCount: number,
	maxTurns: number,
	isCompleted: boolean,
): readonly RadarItem[] {
	const focusSet = new Set(persona.focusCriteria);
	const prioritized = [
		...job.requirements.filter((req) => focusSet.has(req.id)),
		...job.requirements.filter((req) => !focusSet.has(req.id)),
	];

	const total = prioritized.length;
	const progressRatio = Math.max(0, Math.min(1, turnCount / Math.max(1, maxTurns)));
	const activeIndex = isCompleted
		? total
		: Math.min(total - 1, Math.floor(progressRatio * total));

	return prioritized.map((requirement, idx) => {
		let status: RadarItemStatus = "pending";
		if (isCompleted || idx < activeIndex) {
			status = "explored";
		} else if (idx === activeIndex) {
			status = "focus";
		}
		return { requirement, status };
	});
}

function buildFeedMessages(
	turns: readonly InterviewTurn[],
	openingQuestion: string,
): readonly FeedMessage[] {
	const items: FeedMessage[] = [];
	const needsOpening =
		turns.length === 0 || turns[0]?.speaker !== "interviewer";

	if (needsOpening) {
		items.push({
			kind: "interviewer",
			key: "opening-question",
			phase: "intro",
			content: openingQuestion,
			turnLabel: "ABERTURA",
		});
	}

	turns.forEach((turn, idx) => {
		const turnNumber = String(idx + 1).padStart(2, "0");
		switch (turn.speaker) {
			case "interviewer":
				items.push({
					kind: "interviewer",
					key: `${turn.id}-${idx}`,
					phase: turn.phase,
					content: turn.content,
					turnLabel: `TURNO #${turnNumber}`,
				});
				break;
			case "candidate":
				items.push({
					kind: "candidate",
					key: `${turn.id}-${idx}`,
					phase: turn.phase,
					content: turn.content,
					turnLabel: `TURNO #${turnNumber}`,
				});
				break;
			default: {
				const _exhaustive: never = turn;
				return _exhaustive;
			}
		}
	});

	return items;
}

function renderFeedMessage(
	msg: FeedMessage,
	interviewerName: string,
	isLatestInterviewer: boolean,
) {
	switch (msg.kind) {
		case "candidate":
			return (
				<div className="ml-6 lg:ml-16 bg-[var(--accent-cyan-soft)] border border-[var(--accent-cyan)] border-r-[3px] rounded-[8px] px-3.5 py-3 space-y-1">
					<div className="font-pixel-hud text-[9px] font-bold uppercase text-[var(--accent-cyan)]">
						Você · {msg.turnLabel}
					</div>
					<p className="text-sm leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap">
						{msg.content}
					</p>
				</div>
			);
		case "interviewer":
			return (
				<div
					className={`rounded-[8px] px-3.5 py-3 space-y-1 ${
						isLatestInterviewer
							? "bg-[var(--bg-surface-alt)] border border-[var(--accent-amber)] border-l-4 text-[15px] font-medium"
							: "bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm"
					}`}
				>
					<div className="font-pixel-hud text-[9px] font-bold uppercase text-[var(--accent-amber)] flex items-center justify-between gap-2">
						<span>
							{interviewerName} · {isLatestInterviewer ? "AGORA" : msg.turnLabel}
						</span>
					</div>
					<p className="leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap">
						{msg.content}
					</p>
				</div>
			);
		default: {
			const _exhaustive: never = msg;
			return _exhaustive;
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

	const [isStartingDrill, setIsStartingDrill] = useState(false);
	const [drillError, setDrillError] = useState<string | null>(null);
	const [loadingSuggestionTurnId, setLoadingSuggestionTurnId] =
		useState<TurnId | null>(null);
	const [suggestionErrors, setSuggestionErrors] = useState<
		Readonly<Record<string, string>>
	>({});

	const feedRef = useRef<HTMLDivElement | null>(null);
	const textareaRef = useRef<HTMLTextAreaElement | null>(null);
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

	useEffect(() => {
		const container = feedRef.current;
		if (!container) {
			return;
		}
		container.scrollTo({
			top: container.scrollHeight,
			behavior: "smooth",
		});
	}, [turns.length, streamingMessage]);

	useEffect(() => {
		const textarea = textareaRef.current;
		if (!textarea) {
			return;
		}
		textarea.style.height = "auto";
		textarea.style.height = `${Math.min(textarea.scrollHeight, 112)}px`;
	}, [candidateInput]);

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

	if (report !== null) {
		return (
			<RetroScorecard
				report={report}
				job={job}
				interviewerName={persona.displayName}
				turns={turns}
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

	const expressionMeta = EXPRESSION_BADGE_MAP[expression];
	const formattedTurnCount = `${String(hudState.turnCount).padStart(2, "0")}/${String(hudState.maxTurns).padStart(2, "0")}`;
	const radarItems = buildRadarItems(
		job,
		persona,
		hudState.turnCount,
		hudState.maxTurns,
		hudState.isCompleted,
	);
	const exploredCount = radarItems.filter(
		(item) => item.status === "explored",
	).length;
	const activeRadarItem = radarItems.find((item) => item.status === "focus");
	const activeFocusLabel = activeRadarItem
		? `Foco: ${activeRadarItem.requirement.label}`
		: undefined;

	const feedMessages = buildFeedMessages(turns, persona.openingQuestion);
	let lastInterviewerIdx = -1;
	for (let i = feedMessages.length - 1; i >= 0; i -= 1) {
		if (feedMessages[i]?.kind === "interviewer") {
			lastInterviewerIdx = i;
			break;
		}
	}

	async function submitCurrentAnswer() {
		const mergedInput = appendTranscript(
			candidateInput,
			voice.interimTranscript,
		);
		const trimmed = mergedInput.trim();
		if (!trimmed || isStreaming || isEvaluating || hudState.isCompleted) {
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
				setCandidateInput((prev) => (prev.trim().length === 0 ? trimmed : prev));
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

	function handleSubmitTurn(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		void submitCurrentAnswer();
	}

	function handleTextareaKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
		if (
			event.key === "Enter" &&
			!event.shiftKey &&
			!event.nativeEvent.isComposing
		) {
			event.preventDefault();
			void submitCurrentAnswer();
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
		<div className="flex-1 flex flex-col min-h-0 overflow-hidden">
			<header className="shrink-0 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] px-3.5 lg:px-6 py-2.5 flex items-center justify-between gap-2.5">
				<div className="flex items-center gap-2 min-w-0">
					<Link
						href="/"
						aria-label="Voltar para o início"
						title="Voltar"
						className="w-[30px] h-[30px] rounded-[3px] bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] hover:border-[var(--accent-amber)] text-[var(--text-primary)] grid place-items-center shrink-0 transition-colors"
					>
						<ArrowLeftIcon size={15} />
					</Link>
					<h1 className="font-bold text-sm truncate">{job.title}</h1>
					<span
						className={`font-pixel-hud text-[10px] font-bold px-2 py-1 rounded-[3px] border whitespace-nowrap shrink-0 ${
							hudState.isCompleted
								? "text-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] border-[var(--accent-emerald)]"
								: "text-[var(--accent-amber)] bg-[var(--bg-input)] border-[var(--border-subtle)]"
						}`}
					>
						{hudState.isCompleted ? "FINALIZADA" : formattedTurnCount}
					</span>
				</div>

				<div className="hidden lg:flex items-center">
					<PhaseHud
						variant="desktop"
						currentPhase={phase}
						isCompleted={hudState.isCompleted}
					/>
				</div>

				<button
					type="button"
					onClick={handleEvaluate}
					disabled={isStreaming || isEvaluating}
					className="font-pixel-hud text-[10px] font-bold text-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] border border-[var(--accent-emerald)] rounded-[3px] px-2.5 py-1.5 whitespace-nowrap shrink-0 cursor-pointer hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed transition"
				>
					{isEvaluating ? (
						"Avaliando..."
					) : (
						<>
							<span className="sm:hidden">Avaliar</span>
							<span className="hidden sm:inline">Encerrar e Avaliar</span>
						</>
					)}
				</button>
			</header>

			<div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden lg:px-6 lg:py-[18px] lg:gap-5">
				<aside className="lg:w-[410px] shrink-0 bg-[var(--bg-surface)] border-b lg:border border-[var(--border-subtle)] lg:rounded-[8px] px-3.5 py-2.5 lg:p-4 flex flex-col gap-2.5 lg:gap-3.5 lg:min-h-0">
					<div className="flex flex-row lg:flex-col items-center lg:items-stretch gap-3 shrink-0">
						<div className="w-[124px] lg:w-full shrink-0">
							<OfficeScene
								appearance={persona.appearance}
								expression={expression}
								isSpeaking={isStreaming || voice.isSpeaking}
							/>
						</div>

						<div className="flex-1 min-w-0 flex flex-col gap-1.5">
							<div>
								<div className="text-[15px] font-bold text-[var(--text-primary)] truncate">
									{persona.displayName}
								</div>
								<div className="hidden lg:block text-xs text-[var(--text-secondary)] truncate">
									{persona.roleTitle} · Rigor {RIGOR_LABELS[persona.traits.rigor]}
								</div>
							</div>

							<div className="flex items-center flex-wrap gap-1.5">
								<span
									className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-[3px] border font-pixel-hud text-[10px] font-bold tracking-wide whitespace-nowrap ${expressionMeta.className}`}
								>
									<span className="w-1.5 h-1.5 bg-current inline-block" />
									{expressionMeta.label}
								</span>

								{voice.ttsSupported ? (
									<>
										<button
											type="button"
											onClick={voice.toggleAutoSpeak}
											aria-pressed={voice.autoSpeak}
											title="Alternar voz automática"
											className={`inline-flex items-center gap-1 px-2 py-1 rounded-[3px] border font-pixel-hud text-[9px] font-bold cursor-pointer transition-colors ${
												voice.autoSpeak
													? "bg-[var(--accent-cyan-soft)] border-[var(--accent-cyan)] text-[var(--accent-cyan)]"
													: "bg-[var(--bg-input)] border-[var(--border-subtle)] text-[var(--text-secondary)]"
											}`}
										>
											<span className="inline-flex items-end gap-[2px] h-3 mr-0.5">
												{STATIC_WAVE_BAR_HEIGHTS.map((heightClass, barIdx) => (
													<span
														key={barIdx}
														className={
															voice.isSpeaking
																? "wave-bar"
																: voice.autoSpeak
																	? `w-[2.5px] ${heightClass} bg-current opacity-85`
																	: "w-[2.5px] h-[3px] bg-current opacity-40"
														}
													/>
												))}
											</span>
											<span>{voice.autoSpeak ? "VOZ ON" : "MUDO"}</span>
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
											aria-label={
												voice.isSpeaking
													? "Parar áudio do entrevistador"
													: "Ouvir última pergunta novamente"
											}
											title={voice.isSpeaking ? "Parar áudio" : "Ouvir pergunta"}
											className={`w-[26px] h-[26px] rounded-[3px] border grid place-items-center cursor-pointer disabled:opacity-50 transition-colors ${
												voice.isSpeaking
													? "bg-[var(--accent-amber-soft)] border-[var(--accent-amber)] text-[var(--accent-amber)]"
													: "bg-[var(--bg-surface-alt)] border-[var(--border-subtle)] hover:border-[var(--accent-cyan)] text-[var(--text-secondary)] hover:text-[var(--accent-cyan)]"
											}`}
										>
											{voice.isSpeaking ? (
												<CloseIcon size={12} />
											) : (
												<ReplayIcon size={13} />
											)}
										</button>
									</>
								) : null}
							</div>
						</div>
					</div>

					<div className="lg:hidden">
						<PhaseHud
							variant="mobile"
							currentPhase={phase}
							isCompleted={hudState.isCompleted}
							focusLabel={activeFocusLabel}
						/>
					</div>

					<div className="hidden lg:flex lg:flex-col gap-2 mt-1 min-h-0 overflow-y-auto pr-0.5">
						<div className="flex items-center justify-between gap-2 shrink-0">
							<span className="font-pixel-hud text-[10px] uppercase text-[var(--text-secondary)]">
								Radar da Vaga
							</span>
							<span className="font-tech-mono text-[10px] text-[var(--accent-emerald)]">
								{exploredCount} DE {radarItems.length} EXPLORADOS
							</span>
						</div>

						{radarItems.map((item) => {
							const meta = RADAR_STATUS_META[item.status];
							return (
								<div
									key={item.requirement.id}
									className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-[3px] border text-xs ${meta.containerClass}`}
								>
									<span className={`truncate ${meta.titleClass}`}>
										{item.requirement.label}
									</span>
									<span
										className={`font-pixel-hud text-[9px] whitespace-nowrap shrink-0 ${meta.tagClass}`}
									>
										{meta.label}
									</span>
								</div>
							);
						})}
					</div>
				</aside>

				<section className="flex-1 flex flex-col min-h-0 overflow-hidden lg:bg-[var(--bg-surface)] lg:border lg:border-[var(--border-subtle)] lg:rounded-[8px]">
					<div
						ref={feedRef}
						className="flex-1 overflow-y-auto px-3.5 py-3.5 lg:px-6 lg:py-5 space-y-3 lg:space-y-4 bg-[var(--bg-canvas)]"
						aria-live="polite"
					>
						{feedMessages.map((msg, idx) => {
							const prevMsg = idx > 0 ? feedMessages[idx - 1] : undefined;
							const showPhaseDivider =
								prevMsg !== undefined && msg.phase !== prevMsg.phase;
							const isLatestInterviewer =
								msg.kind === "interviewer" &&
								streamingMessage === null &&
								idx === lastInterviewerIdx;

							return (
								<div key={msg.key} className="space-y-3 lg:space-y-4">
									{showPhaseDivider ? (
										<div className="flex items-center gap-2 font-pixel-hud text-[9px] uppercase text-[var(--accent-amber)]">
											<span className="flex-1 h-px bg-[var(--border-subtle)]" />
											<span>&gt; FASE: {getPhaseLabel(msg.phase)}</span>
											<span className="flex-1 h-px bg-[var(--border-subtle)]" />
										</div>
									) : null}

									{renderFeedMessage(
										msg,
										persona.displayName,
										isLatestInterviewer,
									)}

									{isLatestInterviewer &&
									!isStreaming &&
									!hudState.isCompleted &&
									activeInterviewerTurn !== null ? (
										<SuggestedAnswerCard
											questionTurnId={activeInterviewerTurn.id}
											suggestedAnswer={activeInterviewerTurn.suggestedAnswer}
											isLoading={
												loadingSuggestionTurnId === activeInterviewerTurn.id
											}
											error={
												suggestionErrors[activeInterviewerTurn.id] ?? null
											}
											disabled={isEvaluating}
											onRequestSuggestion={() => {
												void handleRequestSuggestedAnswer(
													activeInterviewerTurn.id,
												);
											}}
										/>
									) : null}
								</div>
							);
						})}

						{streamingMessage !== null ? (
							<div className="rounded-[8px] px-3.5 py-3 space-y-1 bg-[var(--bg-surface-alt)] border border-[var(--accent-amber)] border-l-4 text-[15px] font-medium">
								<div className="font-pixel-hud text-[9px] font-bold uppercase text-[var(--accent-amber)] flex items-center justify-between gap-2">
									<span>{persona.displayName} · RESPONDENDO</span>
								</div>
								<p className="leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap">
									{streamingMessage}
									<span
										aria-hidden="true"
										className="inline-block ml-0.5 text-[var(--accent-amber)] animate-pulse"
									>
										▌
									</span>
								</p>
							</div>
						) : null}
					</div>

					<div className="shrink-0 bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] px-3 py-2.5 lg:px-[18px] lg:py-3.5 space-y-2 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
						{errorMessage ? (
							<div
								role="alert"
								className="bg-[var(--accent-rose-soft)] border border-[var(--accent-rose)] rounded-[3px] px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs text-[var(--text-primary)]"
							>
								<span className="min-w-0">{errorMessage}</span>
								<button
									type="button"
									onClick={() => setErrorMessage(null)}
									aria-label="Fechar erro"
									className="shrink-0 text-[var(--accent-rose)] hover:text-[var(--text-primary)] cursor-pointer p-0.5"
								>
									<CloseIcon size={13} />
								</button>
							</div>
						) : null}

						{voice.voiceError ? (
							<div
								role="status"
								className="bg-[var(--accent-amber-soft)] border border-[var(--accent-amber)] rounded-[3px] px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs text-[var(--text-primary)]"
							>
								<span className="min-w-0">{voice.voiceError}</span>
								<button
									type="button"
									onClick={voice.clearVoiceError}
									aria-label="Fechar aviso de voz"
									className="shrink-0 font-pixel-hud text-[9px] uppercase text-[var(--accent-amber)] border border-[var(--accent-amber)] rounded-[3px] px-1.5 py-0.5 cursor-pointer"
								>
									OK
								</button>
							</div>
						) : null}

						{voice.isListening ? (
							<div
								aria-live="polite"
								className="bg-[var(--accent-rose-soft)] border border-[var(--accent-rose)] rounded-[3px] px-2.5 py-1.5 flex items-center gap-2 text-xs text-[var(--text-primary)]"
							>
								<span className="rec-dot" />
								<span className="truncate">
									{voice.interimTranscript
										? `“${voice.interimTranscript}”`
										: "Ouvindo sua voz... fale naturalmente."}
								</span>
							</div>
						) : null}

						{hudState.isCompleted ? (
							<button
								type="button"
								onClick={handleEvaluate}
								disabled={isEvaluating}
								className="neo-btn-primary neo-btn-emerald w-full min-h-[44px] px-4 py-2.5 text-sm"
							>
								{isEvaluating
									? "Gerando Scorecard..."
									: "Entrevista concluída · Gerar Scorecard →"}
							</button>
						) : (
							<form
								onSubmit={handleSubmitTurn}
								className="flex items-end gap-2"
							>
								{voice.sttSupported ? (
									<button
										type="button"
										disabled={isStreaming || isEvaluating}
										onClick={voice.toggleListening}
										aria-pressed={voice.isListening}
										aria-label={
											voice.isListening
												? "Parar gravação de voz"
												: "Responder por voz"
										}
										className={`h-11 px-3 rounded-[3px] border-[1.5px] font-pixel-hud text-[10px] font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors ${
											voice.isListening
												? "bg-[var(--accent-rose)] border-[var(--accent-rose)] text-[#0b0e17]"
												: "bg-[var(--accent-cyan-soft)] border-[var(--accent-cyan)] text-[var(--accent-cyan)]"
										}`}
									>
										<MicIcon size={14} />
										<span>{voice.isListening ? "PARAR" : "VOZ"}</span>
									</button>
								) : null}

								<textarea
									ref={textareaRef}
									id="candidate-response"
									rows={1}
									value={candidateInput}
									onChange={(e) => setCandidateInput(e.target.value)}
									onKeyDown={handleTextareaKeyDown}
									disabled={isStreaming || isEvaluating}
									autoComplete="off"
									aria-label={`Sua resposta (${persona.traits.language})`}
									placeholder={
										voice.isListening
											? "Ouvindo sua voz..."
											: "Ou digite aqui..."
									}
									className="neo-input flex-1 min-h-[44px] max-h-28 py-2.5 px-3 text-base sm:text-sm leading-snug resize-none overflow-y-auto min-w-0 disabled:opacity-50"
								/>

								<button
									type="submit"
									disabled={!canSubmit}
									className="neo-btn-primary h-11 px-3.5 text-sm shrink-0 whitespace-nowrap"
								>
									{isStreaming ? "Aguardando..." : "Enviar →"}
								</button>
							</form>
						)}
					</div>
				</section>
			</div>
		</div>
	);
}
