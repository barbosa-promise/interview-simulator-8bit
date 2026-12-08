import {
	InterviewerExpressionSchema,
	type InterviewerExpression,
} from "../../domain/persona";

export interface ParsedExpressionResult {
	readonly cleanText: string;
	readonly expression: InterviewerExpression;
}

const LEADING_TAG_REGEX = /^\s*\[EXPRESSION:\s*([^\]]+?)\s*\]\s*/i;
const TRAILING_TAG_REGEX = /\s*\[EXPRESSION:\s*([^\]]+?)\s*\]\s*$/i;

function toValidExpression(rawValue: string): InterviewerExpression {
	const parsed = InterviewerExpressionSchema.safeParse(rawValue.trim().toLowerCase());
	return parsed.success ? parsed.data : "neutral";
}

export function parseExpressionTag(rawText: string): ParsedExpressionResult {
	const trailingMatch = TRAILING_TAG_REGEX.exec(rawText);
	if (trailingMatch !== null && trailingMatch[1] !== undefined) {
		const cleanText = rawText.slice(0, trailingMatch.index).trim();
		return {
			cleanText,
			expression: toValidExpression(trailingMatch[1]),
		};
	}

	const leadingMatch = LEADING_TAG_REGEX.exec(rawText);
	if (leadingMatch !== null && leadingMatch[1] !== undefined) {
		const cleanText = rawText.slice(leadingMatch[0].length).trim();
		return {
			cleanText,
			expression: toValidExpression(leadingMatch[1]),
		};
	}

	return {
		cleanText: rawText.trim(),
		expression: "neutral",
	};
}
