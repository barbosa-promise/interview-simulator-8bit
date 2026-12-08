import type { LeverRegion } from "@/domain/job";

export type JobUrlRoute =
	| {
			readonly kind: "greenhouse";
			readonly boardToken: string;
			readonly externalId: string;
			readonly url: string;
	  }
	| {
			readonly kind: "lever";
			readonly company: string;
			readonly region: LeverRegion;
			readonly externalId: string;
			readonly url: string;
	  }
	| {
			readonly kind: "ashby";
			readonly boardName: string;
			readonly externalId: string;
			readonly url: string;
	  }
	| {
			readonly kind: "linkedin_unsupported";
			readonly url: string;
	  }
	| {
			readonly kind: "unsupported_url";
			readonly url: string;
	  };

const PRIVATE_IPV4_PREFIXES = ["127.", "10.", "169.254.", "192.168."] as const;

function isPrivateOrLocalHost(hostname: string): boolean {
	const normalized = hostname.toLowerCase().replace(/^\[|\]$/g, "");
	if (normalized === "localhost" || normalized === "::1" || normalized === "0.0.0.0") {
		return true;
	}

	if (PRIVATE_IPV4_PREFIXES.some((prefix) => normalized.startsWith(prefix))) {
		return true;
	}

	if (normalized.startsWith("172.")) {
		const secondOctet = Number(normalized.split(".")[1]);
		if (Number.isInteger(secondOctet) && secondOctet >= 16 && secondOctet <= 31) {
			return true;
		}
	}

	return false;
}

function splitPathSegments(pathname: string): string[] {
	return pathname
		.split("/")
		.map((segment) => segment.trim())
		.filter((segment) => segment.length > 0);
}

/**
 * Parses and classifies a job posting URL against an explicit ATS allowlist,
 * blocking private/local hosts to prevent SSRF.
 */
export function routeJobUrl(rawUrl: string): JobUrlRoute {
	const trimmed = rawUrl.trim();
	let parsed: URL;
	try {
		parsed = new URL(trimmed);
	} catch {
		return { kind: "unsupported_url", url: trimmed };
	}

	if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
		return { kind: "unsupported_url", url: trimmed };
	}

	const host = parsed.hostname.toLowerCase();
	if (isPrivateOrLocalHost(host)) {
		return { kind: "unsupported_url", url: trimmed };
	}

	if (host === "linkedin.com" || host.endsWith(".linkedin.com")) {
		return { kind: "linkedin_unsupported", url: parsed.toString() };
	}

	const segments = splitPathSegments(parsed.pathname);

	if (host === "boards.greenhouse.io" || host === "job-boards.greenhouse.io") {
		const [boardToken, jobsLiteral, externalId] = segments;
		if (
			boardToken !== undefined &&
			jobsLiteral === "jobs" &&
			externalId !== undefined
		) {
			return {
				kind: "greenhouse",
				boardToken,
				externalId,
				url: parsed.toString(),
			};
		}
		return { kind: "unsupported_url", url: parsed.toString() };
	}

	if (host === "jobs.lever.co" || host === "jobs.eu.lever.co") {
		const [company, externalId] = segments;
		if (company !== undefined && externalId !== undefined) {
			const region: LeverRegion = host === "jobs.eu.lever.co" ? "eu" : "global";
			return {
				kind: "lever",
				company,
				region,
				externalId,
				url: parsed.toString(),
			};
		}
		return { kind: "unsupported_url", url: parsed.toString() };
	}

	if (host === "jobs.ashbyhq.com") {
		const [boardName, externalId] = segments;
		if (boardName !== undefined && externalId !== undefined) {
			return {
				kind: "ashby",
				boardName,
				externalId,
				url: parsed.toString(),
			};
		}
		return { kind: "unsupported_url", url: parsed.toString() };
	}

	return { kind: "unsupported_url", url: parsed.toString() };
}
