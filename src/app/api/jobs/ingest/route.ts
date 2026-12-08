import { NextResponse } from "next/server";
import { IngestJobInputSchema, ingestJob } from "@/adapters/jobs/ingest-job";
import { LlmError, type LlmErrorCode } from "@/adapters/llm/client";
import { createLlmClientFromEnv } from "@/adapters/llm/factory";

function llmErrorToHttpStatus(code: LlmErrorCode): 502 | 503 {
	switch (code) {
		case "configuration_error":
			return 503;
		case "http_error":
		case "network_error":
		case "invalid_json":
		case "schema_validation_error":
		case "empty_response":
		case "stream_error":
			return 502;
		default: {
			const _exhaustive: never = code;
			return _exhaustive;
		}
	}
}

/**
 * POST /api/jobs/ingest
 * Ingests a job posting from an ATS URL or pasted text.
 */
export async function POST(request: Request): Promise<NextResponse> {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return NextResponse.json(
			{ error: "Invalid JSON request body." },
			{ status: 400 },
		);
	}

	const parsed = IngestJobInputSchema.safeParse(body);
	if (!parsed.success) {
		return NextResponse.json(
			{
				error: "Invalid job ingestion payload.",
				details: parsed.error.flatten(),
			},
			{ status: 400 },
		);
	}

	try {
		const llmClient = createLlmClientFromEnv();
		const outcome = await ingestJob(parsed.data, { llmClient });

		switch (outcome.kind) {
			case "ok":
			case "manual_paste_required":
				return NextResponse.json(outcome, { status: 200 });
			default: {
				const _exhaustive: never = outcome;
				return _exhaustive;
			}
		}
	} catch (error) {
		if (error instanceof LlmError) {
			return NextResponse.json(
				{ error: error.message, code: error.code },
				{ status: llmErrorToHttpStatus(error.code) },
			);
		}
		throw error;
	}
}
