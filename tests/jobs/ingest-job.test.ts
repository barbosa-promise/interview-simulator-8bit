import { describe, expect, it } from "vitest";
import { ingestJob } from "@/adapters/jobs/ingest-job";
import { FakeLlmClient } from "@/adapters/llm/fake-client";

function makeFakeLlmClient(): FakeLlmClient {
	return new FakeLlmClient({
		structuredResponses: {
			ExtractedJobPosting: {
				title: "Senior Backend Engineer",
				company: "Acme Corp",
				seniority: "senior",
				requirements: [
					{
						label: "Distributed systems design",
						category: "technical",
						priority: "must_have",
					},
					{
						label: "Cross-team technical leadership",
						category: "leadership",
						priority: "nice_to_have",
					},
				],
			},
		},
	});
}

describe("ingestJob", () => {
	it("ingests manual pasted text via LLM", async () => {
		const outcome = await ingestJob(
			{
				kind: "text",
				rawText: "Senior Backend Engineer at Acme Corp. Must know distributed systems.",
			},
			{ llmClient: makeFakeLlmClient() },
		);

		expect(outcome.kind).toBe("ok");
		if (outcome.kind === "ok") {
			expect(outcome.job.source).toEqual({ kind: "manual" });
			expect(outcome.job.title).toBe("Senior Backend Engineer");
			expect(outcome.job.requirements).toHaveLength(2);
		}
	});

	it("fetches LinkedIn job HTML and falls back gracefully when blocked or non-job URL", async () => {
		const llmClient = makeFakeLlmClient();

		const linkedinOkFetch: typeof fetch = async (input) => {
			expect(String(input)).toContain("linkedin.com");
			return new Response(
				`<html><body>
					<h2 class="top-card-layout__title">Senior Backend Engineer</h2>
					<a class="topcard__org-name-link">Acme Corp</a>
					<div class="show-more-less-html__markup">
						<p>We are hiring a Senior Backend Engineer to design distributed systems and resilient microservices in Java.</p>
					</div>
				</body></html>`,
				{ status: 200, headers: { "Content-Type": "text/html" } },
			);
		};

		const linkedinOk = await ingestJob(
			{ kind: "url", url: "https://www.linkedin.com/jobs/view/12345" },
			{ llmClient, fetchImpl: linkedinOkFetch },
		);
		expect(linkedinOk.kind).toBe("ok");
		if (linkedinOk.kind === "ok") {
			expect(linkedinOk.job.source).toEqual({
				kind: "linkedin",
				externalId: "12345",
				url: "https://www.linkedin.com/jobs/view/12345",
			});
			expect(linkedinOk.job.rawText).toContain("distributed systems");
		}

		const linkedinBlockedFetch: typeof fetch = async () =>
			new Response("Too Many Requests", { status: 429 });
		const linkedinBlocked = await ingestJob(
			{ kind: "url", url: "https://www.linkedin.com/jobs/view/12345" },
			{ llmClient, fetchImpl: linkedinBlockedFetch },
		);
		expect(linkedinBlocked).toMatchObject({
			kind: "manual_paste_required",
			reason: "linkedin_blocked",
		});

		const linkedinProfile = await ingestJob(
			{ kind: "url", url: "https://www.linkedin.com/in/someone" },
			{ llmClient },
		);
		expect(linkedinProfile).toMatchObject({
			kind: "manual_paste_required",
			reason: "linkedin_unsupported",
		});

		const privateIp = await ingestJob(
			{ kind: "url", url: "http://169.254.169.254/latest/meta-data" },
			{ llmClient },
		);
		expect(privateIp).toMatchObject({
			kind: "manual_paste_required",
			reason: "unsupported_url",
		});
	});

	it("fetches Greenhouse job, strips HTML, and extracts structured requirements", async () => {
		const fetchImpl: typeof fetch = async () =>
			new Response(
				JSON.stringify({
					title: "Senior Backend Engineer",
					company_name: "Acme Corp",
					content: "<p>Build <strong>distributed</strong> systems &amp; APIs.</p>",
				}),
				{ status: 200, headers: { "Content-Type": "application/json" } },
			);

		const outcome = await ingestJob(
			{ kind: "url", url: "https://boards.greenhouse.io/acme/jobs/12345" },
			{ llmClient: makeFakeLlmClient(), fetchImpl },
		);

		expect(outcome.kind).toBe("ok");
		if (outcome.kind === "ok") {
			expect(outcome.job.source).toEqual({
				kind: "greenhouse",
				boardToken: "acme",
				externalId: "12345",
				url: "https://boards.greenhouse.io/acme/jobs/12345",
			});
			expect(outcome.job.rawText).toContain("Build distributed systems & APIs.");
		}
	});

	it("fetches Lever EU and Ashby jobs", async () => {
		const leverFetch: typeof fetch = async (input) => {
			expect(String(input)).toContain("https://api.eu.lever.co/v0/postings/");
			return new Response(
				JSON.stringify({
					text: "Staff Engineer",
					descriptionPlain: "Lead platform architecture.",
				}),
				{ status: 200 },
			);
		};

		const leverOutcome = await ingestJob(
			{ kind: "url", url: "https://jobs.eu.lever.co/n26/abc-123" },
			{ llmClient: makeFakeLlmClient(), fetchImpl: leverFetch },
		);
		expect(leverOutcome.kind).toBe("ok");

		const ashbyFetch: typeof fetch = async () =>
			new Response(
				JSON.stringify({
					jobs: [
						{
							id: "job-99",
							title: "Product Engineer",
							descriptionHtml: "<div>Ship fast &amp; reliably.</div>",
						},
					],
				}),
				{ status: 200 },
			);

		const ashbyOutcome = await ingestJob(
			{ kind: "url", url: "https://jobs.ashbyhq.com/linear/job-99" },
			{ llmClient: makeFakeLlmClient(), fetchImpl: ashbyFetch },
		);
		expect(ashbyOutcome.kind).toBe("ok");
	});

	it("falls back to manual_paste_required when ATS fetch or parse fails", async () => {
		const failingFetch: typeof fetch = async () =>
			new Response("Not Found", { status: 404 });

		const fetchFailed = await ingestJob(
			{ kind: "url", url: "https://boards.greenhouse.io/acme/jobs/404" },
			{ llmClient: makeFakeLlmClient(), fetchImpl: failingFetch },
		);
		expect(fetchFailed).toMatchObject({
			kind: "manual_paste_required",
			reason: "ats_fetch_failed",
		});

		const badJsonFetch: typeof fetch = async () =>
			new Response("{not-json", { status: 200 });

		const parseFailed = await ingestJob(
			{ kind: "url", url: "https://jobs.lever.co/acme/bad-json" },
			{ llmClient: makeFakeLlmClient(), fetchImpl: badJsonFetch },
		);
		expect(parseFailed).toMatchObject({
			kind: "manual_paste_required",
			reason: "ats_parse_failed",
		});
	});
});
