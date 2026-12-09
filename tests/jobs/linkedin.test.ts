import { describe, expect, it } from "vitest";
import {
	fetchLinkedInJob,
	parseLinkedInJobHtml,
} from "@/adapters/jobs/linkedin";

describe("parseLinkedInJobHtml", () => {
	it("extracts job details from JSON-LD JobPosting", () => {
		const html = `
			<!doctype html>
			<html>
				<head>
					<script type="application/ld+json">
						{
							"@context": "https://schema.org",
							"@type": "JobPosting",
							"title": "Senior Java Backend Engineer",
							"hiringOrganization": {
								"@type": "Organization",
								"name": "Fintech Brasil"
							},
							"description": "&lt;p&gt;Build high-throughput Spring Boot &amp; Kafka services with PostgreSQL.&lt;/p&gt;"
						}
					</script>
				</head>
				<body></body>
			</html>
		`;

		const result = parseLinkedInJobHtml(html);
		expect(result.kind).toBe("ok");
		if (result.kind === "ok") {
			expect(result.title).toBe("Senior Java Backend Engineer");
			expect(result.company).toBe("Fintech Brasil");
			expect(result.rawText).toContain(
				"Build high-throughput Spring Boot & Kafka services with PostgreSQL.",
			);
		}
	});

	it("extracts description from nested guest DOM markup", () => {
		const html = `
			<section class="top-card-layout">
				<h2 class="top-card-layout__title">Frontend React Engineer</h2>
				<a class="topcard__org-name-link" href="#">Studio 8-Bit</a>
			</section>
			<div class="description__text">
				<div class="show-more-less-html__markup">
					<div>
						<p>Develop accessible React &amp; TypeScript applications.</p>
						<ul>
							<li>Core Web Vitals optimization</li>
							<li>Automated testing with Vitest</li>
						</ul>
					</div>
				</div>
			</div>
		`;

		const result = parseLinkedInJobHtml(html);
		expect(result.kind).toBe("ok");
		if (result.kind === "ok") {
			expect(result.title).toBe("Frontend React Engineer");
			expect(result.company).toBe("Studio 8-Bit");
			expect(result.rawText).toContain("Core Web Vitals optimization");
			expect(result.rawText).toContain("Automated testing with Vitest");
		}
	});

	it("detects LinkedIn authwall HTML and returns linkedin_blocked", () => {
		const html = `
			<html>
				<head><title>Sign In | LinkedIn</title></head>
				<body>
					<form action="/uas/login">Sign in to view this job</form>
				</body>
			</html>
		`;

		const result = parseLinkedInJobHtml(html);
		expect(result).toMatchObject({
			kind: "err",
			reason: "linkedin_blocked",
		});
	});
});

describe("fetchLinkedInJob", () => {
	it("falls back to public /jobs/view/<id>/ when guest API fails", async () => {
		const calls: string[] = [];
		const fetchImpl: typeof fetch = async (input) => {
			const url = String(input);
			calls.push(url);
			if (url.includes("/jobs-guest/")) {
				return new Response("Not Found", { status: 404 });
			}
			return new Response(
				`<html><head>
					<script type="application/ld+json">
						{"@type":"JobPosting","title":"Staff Engineer","hiringOrganization":{"name":"CloudCo"},"description":"Lead distributed platform architecture and technical strategy across teams."}
					</script>
				</head></html>`,
				{ status: 200 },
			);
		};

		const result = await fetchLinkedInJob({
			externalId: "3987654321",
			fetchImpl,
		});

		expect(calls).toHaveLength(2);
		expect(calls[0]).toContain("/jobs-guest/jobs/api/jobPosting/3987654321");
		expect(calls[1]).toContain("/jobs/view/3987654321/");
		expect(result.kind).toBe("ok");
		if (result.kind === "ok") {
			expect(result.title).toBe("Staff Engineer");
			expect(result.company).toBe("CloudCo");
		}
	});

	it("returns linkedin_blocked when LinkedIn responds with HTTP 429 or 999", async () => {
		const fetch429: typeof fetch = async () =>
			new Response("Too Many Requests", { status: 429 });

		const result429 = await fetchLinkedInJob({
			externalId: "3987654321",
			fetchImpl: fetch429,
		});

		expect(result429).toMatchObject({
			kind: "err",
			reason: "linkedin_blocked",
		});

		const fetch999 = (async () =>
			({
				ok: false,
				status: 999,
				url: "https://www.linkedin.com/jobs/view/3987654321/",
				text: async () => "Request denied",
			}) as Response) as typeof fetch;

		const result999 = await fetchLinkedInJob({
			externalId: "3987654321",
			fetchImpl: fetch999,
		});

		expect(result999).toMatchObject({
			kind: "err",
			reason: "linkedin_blocked",
		});
	});
});
