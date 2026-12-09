const NAMED_ENTITIES: Readonly<Record<string, string>> = {
	"&amp;": "&",
	"&lt;": "<",
	"&gt;": ">",
	"&quot;": '"',
	"&#39;": "'",
	"&apos;": "'",
	"&nbsp;": " ",
};

export function decodeHtmlEntities(input: string): string {
	return input
		.replace(
			/&(?:amp|lt|gt|quot|#39|apos|nbsp);/g,
			(entity) => NAMED_ENTITIES[entity] ?? entity,
		)
		.replace(/&#(\d+);/g, (match, dec: string) => {
			const codePoint = Number.parseInt(dec, 10);
			if (!Number.isFinite(codePoint) || codePoint <= 0 || codePoint > 0x10ffff) {
				return match;
			}
			try {
				return String.fromCodePoint(codePoint);
			} catch {
				return match;
			}
		})
		.replace(/&#x([0-9a-fA-F]+);/g, (match, hex: string) => {
			const codePoint = Number.parseInt(hex, 16);
			if (!Number.isFinite(codePoint) || codePoint <= 0 || codePoint > 0x10ffff) {
				return match;
			}
			try {
				return String.fromCodePoint(codePoint);
			} catch {
				return match;
			}
		});
}

/**
 * Converts HTML job descriptions into normalized plain text.
 */
export function htmlToText(html: string): string {
	const withoutHiddenBlocks = html
		.replace(/<\s*(?:script|style|noscript)\b[^>]*>[\s\S]*?<\/\s*(?:script|style|noscript)\s*>/gi, " ")
		.replace(/<!--[\s\S]*?-->/g, " ");
	const withLineBreaks = withoutHiddenBlocks
		.replace(/<\s*br\s*\/?>/gi, "\n")
		.replace(/<\/\s*(?:p|div|li|h[1-6]|tr|section)\s*>/gi, "\n");
	const withoutTags = withLineBreaks.replace(/<[^>]+>/g, " ");
	const decoded = decodeHtmlEntities(withoutTags);

	return decoded
		.replace(/\r\n?/g, "\n")
		.replace(/[ \t]+/g, " ")
		.replace(/\n[ \t]+/g, "\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}
