import { describe, expect, it } from "vitest";
import { decodeHtmlEntities, htmlToText } from "@/adapters/jobs/html-to-text";

describe("htmlToText", () => {
	it("strips script, style, noscript, and HTML comments", () => {
		const html = `
			<!-- hidden comment -->
			<style>.foo { color: red; }</style>
			<script>window.__SECRET = "ignore";</script>
			<noscript>Enable JS</noscript>
			<section><p>Build reliable APIs.</p></section>
		`;

		expect(htmlToText(html)).toBe("Build reliable APIs.");
	});

	it("decodes decimal and hexadecimal HTML entities", () => {
		expect(decodeHtmlEntities("Staff Engineer &#8212; Remote &#x2022; Go")).toBe(
			"Staff Engineer — Remote • Go",
		);
	});
});
