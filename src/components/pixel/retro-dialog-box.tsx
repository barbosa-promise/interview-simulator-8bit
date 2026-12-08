import type { ReactNode } from "react";

export interface RetroDialogBoxProps {
	speakerName: string;
	speakerTitle?: string;
	children: ReactNode;
	className?: string;
}

export function RetroDialogBox({
	speakerName,
	speakerTitle,
	children,
	className = "",
}: RetroDialogBoxProps) {
	return (
		<div className={`pixel-panel p-4 relative ${className}`}>
			<div className="flex flex-wrap items-center gap-2 mb-2 pb-2 border-b-2 border-slate-700">
				<span className="font-pixel-display text-xs text-amber-400 uppercase tracking-wider">
					{speakerName}
				</span>
				{speakerTitle ? (
					<span className="text-base text-slate-400">[{speakerTitle}]</span>
				) : null}
			</div>
			<div className="text-xl leading-snug text-slate-100">{children}</div>
		</div>
	);
}
