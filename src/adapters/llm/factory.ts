import { z } from "zod";
import { LlmError, type LlmClient } from "./client";
import { FakeLlmClient, type FakeLlmClientOptions } from "./fake-client";
import {
	DEFAULT_GEMINI_BASE_URL,
	DEFAULT_GEMINI_MODEL,
	GeminiLlmClient,
	type FetchLike,
} from "./gemini-client";

const optionalTrimmedString = z
	.string()
	.optional()
	.transform((value) => {
		const trimmed = value?.trim();
		return trimmed && trimmed.length > 0 ? trimmed : undefined;
	});

const HttpUrlSchema = z
	.string()
	.url()
	.refine((url) => url.startsWith("http://") || url.startsWith("https://"), {
		message: "GEMINI_BASE_URL must use http or https.",
	});

const RawLlmEnvSchema = z.object({
	LLM_PROVIDER: optionalTrimmedString.pipe(
		z.enum(["fake", "gemini"]).optional(),
	),
	GEMINI_API_KEY: optionalTrimmedString,
	GEMINI_MODEL: optionalTrimmedString,
	GEMINI_BASE_URL: optionalTrimmedString,
});

export type LlmEnvConfig =
	| { readonly provider: "fake" }
	| {
			readonly provider: "gemini";
			readonly apiKey: string;
			readonly model: string;
			readonly baseUrl: string;
	  };

export interface CreateLlmClientOptions {
	readonly fetchImpl?: FetchLike;
	readonly fakeOptions?: FakeLlmClientOptions;
}

export function parseLlmEnvConfig(
	env: Readonly<Record<string, string | undefined>>,
): LlmEnvConfig {
	const parsed = RawLlmEnvSchema.safeParse(env);
	if (!parsed.success) {
		throw new LlmError({
			code: "configuration_error",
			message: "Invalid LLM environment configuration.",
			cause: parsed.error,
		});
	}

	const provider =
		parsed.data.LLM_PROVIDER ??
		(parsed.data.GEMINI_API_KEY !== undefined ? "gemini" : "fake");
	switch (provider) {
		case "fake":
			return { provider: "fake" };
		case "gemini": {
			const apiKey = parsed.data.GEMINI_API_KEY;
			if (apiKey === undefined) {
				throw new LlmError({
					code: "configuration_error",
					message: "GEMINI_API_KEY is required when LLM_PROVIDER=gemini.",
				});
			}
			const candidateBaseUrl =
				parsed.data.GEMINI_BASE_URL ?? DEFAULT_GEMINI_BASE_URL;
			const parsedBaseUrl = HttpUrlSchema.safeParse(candidateBaseUrl);
			if (!parsedBaseUrl.success) {
				throw new LlmError({
					code: "configuration_error",
					message: "GEMINI_BASE_URL must be a valid http(s) URL.",
					cause: parsedBaseUrl.error,
				});
			}
			return {
				provider: "gemini",
				apiKey,
				model: parsed.data.GEMINI_MODEL ?? DEFAULT_GEMINI_MODEL,
				baseUrl: parsedBaseUrl.data,
			};
		}
		default: {
			const _exhaustive: never = provider;
			return _exhaustive;
		}
	}
}

export function createLlmClientFromEnv(
	env: Readonly<Record<string, string | undefined>> = process.env,
	options?: CreateLlmClientOptions,
): LlmClient {
	const config = parseLlmEnvConfig(env);
	switch (config.provider) {
		case "fake":
			return new FakeLlmClient(options?.fakeOptions);
		case "gemini":
			return new GeminiLlmClient({
				apiKey: config.apiKey,
				model: config.model,
				baseUrl: config.baseUrl,
				fetchImpl: options?.fetchImpl,
			});
		default: {
			const _exhaustive: never = config;
			return _exhaustive;
		}
	}
}
