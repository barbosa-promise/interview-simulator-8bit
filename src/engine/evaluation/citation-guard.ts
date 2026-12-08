import type { EvidenceCitation } from "../../domain/evaluation";
import type { InterviewTurn } from "../../domain/session";

export function sanitizeCitations(
	citations: readonly EvidenceCitation[],
	candidateTurns: readonly InterviewTurn[],
): EvidenceCitation[] {
	const validTurnIds = new Set<string>(candidateTurns.map((turn) => turn.id));
	return citations.filter((citation) => validTurnIds.has(citation.turnId));
}
