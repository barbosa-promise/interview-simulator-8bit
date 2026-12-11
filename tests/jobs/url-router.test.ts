import { describe, expect, it } from "vitest";
import { routeJobUrl } from "@/adapters/jobs/url-router";

describe("routeJobUrl", () => {
	it("routes boards.greenhouse.io URLs", () => {
		const route = routeJobUrl(
			"https://boards.greenhouse.io/acme/jobs/1234567",
		);
		expect(route).toEqual({
			kind: "greenhouse",
			boardToken: "acme",
			externalId: "1234567",
			url: "https://boards.greenhouse.io/acme/jobs/1234567",
		});
	});

	it("routes job-boards.greenhouse.io URLs", () => {
		const route = routeJobUrl(
			"https://job-boards.greenhouse.io/vercel/jobs/987654",
		);
		expect(route).toEqual({
			kind: "greenhouse",
			boardToken: "vercel",
			externalId: "987654",
			url: "https://job-boards.greenhouse.io/vercel/jobs/987654",
		});
	});

	it("routes global and EU Lever URLs", () => {
		expect(
			routeJobUrl("https://jobs.lever.co/stripe/abc-123"),
		).toEqual({
			kind: "lever",
			company: "stripe",
			region: "global",
			externalId: "abc-123",
			url: "https://jobs.lever.co/stripe/abc-123",
		});

		expect(
			routeJobUrl("https://jobs.eu.lever.co/n26/def-456"),
		).toEqual({
			kind: "lever",
			company: "n26",
			region: "eu",
			externalId: "def-456",
			url: "https://jobs.eu.lever.co/n26/def-456",
		});
	});

	it("routes Ashby URLs", () => {
		expect(
			routeJobUrl("https://jobs.ashbyhq.com/linear/uuid-999"),
		).toEqual({
			kind: "ashby",
			boardName: "linear",
			externalId: "uuid-999",
			url: "https://jobs.ashbyhq.com/linear/uuid-999",
		});
	});

	it("routes LinkedIn job URLs and flags non-job LinkedIn URLs as linkedin_unsupported", () => {
		expect(
			routeJobUrl("https://www.linkedin.com/jobs/view/123456"),
		).toEqual({
			kind: "linkedin",
			externalId: "123456",
			url: "https://www.linkedin.com/jobs/view/123456",
		});

		expect(
			routeJobUrl(
				"https://br.linkedin.com/jobs/view/senior-java-engineer-at-acme-3987654321/",
			),
		).toEqual({
			kind: "linkedin",
			externalId: "3987654321",
			url: "https://br.linkedin.com/jobs/view/senior-java-engineer-at-acme-3987654321/",
		});

		expect(
			routeJobUrl(
				"https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4011223344",
			),
		).toEqual({
			kind: "linkedin",
			externalId: "4011223344",
			url: "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4011223344",
		});

		expect(
			routeJobUrl("https://www.linkedin.com/in/someone"),
		).toMatchObject({ kind: "linkedin_unsupported" });
		expect(
			routeJobUrl("https://linkedin.com/feed/"),
		).toMatchObject({ kind: "linkedin_unsupported" });
	});

	it("blocks private IPs and localhost to prevent SSRF", () => {
		const blockedUrls = [
			"http://127.0.0.1:8080/boards/acme/jobs/1",
			"http://localhost:3000/jobs/1",
			"http://169.254.169.254/latest/meta-data/",
			"http://10.0.0.1/internal",
			"http://192.168.1.10/admin",
			"http://[::1]:8080/test",
			"file:///etc/passwd",
			"https://example.com/careers/123",
		];

		for (const url of blockedUrls) {
			expect(routeJobUrl(url).kind).toBe("unsupported_url");
		}
	});
});
