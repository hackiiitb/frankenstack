"use client";

/**
 * Galvanic UI primitives shared by every organ. One button family, one panel,
 * one badge, one radius scale (4 / 6 / 8). See DESIGN.md.
 */
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from "react";
import { Check, Copy, Download, X } from "lucide-react";
import type { LockRisk, Severity } from "@/types/blueprint";

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export type Tone = "neutral" | "good" | "warn" | "bad" | "info" | "bolt";

const TONE_BADGE: Record<Tone, string> = {
  neutral: "border-ash-700 bg-ash-800/70 text-ash-300",
  good: "border-emerald-400/25 bg-emerald-400/10 text-emerald-300",
  warn: "border-amber-400/25 bg-amber-400/10 text-amber-200",
  bad: "border-rose-400/30 bg-rose-500/10 text-rose-300",
  info: "border-sky-400/25 bg-sky-400/10 text-sky-300",
  bolt: "border-copper-400/30 bg-copper-400/10 text-copper-200",
};

const TONE_DOT: Record<Tone, string> = {
  neutral: "bg-ash-500",
  good: "bg-emerald-400",
  warn: "bg-amber-400",
  bad: "bg-rose-500",
  info: "bg-sky-400",
  bolt: "bg-copper-400",
};

export const TONE_TEXT: Record<Tone, string> = {
  neutral: "text-ash-300",
  good: "text-emerald-300",
  warn: "text-amber-300",
  bad: "text-rose-400",
  info: "text-sky-300",
  bolt: "text-copper-300",
};

export const TONE_STROKE: Record<Tone, string> = {
  neutral: "#6b6157",
  good: "#34d399",
  warn: "#fbbf24",
  bad: "#f43f5e",
  info: "#38bdf8",
  bolt: "#e8925a",
};

export function scoreTone(score: number): Tone {
  if (score >= 85) return "good";
  if (score >= 65) return "warn";
  return "bad";
}

export function severityTone(severity: Severity): Tone {
  return severity === "critical" || severity === "high" ? "bad" : severity === "medium" ? "warn" : "info";
}

export function riskTone(risk: LockRisk): Tone {
  return risk === "safe" ? "good" : risk === "warning" ? "warn" : "bad";
}

export function Panel({ title, icon, actions, children, className, bodyClassName, subtitle }: {
  title?: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn("rounded-lg border border-ash-800 bg-ash-900", className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-ash-800 px-5 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            {icon && <span className="shrink-0 text-ash-500">{icon}</span>}
            <div className="min-w-0">
              <h3 className="truncate text-[0.9375rem] font-semibold text-ash-50">{title}</h3>
              {subtitle && <p className="mt-0.5 truncate text-xs text-ash-400">{subtitle}</p>}
            </div>
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cn("p-5", bodyClassName)}>{children}</div>
    </section>
  );
}

/** Organ page heading. `meta` is a plain fact shown under the score, never an eyebrow. */
export function OrganHeader({ title, description, score, meta, actions }: {
  title: string;
  description: string;
  score?: number;
  meta?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4 pb-1">
      <div className="max-w-[68ch]">
        <h2 className="text-2xl font-semibold text-ash-50">{title}</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-ash-400">{description}</p>
      </div>
      <div className="flex flex-wrap items-end gap-5">
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        {score !== undefined && <Score score={score} label={meta ?? "organ score"} />}
      </div>
    </div>
  );
}

export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded border px-1.5 py-0.5 text-2xs font-medium", TONE_BADGE[tone], className)}>
      {children}
    </span>
  );
}

/** A state dot. `pulse` plays one short call when the state appears, then rests. */
export function StatusDot({ tone, pulse = false, className }: { tone: Tone; pulse?: boolean; className?: string }) {
  const style = pulse ? ({ "--call": tone === "bad" ? "244 63 94" : "232 146 90" } as CSSProperties) : undefined;
  return <span aria-hidden style={style} className={cn("relative inline-flex h-2 w-2 shrink-0 rounded-full", TONE_DOT[tone], pulse && "animate-call", className)} />;
}

/**
 * The stitched meter: a number plus 20 segments of 5 points each, so the
 * reading is exact. It is the suture motif doing a real job (see DESIGN.md).
 */
export function Score({ score, label, size = "md" }: { score: number; label?: string; size?: "sm" | "md" | "lg" }) {
  const tone = scoreTone(score);
  const filled = Math.round(Math.max(0, Math.min(100, score)) / 5);
  const num = size === "lg" ? "text-5xl" : size === "sm" ? "text-base" : "text-3xl";
  const seg = size === "lg" ? "w-3" : size === "sm" ? "w-[3px]" : "w-1.5";
  return (
    <div className="flex flex-col gap-1.5" role="img" aria-label={`${label ?? "score"} ${score} out of 100`}>
      <div className="flex items-baseline gap-1">
        <span className={cn("font-semibold leading-none tracking-tight tabular-nums transition-colors duration-200", num, TONE_TEXT[tone])}>{score}</span>
        {size !== "sm" && <span className="text-xs text-ash-500">/ 100</span>}
      </div>
      <div className="flex gap-[2px]" aria-hidden>
        {Array.from({ length: 20 }, (_, i) => (
          <span key={i} className={cn("h-1 rounded-[1px] transition-colors duration-300", seg)} style={{ background: i < filled ? TONE_STROKE[tone] : "#2a251f" }} />
        ))}
      </div>
      {label && size !== "sm" && <span className="text-2xs text-ash-500">{label}</span>}
    </div>
  );
}

/** Kept for existing callers: renders the stitched Score at a matching size. */
export function ScoreRing({ score, label, size }: { score: number; size?: number; label?: string; strokeWidth?: number }) {
  return <Score score={score} label={label} size={size && size >= 100 ? "lg" : size && size < 48 ? "sm" : "md"} />;
}

export function ProgressBar({ value, tone, className }: { value: number; tone?: Tone; className?: string }) {
  const t = tone ?? scoreTone(value);
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-ash-800", className)}>
      <div className="h-full rounded-full transition-[width] duration-500 ease-out" style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: TONE_STROKE[t] }} />
    </div>
  );
}

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

const BUTTON: Record<ButtonVariant, string> = {
  primary: "border-copper-300/40 bg-copper-400 text-ash-950 shadow-[0_1px_2px_rgb(0_0_0/0.4)] hover:bg-copper-300",
  secondary: "border-ash-700 bg-ash-800 text-ash-100 hover:border-ash-600 hover:bg-ash-700",
  ghost: "border-transparent bg-transparent text-ash-300 hover:bg-ash-800 hover:text-ash-50",
  danger: "border-rose-400/30 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20",
};

export function Button({ variant = "secondary", size = "md", className, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: "sm" | "md" }) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        "inline-flex select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-md border font-medium transition-[background-color,border-color,color,transform] duration-150 ease-out active:translate-y-px disabled:pointer-events-none disabled:opacity-45 [@media(pointer:coarse)]:min-h-11",
        size === "sm" ? "h-7 px-2.5 text-xs" : "h-9 px-3.5 text-sm",
        BUTTON[variant],
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Toggle({ checked, onChange, label, description, disabled, tone = "good" }: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  tone?: Tone;
}) {
  const id = useId();
  return (
    <div className={cn("flex items-start justify-between gap-4", disabled && "opacity-50")}>
      <label htmlFor={id} className="min-w-0 cursor-pointer">
        <span className="block text-sm text-ash-100">{label}</span>
        {description && <span className="mt-0.5 block text-xs leading-snug text-ash-400">{description}</span>}
      </label>
      <button id={id} type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
        className={cn("relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors duration-150", checked ? "border-transparent" : "border-ash-700 bg-ash-800")}
        style={checked ? { background: TONE_STROKE[tone] } : undefined}
      >
        <span className={cn("inline-block h-3.5 w-3.5 rounded-full bg-ash-50 shadow-[0_1px_2px_rgb(0_0_0/0.45)] transition-transform duration-150 ease-out", checked ? "translate-x-[18px]" : "translate-x-[3px]")} />
      </button>
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, size = "md" }: {
  value: T;
  options: Array<{ value: T; label: ReactNode }>;
  onChange: (v: T) => void;
  size?: "sm" | "md";
}) {
  return (
    <div className="inline-flex rounded-md border border-ash-800 bg-ash-950 p-0.5" role="radiogroup">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
          className={cn("rounded px-2.5 font-medium transition-colors duration-150", size === "sm" ? "py-0.5 text-2xs" : "py-1 text-xs",
            value === o.value ? "bg-ash-800 text-ash-50 shadow-[0_1px_2px_rgb(0_0_0/0.35)]" : "text-ash-400 hover:text-ash-100")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const inputClass =
  "w-full rounded-md border border-ash-800 bg-ash-950 px-3 py-2 text-sm text-ash-50 placeholder:text-ash-600 transition-colors duration-150 hover:border-ash-700 focus:border-copper-400/60 focus:outline-none focus:ring-2 focus:ring-copper-400/20";

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1500);
  };
  return (
    <Button size="sm" variant="ghost" onClick={copy} aria-label={copied ? "Copied" : label}>
      {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
      <span>{copied ? "Copied" : label}</span>
    </Button>
  );
}

export function downloadText(fileName: string, content: string): void {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Lines carrying a FrankenStack SECURITY marker are tinted rose. */
export function CodeBlock({ code, path, language, maxHeight = 420, downloadable = true }: { code: string; path?: string; language?: string; maxHeight?: number; downloadable?: boolean }) {
  const lines = code.replace(/\n$/, "").split("\n");
  const gutter = String(lines.length).length;
  return (
    <div className="overflow-hidden rounded-md border border-ash-800 bg-ash-950">
      <div className="flex items-center justify-between gap-2 border-b border-ash-800 px-3 py-1">
        <div className="flex min-w-0 items-center gap-2">
          {path && <span className="truncate font-mono text-xs text-ash-300">{path}</span>}
          {language && <span className="text-2xs text-ash-500">{language}</span>}
        </div>
        <div className="flex items-center">
          {downloadable && path && (
            <Button size="sm" variant="ghost" onClick={() => downloadText(path.split("/").pop() ?? "file.txt", code)} aria-label="Download file">
              <Download className="h-3.5 w-3.5" />
            </Button>
          )}
          <CopyButton text={code} />
        </div>
      </div>
      <pre className="code-scroll overflow-auto py-2 font-mono text-[12px] leading-[1.65]" style={{ maxHeight }}>
        <code>
          {lines.map((line, i) => {
            const flagged = line.includes("SECURITY:") || line.includes("WARNING: RLS DISABLED") || line.includes("flagged by FrankenStack");
            const t = line.trimStart();
            const comment = t.startsWith("//") || t.startsWith("#") || t.startsWith("--") || t.startsWith("/*") || t.startsWith("* ");
            return (
              <div key={i} className={cn("flex px-3", flagged && "bg-rose-500/10")}>
                <span className="mr-4 select-none text-right text-ash-600" style={{ minWidth: `${gutter}ch` }}>{i + 1}</span>
                <span className={cn("whitespace-pre", flagged ? "text-rose-300" : comment ? "text-ash-500" : "text-ash-200")}>{line || " "}</span>
              </div>
            );
          })}
        </code>
      </pre>
    </div>
  );
}

/** Used only where focus must be protected: BYOK settings and the reset confirmation. */
export function Modal({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("input, textarea")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <button type="button" aria-label="Close dialog" className="absolute inset-0 bg-ash-950/80" onClick={onClose} />
      <div ref={ref} className="relative w-full max-w-lg animate-rise rounded-lg border border-ash-700 bg-ash-900 shadow-[0_24px_48px_-12px_rgb(0_0_0/0.6)]">
        <div className="flex items-center justify-between border-b border-ash-800 px-5 py-3">
          <h2 className="text-[0.9375rem] font-semibold text-ash-50">{title}</h2>
          <Button size="sm" variant="ghost" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4" />
          </Button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto p-5">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-ash-800 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

/** Empty states teach the next action instead of saying "nothing here". */
export function EmptyState({ icon, title, description, action }: { icon: ReactNode; title: string; description: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-ash-700 px-6 py-10 text-center">
      <div className="text-ash-500">{icon}</div>
      <p className="mt-2 text-sm font-medium text-ash-100">{title}</p>
      <p className="mt-1 max-w-sm text-xs leading-relaxed text-ash-400">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
