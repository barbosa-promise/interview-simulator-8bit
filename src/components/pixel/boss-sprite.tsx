"use client";

import { useEffect, useState } from "react";
import type {
	DeskProp,
	HairVariant,
	InterviewerExpression,
	SpriteAppearance,
} from "@/domain/persona";

export interface BossSpriteProps {
	appearance: SpriteAppearance;
	expression: InterviewerExpression;
	isSpeaking?: boolean;
	className?: string;
}

function renderHair(variant: HairVariant) {
	switch (variant) {
		case "modern_short":
			return (
				<g data-hair="modern_short">
					<rect x="66" y="14" width="28" height="6" fill="#2d1f18" />
					<rect x="64" y="18" width="4" height="10" fill="#2d1f18" />
					<rect x="92" y="18" width="4" height="10" fill="#2d1f18" />
					<rect x="70" y="12" width="18" height="3" fill="#3d2b22" />
				</g>
			);
		case "classic_swept":
			return (
				<g data-hair="classic_swept">
					<rect x="64" y="13" width="32" height="7" fill="#241914" />
					<rect x="63" y="18" width="4" height="12" fill="#241914" />
					<rect x="93" y="18" width="4" height="12" fill="#241914" />
					<rect x="68" y="11" width="22" height="3" fill="#3b2a22" />
					<rect x="86" y="14" width="8" height="2" fill="#3b2a22" />
				</g>
			);
		case "silver_temples":
			return (
				<g data-hair="silver_temples">
					<rect x="64" y="13" width="32" height="7" fill="#2b2d38" />
					<rect x="63" y="18" width="4" height="12" fill="#94a3b8" />
					<rect x="93" y="18" width="4" height="12" fill="#94a3b8" />
					<rect x="68" y="11" width="22" height="3" fill="#475569" />
				</g>
			);
		default: {
			const _exhaustive: never = variant;
			return _exhaustive;
		}
	}
}

function renderDeskProp(prop: DeskProp) {
	switch (prop) {
		case "top_boss_mug":
			return (
				<g data-desk-prop="top_boss_mug">
					{/* Mug body */}
					<rect x="108" y="61" width="14" height="13" fill="#f8fafc" />
					<rect x="122" y="64" width="4" height="7" fill="#cbd5e1" />
					<rect x="122" y="66" width="2" height="3" fill="#7c4a2d" />
					{/* TOP BOSS pixel stripe */}
					<rect x="110" y="64" width="10" height="2" fill="#1e293b" />
					<rect x="110" y="68" width="10" height="2" fill="#dc2626" />
					{/* Steam */}
					<rect x="112" y="56" width="2" height="3" fill="#e2e8f0" opacity="0.7" />
					<rect x="117" y="54" width="2" height="4" fill="#e2e8f0" opacity="0.6" />
				</g>
			);
		case "laptop_and_glasses":
			return (
				<g data-desk-prop="laptop_and_glasses">
					{/* Laptop */}
					<rect x="26" y="56" width="26" height="15" fill="#334155" />
					<rect x="28" y="58" width="22" height="11" fill="#0f172a" />
					<rect x="30" y="60" width="8" height="2" fill="#38bdf8" />
					<rect x="22" y="71" width="34" height="3" fill="#64748b" />
					{/* Glasses */}
					<rect x="112" y="68" width="6" height="4" fill="#0f172a" />
					<rect x="120" y="68" width="6" height="4" fill="#0f172a" />
					<rect x="118" y="69" width="2" height="1" fill="#94a3b8" />
				</g>
			);
		case "mug_and_notepad":
			return (
				<g data-desk-prop="mug_and_notepad">
					{/* Notepad */}
					<rect x="26" y="66" width="18" height="8" fill="#fef08a" />
					<rect x="28" y="68" width="12" height="1" fill="#64748b" />
					<rect x="28" y="70" width="10" height="1" fill="#64748b" />
					{/* Mug */}
					<rect x="110" y="62" width="12" height="12" fill="#e2e8f0" />
					<rect x="122" y="65" width="3" height="6" fill="#94a3b8" />
				</g>
			);
		default: {
			const _exhaustive: never = prop;
			return _exhaustive;
		}
	}
}

function renderFaceExpression(
	expression: InterviewerExpression,
	mouthOpen: boolean,
) {
	if (mouthOpen) {
		return (
			<g>
				{/* Neutral-alert eyes */}
				<rect x="72" y="28" width="3" height="3" fill="#0f172a" />
				<rect x="85" y="28" width="3" height="3" fill="#0f172a" />
				{/* Open speaking mouth */}
				<rect x="76" y="38" width="8" height="4" fill="#7f1d1d" />
				<rect x="77" y="38" width="6" height="1" fill="#f8fafc" />
			</g>
		);
	}

	switch (expression) {
		case "neutral":
			return (
				<g>
					<rect x="71" y="25" width="5" height="1" fill="#1e293b" />
					<rect x="84" y="25" width="5" height="1" fill="#1e293b" />
					<rect x="72" y="28" width="3" height="3" fill="#0f172a" />
					<rect x="85" y="28" width="3" height="3" fill="#0f172a" />
					<rect x="76" y="39" width="8" height="2" fill="#7c2d12" />
				</g>
			);
		case "enthusiastic":
			return (
				<g>
					<rect x="71" y="24" width="5" height="1" fill="#1e293b" />
					<rect x="84" y="24" width="5" height="1" fill="#1e293b" />
					<rect x="72" y="27" width="3" height="4" fill="#0f172a" />
					<rect x="85" y="27" width="3" height="4" fill="#0f172a" />
					<rect x="75" y="38" width="10" height="3" fill="#f8fafc" />
					<rect x="76" y="40" width="8" height="2" fill="#991b1b" />
				</g>
			);
		case "awkward_smile":
			return (
				<g>
					<rect x="71" y="25" width="5" height="1" fill="#1e293b" />
					<rect x="84" y="24" width="5" height="1" fill="#1e293b" />
					<rect x="72" y="28" width="3" height="3" fill="#0f172a" />
					<rect x="85" y="28" width="3" height="3" fill="#0f172a" />
					{/* Tight crooked grimace */}
					<rect x="75" y="39" width="10" height="2" fill="#f8fafc" />
					<rect x="74" y="38" width="2" height="2" fill="#7c2d12" />
					<rect x="84" y="38" width="2" height="2" fill="#7c2d12" />
				</g>
			);
		case "skeptical":
			return (
				<g>
					{/* Raised left brow, lowered right brow */}
					<rect x="71" y="24" width="5" height="1" fill="#1e293b" />
					<rect x="84" y="26" width="5" height="2" fill="#1e293b" />
					<rect x="72" y="28" width="3" height="3" fill="#0f172a" />
					<rect x="85" y="29" width="3" height="2" fill="#0f172a" />
					<rect x="76" y="39" width="7" height="2" fill="#7c2d12" />
					<rect x="82" y="38" width="2" height="1" fill="#7c2d12" />
				</g>
			);
		case "impressed":
			return (
				<g>
					<rect x="71" y="23" width="5" height="1" fill="#1e293b" />
					<rect x="84" y="23" width="5" height="1" fill="#1e293b" />
					<rect x="72" y="27" width="3" height="4" fill="#0f172a" />
					<rect x="85" y="27" width="3" height="4" fill="#0f172a" />
					<rect x="72" y="27" width="1" height="1" fill="#f8fafc" />
					<rect x="85" y="27" width="1" height="1" fill="#f8fafc" />
					<rect x="76" y="38" width="8" height="2" fill="#7c2d12" />
					<rect x="77" y="40" width="6" height="1" fill="#f8fafc" />
				</g>
			);
		case "thinking":
			return (
				<g>
					<rect x="71" y="25" width="5" height="1" fill="#1e293b" />
					<rect x="84" y="25" width="5" height="1" fill="#1e293b" />
					{/* Looking slightly up-right */}
					<rect x="73" y="27" width="3" height="3" fill="#0f172a" />
					<rect x="86" y="27" width="3" height="3" fill="#0f172a" />
					<rect x="77" y="39" width="6" height="2" fill="#7c2d12" />
				</g>
			);
		default: {
			const _exhaustive: never = expression;
			return _exhaustive;
		}
	}
}

export function BossSprite({
	appearance,
	expression,
	isSpeaking = false,
	className = "",
}: BossSpriteProps) {
	const [mouthOpen, setMouthOpen] = useState(false);

	useEffect(() => {
		if (!isSpeaking) {
			setMouthOpen(false);
			return;
		}
		const interval = setInterval(() => {
			setMouthOpen((prev) => !prev);
		}, 180);
		return () => clearInterval(interval);
	}, [isSpeaking]);

	return (
		<svg
			viewBox="0 0 160 96"
			shapeRendering="crispEdges"
			data-expression={expression}
			aria-label="Entrevistador em pixel art"
			className={`pixel-art w-full h-auto ${className}`}
		>
			{/* Shoulders & Dark Suit */}
			<rect x="47" y="47" width="66" height="27" fill="#090d16" />
			<rect x="49" y="48" width="62" height="26" fill="#172033" />
			<rect x="52" y="45" width="56" height="5" fill="#172033" />
			<rect x="49" y="48" width="62" height="2" fill="#334155" />
			{/* White Shirt & Tie */}
			<polygon points="73,46 87,46 80,68" fill="#f8fafc" />
			<rect x="78" y="48" width="4" height="18" fill="#b91c1c" />
			<rect x="77" y="46" width="6" height="3" fill="#991b1b" />
			{/* Neck & Head */}
			<rect x="75" y="42" width="10" height="5" fill="#e6b89c" />
			<rect x="67" y="19" width="26" height="25" fill="#f2c9ac" />
			{/* Ears */}
			<rect x="64" y="28" width="3" height="6" fill="#e6b89c" />
			<rect x="93" y="28" width="3" height="6" fill="#e6b89c" />
			{/* Hair */}
			{renderHair(appearance.hairVariant)}
			{/* Face Expression */}
			{renderFaceExpression(expression, mouthOpen)}
			{/* Office Desk */}
			<rect x="10" y="74" width="140" height="6" fill="#7c4a2d" />
			<rect x="10" y="80" width="140" height="16" fill="#5c351e" />
			<rect x="10" y="74" width="140" height="2" fill="#9a603e" />
			{/* Desk Prop */}
			{renderDeskProp(appearance.deskProp)}
		</svg>
	);
}
