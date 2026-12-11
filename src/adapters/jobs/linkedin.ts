import { decodeHtmlEntities, htmlToText } from "./html-to-text";

const DEFAULT_TIMEOUT_MS = 10_000;
const MIN_DESCRIPTION_LENGTH = 30;
const MAX_HTML_LENGTH = 2_000_000;
const LINKEDIN_JOB_ID_PATTERN = /^\d{4,20}$/;

const BROWSER_HEADERS: Readonly<Record<string, string>> = {
	Accept:
		"text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
	"Accept-Language": "pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7",
	"User-Agent":
		"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

export type LinkedInFetchResult =
	| {
			readonly kind: "ok";
			readonly title: string;
			readonly company: string;
			readonly rawText: string;
	  }
	| {
			readonly kind: "err";
			readonly reason: "linkedin_blocked" | "ats_fetch_failed" | "ats_parse_failed";
			readonly message: string;
	  };

export interface FetchLinkedInJobOptions {
	readonly externalId: string;
	readonly fetchImpl?: typeof fetch;
	readonly timeoutMs?: number;
}

interface ExtractedLinkedInFields {
	readonly title?: string;
	readonly company?: string;
	readonly description?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getNonEmptyString(value: unknown): string | undefined {
	if (typeof value !== "string") {
		return undefined;
	}
	const trimmed = value.trim();
	return trimmed.length > 0 ? trimmed : undefined;
}

function findJobPostingInJsonLd(node: unknown): Record<string, unknown> | null {
	if (Array.isArray(node)) {
		for (const item of node) {
			const found = findJobPostingInJsonLd(item);
			if (found !== null) {
				return found;
			}
		}
		return null;
	}

	if (!isRecord(node)) {
		return null;
	}

	const rawType = node["@type"];
	const isJobPosting =
		rawType === "JobPosting" ||
		(Array.isArray(rawType) && rawType.includes("JobPosting"));
	if (isJobPosting) {
		return node;
	}

	if (Array.isArray(node["@graph"])) {
		return findJobPostingInJsonLd(node["@graph"]);
	}

	return null;
}

function extractFromJsonLd(html: string): ExtractedLinkedInFields {
	const scriptRegex =
		/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;

	let match = scriptRegex.exec(html);
	while (match !== null) {
		const rawJson = match[1]?.trim();
		if (rawJson) {
			try {
				const parsed: unknown = JSON.parse(rawJson);
				const posting = findJobPostingInJsonLd(parsed);
				if (posting !== null) {
					const title = getNonEmptyString(posting.title);
					const org = posting.hiringOrganization;
					const company = isRecord(org)
						? getNonEmptyString(org.name)
						: getNonEmptyString(org);
					const rawDescription = getNonEmptyString(posting.description);
					// Only pre-decode entity-escaped HTML (e.g. &lt;p&gt;); raw HTML must not be double-decoded or <T> generics get stripped as tags.
					let description: string | undefined;
					if (rawDescription) {
						const hasRawTags = /<\/?[a-z][a-z0-9]*\b[^>]*>/i.test(rawDescription);
						const hasEscapedTags = /&(?:lt|#0*60|#x0*3c);\/?[a-z]/i.test(rawDescription);
						const normalizedHtml =
							!hasRawTags && hasEscapedTags
								? decodeHtmlEntities(rawDescription)
								: rawDescription;
						description = htmlToText(normalizedHtml);
					}

					return { title, company, description };
				}
			} catch {
				// Ignore malformed JSON-LD blocks and continue scanning
			}
		}
		match = scriptRegex.exec(html);
	}

	return {};
}

/**
 * Extracts the inner HTML of the first element whose `class` attribute contains `className`,
 * properly tracking nested elements of the same tag name.
 */
function extractElementInnerHtmlByClass(
	html: string,
	className: string,
): string | undefined {
	const escaped = className.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const openRegex = new RegExp(
		`<([a-z0-9]+)\\b[^>]*\\bclass\\s*=\\s*["'](?:[^"']*\\s)?${escaped}(?:\\s[^"']*)?["'][^>]*>`,
		"i",
	);
	const openMatch = openRegex.exec(html);
	if (!openMatch || openMatch.index === undefined) {
		return undefined;
	}

	const tagName = openMatch[1];
	if (!tagName) {
		return undefined;
	}

	const contentStart = openMatch.index + openMatch[0].length;
	const tagRegex = new RegExp(`<(\\/)?${tagName}\\b[^>]*>`, "gi");
	tagRegex.lastIndex = contentStart;

	let depth = 1;
	let tagMatch = tagRegex.exec(html);
	while (tagMatch !== null) {
		const isClosing = tagMatch[1] === "/";
		const isSelfClosing = tagMatch[0].endsWith("/>");
		if (isClosing) {
			depth -= 1;
			if (depth === 0) {
				return html.slice(contentStart, tagMatch.index);
			}
		} else if (!isSelfClosing) {
			depth += 1;
		}
		tagMatch = tagRegex.exec(html);
	}

	return undefined;
}

function extractMetaContent(html: string, key: string): string | undefined {
	const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const patterns = [
		new RegExp(
			`<meta\\b[^>]*\\b(?:property|name)\\s*=\\s*["']${escaped}["'][^>]*\\bcontent\\s*=\\s*["']([^"']+)["'][^>]*>`,
			"i",
		),
		new RegExp(
			`<meta\\b[^>]*\\bcontent\\s*=\\s*["']([^"']+)["'][^>]*\\b(?:property|name)\\s*=\\s*["']${escaped}["'][^>]*>`,
			"i",
		),
	];

	for (const pattern of patterns) {
		const match = pattern.exec(html);
		if (match?.[1]) {
			const decoded = decodeHtmlEntities(match[1]).trim();
			if (decoded.length > 0) {
				return decoded;
			}
		}
	}

	return undefined;
}

function extractFromDomMarkup(html: string): ExtractedLinkedInFields {
	const descriptionHtml =
		extractElementInnerHtmlByClass(html, "show-more-less-html__markup") ??
		extractElementInnerHtmlByClass(html, "description__text") ??
		extractElementInnerHtmlByClass(html, "decorated-job-posting__details");

	const titleHtml =
		extractElementInnerHtmlByClass(html, "top-card-layout__title") ??
		extractElementInnerHtmlByClass(html, "topcard__title");

	const companyHtml =
		extractElementInnerHtmlByClass(html, "topcard__org-name-link") ??
		extractElementInnerHtmlByClass(html, "top-card-layout__second-subline");

	let title = titleHtml ? htmlToText(titleHtml) : undefined;
	if (!title) {
		const ogTitle = extractMetaContent(html, "og:title");
		if (ogTitle) {
			title = ogTitle.replace(/\s*\|\s*LinkedIn\s*$/i, "").trim();
		}
	}

	const company = companyHtml
		? htmlToText(companyHtml).split("\n")[0]?.trim()
		: undefined;
	const description = descriptionHtml ? htmlToText(descriptionHtml) : undefined;

	return {
		title: title && title.length > 0 ? title : undefined,
		company: company && company.length > 0 ? company : undefined,
		description: description && description.length > 0 ? description : undefined,
	};
}

function isAuthwallUrl(url: string | undefined): boolean {
	if (!url) {
		return false;
	}
	const lower = url.toLowerCase();
	return (
		lower.includes("/authwall") ||
		lower.includes("/uas/login") ||
		lower.includes("/checkpoint/")
	);
}

function isAuthwallHtml(html: string): boolean {
	const lower = html.toLowerCase();
	return (
		lower.includes("authwall") ||
		lower.includes("/uas/login") ||
		lower.includes("sign in to view") ||
		lower.includes("faça login para ver")
	);
}

/**
 * Extracts job title, company, and normalized plain-text description from
 * downloaded LinkedIn public job HTML (via JSON-LD and/or public guest DOM markup).
 */
export function parseLinkedInJobHtml(html: string): LinkedInFetchResult {
	const fromJsonLd = extractFromJsonLd(html);
	const fromDom = extractFromDomMarkup(html);

	const extractedTitle = fromJsonLd.title ?? fromDom.title;
	const extractedCompany = fromJsonLd.company ?? fromDom.company;
	const description =
		fromJsonLd.description && fromJsonLd.description.length >= MIN_DESCRIPTION_LENGTH
			? fromJsonLd.description
			: fromDom.description;

	if (!description || description.length < MIN_DESCRIPTION_LENGTH) {
		if (isAuthwallHtml(html)) {
			return {
				kind: "err",
				reason: "linkedin_blocked",
				message:
					"O LinkedIn exigiu login (authwall) para abrir esta vaga. Copie e cole a descrição manualmente.",
			};
		}
		return {
			kind: "err",
			reason: "ats_parse_failed",
			message:
				"Não foi possível localizar a descrição da vaga no HTML retornado pelo LinkedIn. Copie e cole o texto manualmente.",
		};
	}

	const header = [extractedTitle, extractedCompany]
		.filter((part): part is string => Boolean(part))
		.join(" — ");

	return {
		kind: "ok",
		title: extractedTitle ?? "Vaga LinkedIn",
		company: extractedCompany ?? "Empresa no LinkedIn",
		rawText: header ? `${header}\n\n${description}` : description,
	};
}

function buildLinkedInCandidateEndpoints(externalId: string): readonly string[] {
	const encodedId = encodeURIComponent(externalId);
	return [
		`https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/${encodedId}`,
		`https://www.linkedin.com/jobs/view/${encodedId}/`,
	];
}

/**
 * Fetches a public LinkedIn job posting HTML from allowlisted LinkedIn endpoints
 * and extracts its description, returning a graceful error when blocked.
 */
export async function fetchLinkedInJob(
	options: FetchLinkedInJobOptions,
): Promise<LinkedInFetchResult> {
	if (!LINKEDIN_JOB_ID_PATTERN.test(options.externalId)) {
		return {
			kind: "err",
			reason: "ats_parse_failed",
			message:
				"ID de vaga do LinkedIn inválido. Copie e cole a descrição manualmente.",
		};
	}

	const fetchFn = options.fetchImpl ?? fetch;
	const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
	const endpoints = buildLinkedInCandidateEndpoints(options.externalId);

	let blockedError: Extract<LinkedInFetchResult, { readonly kind: "err" }> | null =
		null;
	let lastError: Extract<LinkedInFetchResult, { readonly kind: "err" }> = {
		kind: "err",
		reason: "linkedin_blocked",
		message:
			"O LinkedIn bloqueou o acesso automático a esta vaga. Copie e cole a descrição manualmente.",
	};

	const recordError = (
		err: Extract<LinkedInFetchResult, { readonly kind: "err" }>,
	) => {
		if (err.reason === "linkedin_blocked" && blockedError === null) {
			blockedError = err;
		}
		lastError = err;
	};

	for (const endpoint of endpoints) {
		let response: Response;
		try {
			response = await fetchFn(endpoint, {
				method: "GET",
				headers: BROWSER_HEADERS,
				redirect: "follow",
				signal: AbortSignal.timeout(timeoutMs),
			});
		} catch (error) {
			const message =
				error instanceof Error ? error.message : "Erro de rede desconhecido";
			if (/\b999\b/.test(message)) {
				recordError({
					kind: "err",
					reason: "linkedin_blocked",
					message:
						"O LinkedIn bloqueou a requisição automática (HTTP 999). Copie e cole a descrição da vaga manualmente.",
				});
				continue;
			}
			recordError({
				kind: "err",
				reason: "ats_fetch_failed",
				message: `Falha ao baixar o HTML da vaga no LinkedIn: ${message}. Copie e cole a descrição manualmente.`,
			});
			continue;
		}

		if (isAuthwallUrl(response.url)) {
			recordError({
				kind: "err",
				reason: "linkedin_blocked",
				message:
					"O LinkedIn redirecionou para a tela de login (authwall). Copie e cole a descrição da vaga manualmente.",
			});
			continue;
		}

		if (
			response.status === 401 ||
			response.status === 403 ||
			response.status === 429 ||
			response.status === 999
		) {
			recordError({
				kind: "err",
				reason: "linkedin_blocked",
				message: `O LinkedIn bloqueou a requisição automática (HTTP ${response.status}). Copie e cole a descrição da vaga manualmente.`,
			});
			continue;
		}

		if (!response.ok) {
			recordError({
				kind: "err",
				reason: "ats_fetch_failed",
				message: `O LinkedIn retornou HTTP ${response.status} ao buscar a vaga. Copie e cole a descrição manualmente.`,
			});
			continue;
		}

		const contentLengthHeader = response.headers?.get("content-length");
		const contentLength = contentLengthHeader
			? Number.parseInt(contentLengthHeader, 10)
			: Number.NaN;
		if (Number.isFinite(contentLength) && contentLength > MAX_HTML_LENGTH) {
			recordError({
				kind: "err",
				reason: "ats_parse_failed",
				message:
					"A página retornada pelo LinkedIn excedeu o limite de tamanho. Copie e cole a descrição manualmente.",
			});
			continue;
		}

		let html: string;
		try {
			html = await response.text();
		} catch {
			recordError({
				kind: "err",
				reason: "ats_parse_failed",
				message:
					"Não foi possível ler o HTML retornado pelo LinkedIn. Copie e cole a descrição manualmente.",
			});
			continue;
		}

		const boundedHtml =
			html.length > MAX_HTML_LENGTH ? html.slice(0, MAX_HTML_LENGTH) : html;
		const parsed = parseLinkedInJobHtml(boundedHtml);
		if (parsed.kind === "ok") {
			return parsed;
		}

		recordError(parsed);
	}

	return blockedError ?? lastError;
}
