"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { InterviewLanguage } from "@/domain/persona";
import {
	getSpeechRecognitionErrorMessage,
	selectBestVoice,
	stripMarkdownForSpeech,
} from "@/lib/voice/speech-utils";

const AUTO_SPEAK_STORAGE_KEY = "interview_sim_auto_speak";

interface BrowserSpeechRecognitionAlternative {
	readonly transcript: string;
}

interface BrowserSpeechRecognitionResult {
	readonly isFinal: boolean;
	readonly length: number;
	readonly [index: number]: BrowserSpeechRecognitionAlternative | undefined;
}

interface BrowserSpeechRecognitionEvent {
	readonly resultIndex: number;
	readonly results: {
		readonly length: number;
		readonly [index: number]: BrowserSpeechRecognitionResult | undefined;
	};
}

interface BrowserSpeechRecognitionErrorEvent {
	readonly error: string;
}

interface BrowserSpeechRecognition {
	lang: string;
	continuous: boolean;
	interimResults: boolean;
	onstart: (() => void) | null;
	onend: (() => void) | null;
	onerror: ((event: BrowserSpeechRecognitionErrorEvent) => void) | null;
	onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
	start(): void;
	stop(): void;
	abort(): void;
}

type BrowserSpeechRecognitionCtor = new () => BrowserSpeechRecognition;

interface SpeechWindow extends Window {
	SpeechRecognition?: BrowserSpeechRecognitionCtor;
	webkitSpeechRecognition?: BrowserSpeechRecognitionCtor;
}

export interface UseVoiceInterviewOptions {
	readonly language: InterviewLanguage;
	readonly onFinalTranscript: (transcript: string) => void;
}

export interface UseVoiceInterviewResult {
	readonly sttSupported: boolean;
	readonly ttsSupported: boolean;
	readonly isListening: boolean;
	readonly isSpeaking: boolean;
	readonly autoSpeak: boolean;
	readonly interimTranscript: string;
	readonly voiceError: string | null;
	readonly toggleAutoSpeak: () => void;
	readonly speak: (text: string) => void;
	readonly speakIfAutoEnabled: (text: string) => void;
	readonly stopSpeaking: () => void;
	readonly startListening: () => void;
	readonly stopListening: () => void;
	readonly toggleListening: () => void;
	readonly clearVoiceError: () => void;
}

function getSpeechRecognitionCtor(): BrowserSpeechRecognitionCtor | null {
	if (typeof window === "undefined") {
		return null;
	}
	const win = window as SpeechWindow;
	return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function useVoiceInterview({
	language,
	onFinalTranscript,
}: UseVoiceInterviewOptions): UseVoiceInterviewResult {
	const [sttSupported, setSttSupported] = useState(false);
	const [ttsSupported, setTtsSupported] = useState(false);
	const [isListening, setIsListening] = useState(false);
	const [isSpeaking, setIsSpeaking] = useState(false);
	const [autoSpeak, setAutoSpeak] = useState(true);
	const [interimTranscript, setInterimTranscript] = useState("");
	const [voiceError, setVoiceError] = useState<string | null>(null);

	const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
	const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
	const autoSpeakRef = useRef(true);
	autoSpeakRef.current = autoSpeak;
	const onFinalTranscriptRef = useRef(onFinalTranscript);
	onFinalTranscriptRef.current = onFinalTranscript;

	useEffect(() => {
		const hasStt = getSpeechRecognitionCtor() !== null;
		const hasTts =
			typeof window !== "undefined" && "speechSynthesis" in window;
		setSttSupported(hasStt);
		setTtsSupported(hasTts);

		try {
			const saved = window.localStorage.getItem(AUTO_SPEAK_STORAGE_KEY);
			if (saved === "false") {
				setAutoSpeak(false);
			}
		} catch {
			// Ignore storage errors in restricted environments
		}

		if (hasTts) {
			const synth = window.speechSynthesis;
			const refreshVoices = () => {
				voicesRef.current = synth.getVoices();
			};
			refreshVoices();
			synth.addEventListener?.("voiceschanged", refreshVoices);

			return () => {
				synth.removeEventListener?.("voiceschanged", refreshVoices);
				synth.cancel();
			};
		}

		return undefined;
	}, []);

	useEffect(() => {
		return () => {
			if (recognitionRef.current) {
				try {
					recognitionRef.current.abort();
				} catch {
					// Ignore abort errors on cleanup
				}
				recognitionRef.current = null;
			}
		};
	}, []);

	const stopSpeaking = useCallback(() => {
		if (typeof window === "undefined" || !("speechSynthesis" in window)) {
			return;
		}
		window.speechSynthesis.cancel();
		setIsSpeaking(false);
	}, []);

	const stopListening = useCallback(() => {
		const recognition = recognitionRef.current;
		if (!recognition) {
			return;
		}
		try {
			recognition.stop();
		} catch {
			// Ignore if recognition already ended
		}
		setIsListening(false);
		setInterimTranscript("");
	}, []);

	const speak = useCallback(
		(rawText: string) => {
			if (typeof window === "undefined" || !("speechSynthesis" in window)) {
				return;
			}
			const cleanText = stripMarkdownForSpeech(rawText);
			if (cleanText.length === 0) {
				return;
			}

			// Avoid mic capturing the interviewer's own voice
			stopListening();

			const synth = window.speechSynthesis;
			synth.cancel();

			const utterance = new SpeechSynthesisUtterance(cleanText);
			utterance.lang = language;
			utterance.rate = 1.02;

			const availableVoices =
				voicesRef.current.length > 0 ? voicesRef.current : synth.getVoices();
			const bestVoice = selectBestVoice(availableVoices, language);
			if (bestVoice) {
				utterance.voice = bestVoice;
			}

			utterance.onstart = () => {
				setIsSpeaking(true);
			};
			utterance.onend = () => {
				setIsSpeaking(false);
			};
			utterance.onerror = () => {
				setIsSpeaking(false);
			};

			synth.speak(utterance);
		},
		[language, stopListening],
	);

	const startListening = useCallback(() => {
		const Ctor = getSpeechRecognitionCtor();
		if (!Ctor) {
			setVoiceError(
				"Reconhecimento de voz não suportado neste navegador. Use Chrome ou Edge, ou digite sua resposta.",
			);
			return;
		}

		// Pause interviewer TTS before opening mic to avoid echo feedback
		stopSpeaking();
		setVoiceError(null);
		setInterimTranscript("");

		if (recognitionRef.current) {
			try {
				recognitionRef.current.abort();
			} catch {
				// Ignore previous instance abort errors
			}
		}

		const recognition = new Ctor();
		recognition.lang = language;
		recognition.continuous = true;
		recognition.interimResults = true;

		recognition.onstart = () => {
			setIsListening(true);
		};

		recognition.onresult = (event) => {
			let interim = "";
			const finalParts: string[] = [];

			for (let i = event.resultIndex; i < event.results.length; i += 1) {
				const result = event.results[i];
				const transcript = result?.[0]?.transcript ?? "";
				if (!transcript) {
					continue;
				}
				if (result?.isFinal) {
					finalParts.push(transcript.trim());
				} else {
					interim += transcript;
				}
			}

			setInterimTranscript(interim.trim());

			if (finalParts.length > 0) {
				onFinalTranscriptRef.current(finalParts.join(" "));
			}
		};

		recognition.onerror = (event) => {
			const msg = getSpeechRecognitionErrorMessage(event.error);
			if (msg) {
				setVoiceError(msg);
			}
			setIsListening(false);
			setInterimTranscript("");
		};

		recognition.onend = () => {
			setIsListening(false);
			setInterimTranscript("");
		};

		recognitionRef.current = recognition;
		try {
			recognition.start();
		} catch {
			setIsListening(false);
			setVoiceError("Não foi possível iniciar o microfone. Tente novamente.");
		}
	}, [language, stopSpeaking]);

	const toggleListening = useCallback(() => {
		if (isListening) {
			stopListening();
		} else {
			startListening();
		}
	}, [isListening, startListening, stopListening]);

	const toggleAutoSpeak = useCallback(() => {
		setAutoSpeak((prev) => {
			const next = !prev;
			if (!next) {
				stopSpeaking();
			}
			try {
				window.localStorage.setItem(AUTO_SPEAK_STORAGE_KEY, String(next));
			} catch {
				// Ignore storage errors
			}
			return next;
		});
	}, [stopSpeaking]);

	const speakIfAutoEnabled = useCallback(
		(rawText: string) => {
			if (!autoSpeakRef.current) {
				return;
			}
			speak(rawText);
		},
		[speak],
	);

	const clearVoiceError = useCallback(() => {
		setVoiceError(null);
	}, []);

	return {
		sttSupported,
		ttsSupported,
		isListening,
		isSpeaking,
		autoSpeak,
		interimTranscript,
		voiceError,
		toggleAutoSpeak,
		speak,
		speakIfAutoEnabled,
		stopSpeaking,
		startListening,
		stopListening,
		toggleListening,
		clearVoiceError,
	};
}
