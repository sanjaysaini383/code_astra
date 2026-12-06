"use client";

import { useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import type { Label } from "@/lib/engine/types";

type Variant = "primary" | "secondary" | "quiet" | "danger";

export function Button({ variant = "secondary", className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  const base =
    "inline-flex items-center gap-1.5 h-8 px-3 text-sm font-medium rounded-sm border whitespace-nowrap select-none active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100";
  const styles: Record<Variant, string> = {
    primary: "bg-primary text-white border-primary hover:bg-primary-hover hover:border-primary-hover",
    secondary: "bg-white text-ink border-line hover:border-line-strong hover:bg-stone",
    quiet: "bg-transparent text-muted border-transparent hover:text-ink hover:bg-stone h-7 px-2",
    danger: "bg-white text-ink border-line hover:border-line-strong hover:bg-stone h-7 px-2 text-[13px]",
  };
  return <button className={`${base} ${styles[variant]} ${className}`} {...props} />;
}

export function Tag({ label, children, className = "" }: { label?: Label | "tbc" | "user"; children: ReactNode; className?: string }) {
  const styles: Record<string, string> = {
    confirmed: "bg-ok-tint text-ok border-ok-line",
    unclear: "bg-unclear-tint text-unclear border-unclear-line",
    missing: "bg-missing-bg text-missing border-missing-line",
    tbc: "bg-unclear-bg text-unclear border-unclear-line",
    user: "bg-accent-bg text-accent-strong border-accent-line",
    none: "bg-stone text-muted border-line",
  };
  return (
    <span className={`inline-block text-[11px] font-semibold uppercase tracking-wide leading-4 px-1.5 border rounded-sm tnum ${styles[label ?? "none"]} ${className}`}>
      {children}
    </span>
  );
}

export function Panel({
  title,
  aside,
  children,
  className = "",
  printable = false,
  sheet = false,
  style,
}: {
  title: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
  printable?: boolean;
  /** A document-like surface: a soft paper shadow and more inner space. */
  sheet?: boolean;
  style?: React.CSSProperties;
}) {
  return (
    <section className={`border border-line rounded-md bg-white ${sheet ? "shadow-sheet" : ""} ${printable ? "print-block" : ""} ${className}`} style={style}>
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-3 min-h-10 py-1.5 border-b border-line">
        <h2 className="text-sm font-bold">{title}</h2>
        {aside ? <div className="no-print flex flex-wrap items-center gap-2">{aside}</div> : null}
      </header>
      <div className={sheet ? "p-4 sm:p-5" : "p-3"}>{children}</div>
    </section>
  );
}

export function Quote({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`font-mono text-[13px] text-ink bg-stone border border-line rounded-sm px-1 py-px break-words ${className}`}>&ldquo;{children}&rdquo;</span>;
}

export function Check({ className = "" }: { className?: string }) {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden className={className}>
      <path d="M2.5 6.5l2.5 2.5 4.5-5" stroke="currentColor" fill="none" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** A button that copies text and confirms with an animated check mark. */
export function CopyButton({ text, label, variant = "secondary", className = "" }: { text: string; label: string; variant?: Variant; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant={variant}
      className={className}
      onClick={async () => {
        setCopied(await copyText(text));
        setTimeout(() => setCopied(false), 1600);
      }}
    >
      {copied ? (
        <>
          <Check className="pop" /> Copied
        </>
      ) : (
        label
      )}
    </Button>
  );
}

/** Segmented control with a sliding indicator. Equal-width segments. */
export function Segmented<T extends string>({ options, value, onChange }: { options: { id: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  const idx = Math.max(
    0,
    options.findIndex((o) => o.id === value),
  );
  return (
    <div className="relative grid h-7 border border-line rounded-sm bg-stone p-px" style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }} role="tablist">
      <span
        aria-hidden
        className="absolute top-px bottom-px left-px bg-ink rounded-[3px]"
        style={{
          width: `calc((100% - 2px) / ${options.length})`,
          transform: `translateX(${idx * 100}%)`,
          transition: "transform 200ms var(--ease)",
        }}
      />
      {options.map((o) => (
        <button
          key={o.id}
          role="tab"
          aria-selected={o.id === value}
          onClick={() => onChange(o.id)}
          className={`relative z-10 px-2.5 text-xs font-medium rounded-[3px] whitespace-nowrap ${o.id === value ? "text-white" : "text-muted hover:text-ink"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
