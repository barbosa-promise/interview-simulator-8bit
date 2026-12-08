"use client";

import type {
	InterviewerExpression,
	LightingPalette,
	SpriteAppearance,
} from "@/domain/persona";
import { BossSprite } from "./boss-sprite";

export interface OfficeSceneProps {
	appearance: SpriteAppearance;
	expression: InterviewerExpression;
	isSpeaking?: boolean;
	className?: string;
}

function getPaletteColors(palette: LightingPalette) {
	switch (palette) {
		case "warm_office":
			return {
				wall: "#2a2320",
				blinds: "#443832",
				blindsSlats: "#6b574c",
				frame: "#d97706",
				overlay: "rgba(245, 158, 11, 0.08)",
			};
		case "fluorescent_classic":
			return {
				wall: "#1e293b",
				blinds: "#334155",
				blindsSlats: "#64748b",
				frame: "#94a3b8",
				overlay: "rgba(186, 230, 253, 0.06)",
			};
		case "dramatic_lamp":
			return {
				wall: "#111827",
				blinds: "#1f2937",
				blindsSlats: "#374151",
				frame: "#f59e0b",
				overlay: "rgba(15, 23, 42, 0.25)",
			};
		default: {
			const _exhaustive: never = palette;
			return _exhaustive;
		}
	}
}

export function OfficeScene({
	appearance,
	expression,
	isSpeaking = false,
	className = "",
}: OfficeSceneProps) {
	const colors = getPaletteColors(appearance.lightingPalette);

	return (
		<div
			className={`relative overflow-hidden pixel-panel-dark aspect-[5/3] w-full ${className}`}
			style={{ backgroundColor: colors.wall }}
		>
			{/* 8-bit Office Background SVG */}
			<svg
				viewBox="0 0 160 96"
				shapeRendering="crispEdges"
				aria-hidden="true"
				className="pixel-art absolute inset-0 w-full h-full pointer-events-none"
			>
				{/* Wall */}
				<rect x="0" y="0" width="160" height="96" fill={colors.wall} />

				{/* Venetian Blinds Window (Left) */}
				<rect x="8" y="8" width="38" height="44" fill={colors.blinds} />
				<rect x="10" y="12" width="34" height="3" fill={colors.blindsSlats} />
				<rect x="10" y="18" width="34" height="3" fill={colors.blindsSlats} />
				<rect x="10" y="24" width="34" height="3" fill={colors.blindsSlats} />
				<rect x="10" y="30" width="34" height="3" fill={colors.blindsSlats} />
				<rect x="10" y="36" width="34" height="3" fill={colors.blindsSlats} />
				<rect x="10" y="42" width="34" height="3" fill={colors.blindsSlats} />

				{/* Framed Certificate (Right) */}
				<rect x="116" y="12" width="28" height="20" fill={colors.frame} />
				<rect x="118" y="14" width="24" height="16" fill="#f8fafc" />
				<rect x="122" y="18" width="16" height="2" fill="#334155" />
				<rect x="124" y="22" width="12" height="2" fill="#64748b" />
				<rect x="128" y="25" width="4" height="3" fill="#dc2626" />

				{/* Potted Plant (Right) */}
				<rect x="136" y="60" width="12" height="14" fill="#9a3412" />
				<rect x="134" y="58" width="16" height="3" fill="#c2410c" />
				<rect x="140" y="46" width="4" height="12" fill="#15803d" />
				<rect x="136" y="48" width="4" height="6" fill="#22c55e" />
				<rect x="144" y="50" width="4" height="6" fill="#16a34a" />
			</svg>

			{/* Boss Sprite Foreground */}
			<div className="relative z-10 w-full h-full">
				<BossSprite
					appearance={appearance}
					expression={expression}
					isSpeaking={isSpeaking}
					className="w-full h-full block"
				/>
			</div>

			{/* Lighting Overlay */}
			<div
				className="pointer-events-none absolute inset-0 z-20"
				style={{ backgroundColor: colors.overlay }}
			/>
		</div>
	);
}
