import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "BriefReady: from client request to draft brief",
  description:
    "Paste a client's project request. Get a draft brief with every point marked Confirmed, Unclear or Missing, quoting the client's own words, plus the questions to ask before you quote.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col">
        <header className="no-print border-b border-line bg-white">
          <div className="mx-auto max-w-[1400px] px-4 sm:px-6 h-12 flex items-center justify-between gap-6">
            <Link href="/" className="font-bold text-ink no-underline tracking-tight">
              BriefReady
            </Link>
            <nav className="flex items-center gap-5 text-sm">
              <Link href="/how-it-works" className="text-muted hover:text-ink no-underline">
                How it works
              </Link>
              <Link href="/trust" className="text-muted hover:text-ink no-underline">
                Trust
              </Link>
              <a
                href="https://github.com/sanjaysaini383/code_astra"
                target="_blank"
                rel="noreferrer"
                className="text-muted hover:text-ink no-underline"
              >
                Source
              </a>
            </nav>
          </div>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="no-print border-t border-line mt-10">
          <div className="mx-auto max-w-[1400px] px-4 sm:px-6 py-4 text-xs text-muted flex flex-wrap gap-x-6 gap-y-1">
            <span>AI-assisted draft: check before you send.</span>
            <span>Nothing in a brief is assumed; unstated points stay &ldquo;To be confirmed&rdquo;.</span>
            <span>Team skrangers, CodeAstra India 2026.</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
