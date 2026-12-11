import type { InterviewLanguage } from "@/domain/persona";

export interface VoiceCandidate {
	readonly name: string;
	readonly lang: string;
	readonly localService?: boolean;
	readonly default?: boolean;
}

/**
 * Strips lightweight Markdown / formatting tokens so Web Speech TTS reads
 * interviewer messages naturally without pronouncing punctuation markup.
 */
export function stripMarkdownForSpeech(
	text: string,
	language: InterviewLanguage = "pt-BR",
): string {
	const omittedCodeLabel =
		language === "en-US" ? " code omitted " : " código omitido ";
	return text
		.replace(/```[\s\S]*?```/g, omittedCodeLabel)
		.replace(/`([^`]+)`/g, "$1")
		.replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1")
		.replace(/\*\*([^*]+)\*\*/g, "$1")
		.replace(/(^|[^\p{L}\p{N}_])__([^_\n]+?)__(?=$|[^\p{L}\p{N}_])/gu, "$1$2")
		.replace(/\*([^*]+)\*/g, "$1")
		.replace(/(^|[^\p{L}\p{N}_])_([^_\n]+?)_(?=$|[^\p{L}\p{N}_])/gu, "$1$2")
		.replace(/^\s{0,3}#{1,6}\s+/gm, "")
		.replace(/^\s*[-*•]\s+/gm, "")
		.replace(/\s+/g, " ")
		.trim();
}

function normalizeLangTag(lang: string): string {
	return lang.trim().replace(/_/g, "-").toLowerCase();
}

function scoreVoice(
	voice: VoiceCandidate,
	targetLang: string,
	targetPrefix: string,
): number {
	const voiceLang = normalizeLangTag(voice.lang);
	let score = 0;

	if (voiceLang === targetLang) {
		score += 100;
	} else if (voiceLang.startsWith(`${targetPrefix}-`) || voiceLang === targetPrefix) {
		score += 60;
	} else {
		return -1;
	}

	const lowerName = voice.name.toLowerCase();
	if (
		lowerName.includes("natural") ||
		lowerName.includes("neural") ||
		lowerName.includes("google") ||
		lowerName.includes("microsoft")
	) {
		score += 15;
	}

	if (voice.localService) {
		score += 5;
	}

	if (voice.default) {
		score += 2;
	}

	return score;
}

/**
 * Picks the best available SpeechSynthesis voice for the interview language.
 */
export function selectBestVoice<T extends VoiceCandidate>(
	voices: readonly T[],
	language: InterviewLanguage,
): T | null {
	const targetLang = normalizeLangTag(language);
	const targetPrefix = targetLang.split("-")[0] ?? targetLang;

	let bestVoice: T | null = null;
	let bestScore = -1;

	for (const voice of voices) {
		const score = scoreVoice(voice, targetLang, targetPrefix);
		if (score > bestScore) {
			bestScore = score;
			bestVoice = voice;
		}
	}

	return bestVoice;
}

/**
 * Cleanly appends a finalized speech transcript segment to existing textarea text.
 */
export function appendTranscript(existing: string, spoken: string): string {
	const cleanSpoken = spoken.trim();
	if (cleanSpoken.length === 0) {
		return existing;
	}
	const trimmedEnd = existing.trimEnd();
	if (trimmedEnd.length === 0) {
		return cleanSpoken;
	}
	return `${trimmedEnd} ${cleanSpoken}`;
}

/**
 * Maps Web Speech Recognition error codes to clear Portuguese user messages.
 */
export function getSpeechRecognitionErrorMessage(errorCode: string): string {
	switch (errorCode) {
		case "not-allowed":
		case "service-not-allowed":
			return "Permissão de microfone negada. Libere o acesso ao microfone no navegador para falar.";
		case "audio-capture":
			return "Nenhum microfone foi encontrado neste dispositivo.";
		case "no-speech":
			return "Nenhuma fala foi detectada. Tente falar mais perto do microfone.";
		case "network":
			return "Erro de rede no reconhecimento de voz do navegador. Tente novamente ou digite sua resposta.";
		case "aborted":
			return "";
		default:
			return "Não foi possível transcrever sua fala. Tente novamente ou digite sua resposta.";
	}
}
