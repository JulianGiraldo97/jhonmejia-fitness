import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
const inter = localFont({
  src: "../../public/fonts/inter.woff2",
  variable: "--font-inter",
  weight: "100 900",
  display: "swap",
  preload: false,
});
const oswald = localFont({
  src: "../../public/fonts/oswald.woff2",
  variable: "--font-oswald",
  weight: "200 700",
  display: "swap",
});
export const metadata: Metadata = {
  title: { default: "Jhon Mejía · Fitness Coach", template: "%s | Jhon Mejía" },
  description:
    "Tu entrenamiento, alimentación y acompañamiento personalizado en un solo lugar.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#ffe500",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es" className={`${inter.variable} ${oswald.variable}`}>
      <body>{children}</body>
    </html>
  );
}
