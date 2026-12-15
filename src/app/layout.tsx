import type { Metadata, Viewport } from "next";
import {
	JetBrains_Mono,
	Press_Start_2P,
	Silkscreen,
	Space_Grotesk,
} from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const pressStart2P = Press_Start_2P({
	weight: "400",
	subsets: ["latin"],
	variable: "--font-pixel-display",
	display: "swap",
});

const silkscreen = Silkscreen({
	weight: ["400", "700"],
	subsets: ["latin"],
	variable: "--font-pixel-hud",
	display: "swap",
});

const spaceGrotesk = Space_Grotesk({
	weight: ["400", "500", "600", "700"],
	subsets: ["latin"],
	variable: "--font-sans-fluid",
	display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
	weight: ["400", "500", "600"],
	subsets: ["latin"],
	variable: "--font-mono-tech",
	display: "swap",
});

export const metadata: Metadata = {
	title: "Interview Simulator 8-Bit",
	description:
		"Simulador de entrevistas em estilo 8 bits com personas em tempo de execução.",
};

export const viewport: Viewport = {
	width: "device-width",
	initialScale: 1,
	viewportFit: "cover",
	themeColor: "#0b0e17",
};

export default function RootLayout({
	children,
}: Readonly<{ children: ReactNode }>) {
	return (
		<html
			lang="pt-BR"
			className={`${pressStart2P.variable} ${silkscreen.variable} ${spaceGrotesk.variable} ${jetbrainsMono.variable}`}
		>
			<body className="bg-[#0b0e17] text-[var(--text-primary)] antialiased selection:bg-amber-500 selection:text-slate-950">
				{children}
			</body>
		</html>
	);
}
