"use client";

/**
 * Shared IDE-style primitives used by every organ: panels, badges, toggles,
 * score rings, code viewers with copy buttons, modals.
 */
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Check, Copy, Download, X } from "lucide-react";
import type { LockRisk, Severity } from "@/types/blueprint";

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/* ------------------------------------------------------------------ */
/* Tone system                                                         */
/* ------------------------------------------------------------------ */

export type Tone = "neutral" | "good" | "warn" | "bad" | "info" | "bolt";

const TONE_BADGE: Record<Tone, string> = {
  neutral: "border-zinc-700 bg-zinc-800/60 text-zinc-300",
  good: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  warn: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  bad: "border-rose-500/30 bg-rose-500/10 text-rose-300",
  info: "border-sky-500/30 bg-sky-500/10 text-sky-300",
  bolt: "border-lime-400/30 bg-lime-400/10 text-lime-300",
};

const TONE_DOT: Record<Tone, string> = {
  neutral: "bg-zinc-500",
  good: "bg-emerald-400",
  warn: "bg-amber-400",
  bad: "bg-rose-500",
  info: "bg-sky-400",
  bolt: "bg-lime-400",
};

export const TONE_TEXT: Record<Tone, string> = {
  neutral: "text-zinc-300",
  good: "text-emerald-400",
  warn: "text-amber-400",
  bad: "text-rose-400",
  info: "text-sky-400",
  bolt: "text-lime-400",
};

export const TONE_STROKE: Record<Tone, string> = {
  neutral: "#71717a",
  good: "#34d399",
  warn: "#fbbf24",
  bad: "#f43f5e",
  info: "#38bdf8",
  bolt: "#a3e635",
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

/* ------------------------------------------------------------------ */
/* Layout                                                              */
/* ------------------------------------------------------------------ */

export function Panel({
  title,
  icon,
  actions,
  children,
  className,
  bodyClassName,
  subtitle,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn("rounded-lg border border-zinc-800 bg-zinc-900/60", className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            {icon && <span className="text-zinc-400">{icon}</span>}
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-zinc-100">{title}</h3>
              {subtitle && <p className="truncate text-xs text-zinc-500">{subtitle}</p>}
            </div>
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cn("p-4", bodyClassName)}>{children}</div>
    </section>
  );
}

export function OrganHeader({
  kicker,
  title,
  description,
  score,
  actions,
}: {
  kicker: string;
  title: string;
  description: string;
  score?: number;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 border-b border-dashed border-zinc-800 pb-4">
      <div className="max-w-3xl">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-lime-400/80">{kicker}</p>
        <h2 className="mt-1 text-xl font-semibold text-zinc-50">{title}</h2>
        <p className="mt-1 text-sm text-zinc-400">{description}</p>
      </div>
      <div className="flex items-center gap-3">
        {actions}
        {score !== undefined && <ScoreRing score={score} size={56} label="organ" />}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Badges & indicators                                                 */
/* ------------------------------------------------------------------ */

export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded border px-1.5 py-0.5 text-[11px] font-medium leading-none", TONE_BADGE[tone], className)}>
      {children}
    </span>
  );
}

export function StatusDot({ tone, pulse = false, className }: { tone: Tone; pulse?: boolean; className?: string }) {
  return (
    <span className={cn("relative inline-flex h-2 w-2 shrink-0", className)}>
      {pulse && <span className={cn("absolute inline-flex h-full w-full animate-ping rounded-full opacity-60", TONE_DOT[tone])} />}
      <span className={cn("relative inline-flex h-2 w-2 rounded-full", TONE_DOT[tone])} />
    </span>
  );
}

export function ScoreRing({ score, size = 64, label, strokeWidth = 5 }: { score: number; size?: number; label?: string; strokeWidth?: number }) {
  const tone = scoreTone(score);
  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - Math.max(0, Math.min(100, score)) / 100);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`${label ?? "score"} ${score} out of 100`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#27272a" strokeWidth={strokeWidth} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={TONE_STROKE[tone]}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset 600ms ease, stroke 300ms ease" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={cn("font-mono font-semibold tabular-nums", TONE_TEXT[tone])} style={{ fontSize: Math.max(11, size * 0.28) }}>
          {score}
        </span>
      </div>
    </div>
  );
}

export function ProgressBar({ value, tone, className }: { value: number; tone?: Tone; className?: string }) {
  const t = tone ?? scoreTone(value);
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-zinc-800", className)}>
      <div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: TONE_STROKE[t] }} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Controls                                                            */
/* ------------------------------------------------------------------ */

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

const BUTTON: Record<ButtonVariant, string> = {
  primary: "bg-lime-400 text-zinc-950 hover:bg-lime-300 border-lime-300/50",
  secondary: "bg-zinc-800 text-zinc-100 hover:bg-zinc-700 border-zinc-700",
  ghost: "bg-transparent text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100 border-transparent",
  danger: "bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 border-rose-500/30",
};

export function Button({
  variant = "secondary",
  size = "md",
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: "sm" | "md" }) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-md border font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime-400/60 disabled:cursor-not-allowed disabled:opacity-50",
        size === "sm" ? "h-7 px-2.5 text-xs" : "h-9 px-3.5 text-sm",
        BUTTON[variant],
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled,
  tone = "good",
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  tone?: Tone;
}) {
  const id = useId();
  return (
    <div className={cn("flex items-start justify-between gap-3", disabled && "opacity-50")}>
      <label htmlFor={id} className="min-w-0 cursor-pointer">
        <span className="block text-sm text-zinc-200">{label}</span>
        {description && <span className="mt-0.5 block text-xs text-zinc-500">{description}</span>}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime-400/60",
          checked ? "border-transparent" : "border-zinc-700 bg-zinc-800",
        )}
        style={checked ? { background: TONE_STROKE[tone] } : undefined}
      >
        <span className={cn("inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform", checked ? "translate-x-[18px]" : "translate-x-[3px]")} />
      </button>
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  size = "md",
}: {
  value: T;
  options: Array<{ value: T; label: ReactNode }>;
  onChange: (v: T) => void;
  size?: "sm" | "md";
}) {
  return (
    <div className="inline-flex rounded-md border border-zinc-800 bg-zinc-950 p-0.5" role="radiogroup">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded px-2.5 font-medium transition-colors",
            size === "sm" ? "py-0.5 text-[11px]" : "py-1 text-xs",
            value === o.value ? "bg-zinc-800 text-zinc-50" : "text-zinc-400 hover:text-zinc-200",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const inputClass =
  "w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-lime-400/50 focus:outline-none focus:ring-1 focus:ring-lime-400/40";

/* ------------------------------------------------------------------ */
/* Code                                                                */
/* ------------------------------------------------------------------ */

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
      {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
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

/** Lines containing a FrankenStack SECURITY marker are highlighted rose. */
export function CodeBlock({
  code,
  path,
  language,
  maxHeight = 420,
  downloadable = true,
}: {
  code: string;
  path?: string;
  language?: string;
  maxHeight?: number;
  downloadable?: boolean;
}) {
  const lines = code.replace(/\n$/, "").split("\n");
  const gutter = String(lines.length).length;
  return (
    <div className="overflow-hidden rounded-md border border-zinc-800 bg-zinc-950">
      <div className="flex items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/70 px-3 py-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex gap-1" aria-hidden>
            <span className="h-2 w-2 rounded-full bg-zinc-700" />
            <span className="h-2 w-2 rounded-full bg-zinc-700" />
            <span className="h-2 w-2 rounded-full bg-zinc-700" />
          </span>
          {path && <span className="truncate font-mono text-xs text-zinc-400">{path}</span>}
          {language && <Badge className="font-mono">{language}</Badge>}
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
      <pre className="code-scroll overflow-auto py-2 font-mono text-[12px] leading-[1.6]" style={{ maxHeight }}>
        <code>
          {lines.map((line, i) => {
            const flagged = line.includes("SECURITY:") || line.includes("WARNING: RLS DISABLED") || line.includes("flagged by FrankenStack");
            return (
              <div key={i} className={cn("flex px-3", flagged && "bg-rose-500/10")}>
                <span className="mr-4 select-none text-right text-zinc-600" style={{ minWidth: `${gutter}ch` }}>
                  {i + 1}
                </span>
                <span className={cn("whitespace-pre", flagged ? "text-rose-300" : line.trimStart().startsWith("//") || line.trimStart().startsWith("#") || line.trimStart().startsWith("--") ? "text-zinc-500" : "text-zinc-200")}>
                  {line || " "}
                </span>
              </div>
            );
          })}
        </code>
      </pre>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Modal                                                               */
/* ------------------------------------------------------------------ */

export function Modal({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <button type="button" aria-label="Close dialog" className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-lg rounded-lg border border-zinc-800 bg-zinc-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <h2 className="text-sm font-semibold text-zinc-100">{title}</h2>
          <Button size="sm" variant="ghost" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4" />
          </Button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto p-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-zinc-800 px-4 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function EmptyState({ icon, title, description }: { icon: ReactNode; title: string; description: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-zinc-800 px-6 py-10 text-center">
      <div className="text-zinc-500">{icon}</div>
      <p className="mt-2 text-sm font-medium text-zinc-200">{title}</p>
      <p className="mt-1 max-w-sm text-xs text-zinc-500">{description}</p>
    </div>
  );
}
