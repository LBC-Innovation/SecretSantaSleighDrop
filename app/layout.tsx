import type { Metadata, Viewport } from "next";
import { Press_Start_2P, VT323 } from "next/font/google";
import "./globals.css";

const pixel = Press_Start_2P({ weight: "400", subsets: ["latin"], variable: "--font-pixel" });
const term = VT323({ weight: "400", subsets: ["latin"], variable: "--font-term" });

export const metadata: Metadata = {
  title: "Sleigh Drop: Secret Santa",
  description: "Register, then drop a present down a chimney to find your Secret Santa match.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0b1030" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${pixel.variable} ${term.variable}`}>
      <body>
        <div className="sky" aria-hidden />
        {children}
        <div className="crt" aria-hidden />
      </body>
    </html>
  );
}
