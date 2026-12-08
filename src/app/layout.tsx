import type { Metadata } from "next";
import { Press_Start_2P, VT323 } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const pressStart2P = Press_Start_2P({
	weight: "400",
	subsets: ["latin"],
	variable: "--font-pixel-display",
	display: "swap",
});

const vt323 = VT323({
	weight: "400",
	subsets: ["latin"],
	variable: "--font-pixel-body",
	display: "swap",
});

export const metadata: Metadata = {
	title: "Interview Simulator 8-Bit",
	description:
		"Simulador de entrevistas em estilo 8 bits com personas em tempo de execução.",
};

export default function RootLayout({
	children,
}: Readonly<{ children: ReactNode }>) {
	return (
		<html lang="pt-BR" className={`${pressStart2P.variable} ${vt323.variable}`}>
			<body className="antialiased selection:bg-amber-500 selection:text-slate-950">
				{children}
			</body>
		</html>
	);
}
