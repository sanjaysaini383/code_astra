"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import type { Label } from "@/lib/engine/types";

type Variant = "primary" | "secondary" | "quiet" | "danger";

export function Button({ variant = "secondary", className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  const base = "inline-flex items-center gap-1.5 h-8 px-3 text-sm font-medium rounded-sm border transition-colors whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed";
  const styles: Record<Variant, string> = {
    primary: "bg-primary text-white border-primary hover:bg-[#172f6f]",
    secondary: "bg-white text-ink border-line hover:border-ink",
    quiet: "bg-transparent text-muted border-transparent hover:text-ink hover:bg-paper h-7 px-2",
    danger: "bg-white text-ink border-line hover:border-ink hover:bg-paper h-7 px-2",
  };
  return <button className={`${base} ${styles[variant]} ${className}`} {...props} />;
}

export function Tag({ label, children, className = "" }: { label?: Label | "tbc" | "user"; children: ReactNode; className?: string }) {
  const styles: Record<string, string> = {
    confirmed: "bg-ok-bg text-ok border-ok",
    unclear: "bg-unclear-bg text-unclear border-unclear",
    missing: "bg-white text-ink border-ink",
    tbc: "bg-unclear-bg text-unclear border-line",
    user: "bg-primary-bg text-primary border-primary",
    none: "bg-paper text-muted border-line",
  };
  return (
    <span className={`inline-block text-[11px] font-semibold uppercase tracking-wide leading-4 px-1.5 border rounded-sm ${styles[label ?? "none"]} ${className}`}>
      {children}
    </span>
  );
}

export function Panel({ title, aside, children, className = "", printable = false }: { title: ReactNode; aside?: ReactNode; children: ReactNode; className?: string; printable?: boolean }) {
  return (
    <section className={`border border-line rounded-md bg-white ${printable ? "print-block" : ""} ${className}`}>
      <header className="flex items-center justify-between gap-3 px-3 h-10 border-b border-line">
        <h2 className="text-sm font-bold">{title}</h2>
        {aside ? <div className="no-print flex items-center gap-2">{aside}</div> : null}
      </header>
      <div className="p-3">{children}</div>
    </section>
  );
}

export function Quote({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`font-mono text-[13px] text-ink bg-paper border border-line rounded-sm px-1 py-px break-words ${className}`}>&ldquo;{children}&rdquo;</span>;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
