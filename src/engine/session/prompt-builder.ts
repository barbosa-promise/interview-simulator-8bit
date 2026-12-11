import type { LlmMessage } from "../../adapters/llm/client";
import type { JobPosting, JobRequirement } from "../../domain/job";
import type { InterviewerPersona } from "../../domain/persona";
import type {
	InProgressInterviewSession,
	InterviewPhase,
	InterviewTurn,
} from "../../domain/session";

export interface BuildTurnMessagesInput {
	readonly job: JobPosting;
	readonly persona: InterviewerPersona;
	readonly session: InProgressInterviewSession;
	readonly turns: readonly InterviewTurn[];
}

function getPhaseDirective(phase: InterviewPhase): string {
	switch (phase) {
		case "intro":
			return "Phase: intro. Warm up, set context, and explore the candidate's background briefly.";
		case "core_questions":
			return "Phase: core_questions. Ask targeted questions covering the job's must-have requirements.";
		case "deep_dive":
			return "Phase: deep_dive. Probe deeply into trade-offs, edge cases, and concrete ownership.";
		case "candidate_questions":
			return "Phase: candidate_questions. Invite and answer the candidate's questions about the role or team.";
		case "closing":
			return "Phase: closing. Wrap up the interview professionally and thank the candidate.";
		default: {
			const _exhaustive: never = phase;
			return _exhaustive;
		}
	}
}

function resolveFocusRequirements(
	job: JobPosting,
	persona: InterviewerPersona,
): readonly JobRequirement[] {
	const requirementById = new Map<string, JobRequirement>(
		job.requirements.map((req) => [req.id, req]),
	);
	const matched: JobRequirement[] = [];
	const seenIds = new Set<string>();

	for (const criterionId of persona.focusCriteria) {
		if (seenIds.has(criterionId)) {
			continue;
		}
		const req = requirementById.get(criterionId);
		if (req !== undefined) {
			matched.push(req);
			seenIds.add(criterionId);
		}
	}

	return matched.length > 0 ? matched : job.requirements;
}

export function buildTurnMessages(
	input: BuildTurnMessagesInput,
): readonly LlmMessage[] {
	const { job, persona, session, turns } = input;
	const focusRequirements = resolveFocusRequirements(job, persona);
	const focusCriteriaText = focusRequirements
		.map((req) => `- ${req.label} (${req.category}, ${req.priority})`)
		.join("\n");
	const probingRulesText = persona.probingRules
		.map((rule, index) => `${index + 1}. ${rule}`)
		.join("\n");

	const systemContent = [
		`You are ${persona.displayName}, ${persona.roleTitle} at ${job.company}.`,
		`Interviewing for: ${job.title} (${job.seniority}).`,
		`Language: ${persona.traits.language}.`,
		`Communication style: ${persona.communicationStyle}`,
		`Background: ${persona.backgroundSummary}`,
		getPhaseDirective(session.phase),
		`Turn ${session.turnCount + 1} of ${session.maxTurns}.`,
		`Focus criteria:\n${focusCriteriaText}`,
		`Probing rules:\n${probingRulesText}`,
		"End every response with exactly one expression tag on the final line: [EXPRESSION:neutral|enthusiastic|awkward_smile|skeptical|impressed|thinking].",
	].join("\n\n");

	const historyMessages: LlmMessage[] = turns.map((turn) => {
		switch (turn.speaker) {
			case "interviewer":
				return { role: "assistant", content: turn.content };
			case "candidate":
				return { role: "user", content: turn.content };
			default: {
				const _exhaustive: never = turn;
				return _exhaustive;
			}
		}
	});

	return [{ role: "system", content: systemContent }, ...historyMessages];
}
