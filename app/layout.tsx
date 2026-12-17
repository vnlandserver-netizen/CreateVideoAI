import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "STICKFORGE AI — Animation Studio",
  description: "An AI-assisted 2D stick-figure animation studio powered by Groq.",
  applicationName: "STICKFORGE AI",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}
