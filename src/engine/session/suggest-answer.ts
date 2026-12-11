import type { LlmClient, LlmMessage } from "../../adapters/llm/client";
import type { TurnId } from "../../domain/ids";
import type { JobPosting, JobRequirement } from "../../domain/job";
import type { InterviewLanguage, InterviewerPersona } from "../../domain/persona";
import {
	SuggestedAnswerSchema,
	type InterviewTurn,
	type SuggestedAnswer,
} from "../../domain/session";

export type SuggestAnswerErrorCode =
	| "question_turn_not_found"
	| "not_interviewer_turn";

export class SuggestAnswerError extends Error {
	readonly code: SuggestAnswerErrorCode;

	constructor(code: SuggestAnswerErrorCode, message: string) {
		super(message);
		this.name = "SuggestAnswerError";
		this.code = code;
	}
}

export interface GenerateSuggestedAnswerInput {
	readonly job: JobPosting;
	readonly persona: InterviewerPersona;
	readonly turns: readonly InterviewTurn[];
	readonly questionTurnId: TurnId;
}

export interface GenerateSuggestedAnswerDeps {
	readonly llmClient: LlmClient;
}

function getLanguageInstruction(language: InterviewLanguage): string {
	switch (language) {
		case "pt-BR":
			return "Write both the suggested answer and every key point in Brazilian Portuguese (pt-BR).";
		case "en-US":
			return "Write both the suggested answer and every key point in English (en-US).";
		default: {
			const _exhaustive: never = language;
			return _exhaustive;
		}
	}
}

function resolveActiveRequirements(
	job: JobPosting,
	persona: InterviewerPersona,
): readonly JobRequirement[] {
	const byId = new Map<string, JobRequirement>(
		job.requirements.map((req) => [req.id, req]),
	);
	const matched: JobRequirement[] = [];
	const seen = new Set<string>();
	for (const id of persona.focusCriteria) {
		if (seen.has(id)) {
			continue;
		}
		const req = byId.get(id);
		if (req !== undefined) {
			matched.push(req);
			seen.add(id);
		}
	}
	return matched.length > 0 ? matched : job.requirements;
}

function formatTurnLabel(turn: InterviewTurn): string {
	switch (turn.speaker) {
		case "interviewer":
			return `Interviewer (${turn.phase}): ${turn.content}`;
		case "candidate":
			return `Candidate (${turn.phase}): ${turn.content}`;
		default: {
			const _exhaustive: never = turn;
			return _exhaustive;
		}
	}
}

export async function generateSuggestedAnswer(
	input: GenerateSuggestedAnswerInput,
	deps: GenerateSuggestedAnswerDeps,
): Promise<SuggestedAnswer> {
	const targetIndex = input.turns.findIndex(
		(turn) => turn.id === input.questionTurnId,
	);
	if (targetIndex === -1) {
		throw new SuggestAnswerError(
			"question_turn_not_found",
			`Question turn ${input.questionTurnId} not found in session turns.`,
		);
	}

	const targetTurn = input.turns[targetIndex];
	if (targetTurn === undefined || targetTurn.speaker !== "interviewer") {
		throw new SuggestAnswerError(
			"not_interviewer_turn",
			`Turn ${input.questionTurnId} is not an interviewer question.`,
		);
	}

	const contextTurns = input.turns.slice(0, targetIndex + 1);
	const activeRequirements = resolveActiveRequirements(
		input.job,
		input.persona,
	);
	const requirementsText = activeRequirements
		.map((req) => `- ${req.label} (${req.category}, ${req.priority})`)
		.join("\n");
	const transcriptText = contextTurns.map(formatTurnLabel).join("\n");

	const messages: readonly LlmMessage[] = [
		{
			role: "system",
			content: [
				"You are an expert interview coach.",
				`Write an exemplary, concrete, first-person candidate answer tailored specifically for the target interviewer question in an interview for ${input.job.title} (${input.job.seniority}) at ${input.job.company}.`,
				getLanguageInstruction(input.persona.traits.language),
				"Ground the answer in realistic decisions, trade-offs, and measurable outcomes aligned with the active job requirements.",
				"Also provide 2 to 3 concise keyPoints explaining the core elements that make this answer strong.",
			].join("\n\n"),
		},
		{
			role: "user",
			content: [
				`Role: ${input.job.title} (${input.job.seniority}) at ${input.job.company}`,
				`Interviewer: ${input.persona.displayName} (${input.persona.roleTitle})`,
				`Active requirements:\n${requirementsText}`,
				`Conversation context up to the target question:\n${transcriptText}`,
				`Target interviewer question to answer:\n${targetTurn.content}`,
			].join("\n\n"),
		},
	];

	const result = await deps.llmClient.generateStructured({
		schemaName: "SuggestedAnswerDraft",
		schema: SuggestedAnswerSchema,
		messages,
		temperature: 0.3,
	});

	return SuggestedAnswerSchema.parse(result);
}
