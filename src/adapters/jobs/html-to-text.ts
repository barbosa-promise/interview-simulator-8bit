const NAMED_ENTITIES: Readonly<Record<string, string>> = {
	"&amp;": "&",
	"&lt;": "<",
	"&gt;": ">",
	"&quot;": '"',
	"&#39;": "'",
	"&apos;": "'",
	"&nbsp;": " ",
};

function decodeHtmlEntities(input: string): string {
	return input.replace(
		/&(?:amp|lt|gt|quot|#39|apos|nbsp);/g,
		(entity) => NAMED_ENTITIES[entity] ?? entity,
	);
}

/**
 * Converts HTML job descriptions into normalized plain text.
 */
export function htmlToText(html: string): string {
	const withLineBreaks = html
		.replace(/<\s*br\s*\/?>/gi, "\n")
		.replace(/<\/\s*(?:p|div|li|h[1-6]|tr)\s*>/gi, "\n");
	const withoutTags = withLineBreaks.replace(/<[^>]+>/g, " ");
	const decoded = decodeHtmlEntities(withoutTags);

	return decoded
		.replace(/\r\n?/g, "\n")
		.replace(/[ \t]+/g, " ")
		.replace(/\n[ \t]+/g, "\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}
