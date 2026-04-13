import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "WCG Sales Tracker",
  description: "SI Sales Performance Tracker",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-screen flex-col" suppressHydrationWarning>
        {/* Global brand header — sticky across every page */}
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 bg-black px-4 shadow-lg md:px-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/wcg-logo.png"
            alt="WCG"
            className="h-10 w-10 object-contain"
          />
          <div className="flex items-baseline gap-2">
            <span className="text-base font-bold tracking-wider text-white">
              WCG
            </span>
            <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#C8102E]">
              Sales Tracker
            </span>
          </div>
        </header>

        <div className="flex flex-1 flex-col">{children}</div>
      </body>
    </html>
  );
}
