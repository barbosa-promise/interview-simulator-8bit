import { describe, expect, it } from "vitest";
import {
	appendTranscript,
	getSpeechRecognitionErrorMessage,
	selectBestVoice,
	stripMarkdownForSpeech,
	type VoiceCandidate,
} from "@/lib/voice/speech-utils";

describe("speech-utils", () => {
	it("strips markdown formatting cleanly for speech synthesis", () => {
		const raw = [
			"## Próxima Pergunta",
			"Como você garante **idempotência** em consumidores `Kafka`?",
			"- Explique [DLQ](https://example.com) e *retries*",
		].join("\n");

		expect(stripMarkdownForSpeech(raw)).toBe(
			"Próxima Pergunta Como você garante idempotência em consumidores Kafka? Explique DLQ e retries",
		);
	});

	it("preserves snake_case identifiers and localizes omitted code blocks", () => {
		expect(
			stripMarkdownForSpeech(
				"Explique max_retry_count e error_budget_policy em _produção_.",
			),
		).toBe("Explique max_retry_count e error_budget_policy em produção.");

		expect(
			stripMarkdownForSpeech("Check this:\n```ts\nconst x = 1;\n```", "en-US"),
		).toBe("Check this: code omitted");
	});

	it("selects the best matching voice for pt-BR and en-US", () => {
		const voices: VoiceCandidate[] = [
			{ name: "Generic Portuguese", lang: "pt-PT", localService: true },
			{ name: "Google português do Brasil", lang: "pt-BR", localService: false },
			{ name: "Microsoft Aria Online (Natural)", lang: "en-US", localService: false },
			{ name: "English UK", lang: "en-GB", localService: true },
		];

		expect(selectBestVoice(voices, "pt-BR")?.name).toBe(
			"Google português do Brasil",
		);
		expect(selectBestVoice(voices, "en-US")?.name).toBe(
			"Microsoft Aria Online (Natural)",
		);
	});

	it("falls back to language prefix when exact locale is unavailable", () => {
		const voices: VoiceCandidate[] = [
			{ name: "Portuguese Generic", lang: "pt-PT", localService: true },
		];
		expect(selectBestVoice(voices, "pt-BR")?.name).toBe("Portuguese Generic");
		expect(selectBestVoice(voices, "en-US")).toBeNull();
	});

	it("appends recognized transcripts without duplicate whitespace", () => {
		expect(appendTranscript("", "  Eu uso Spring Boot  ")).toBe(
			"Eu uso Spring Boot",
		);
		expect(appendTranscript("Eu uso Spring Boot ", "com Kafka.")).toBe(
			"Eu uso Spring Boot com Kafka.",
		);
		expect(appendTranscript("Texto atual", "   ")).toBe("Texto atual");
	});

	it("maps Web Speech error codes to helpful Portuguese messages", () => {
		expect(getSpeechRecognitionErrorMessage("not-allowed")).toContain(
			"Permissão de microfone negada",
		);
		expect(getSpeechRecognitionErrorMessage("no-speech")).toContain(
			"Nenhuma fala",
		);
		expect(getSpeechRecognitionErrorMessage("aborted")).toBe("");
	});
});
