/**
 * WCAG 2.1 contrast engine.
 *
 * Implements relative luminance (WCAG 2.1 §1.4.3 definition, sRGB with the
 * 0.03928 threshold) and contrast ratio (L1 + 0.05) / (L2 + 0.05).
 */
import type { ColorTokenKey, DesignTokens, FontPairing } from "@/types/blueprint";
import { round } from "@/lib/utils";

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export interface Hsl {
  h: number;
  s: number;
  l: number;
}

const HEX_RE = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Returns `#rrggbb` in lowercase, or null when the input is not a hex color. */
export function normalizeHex(input: string): string | null {
  const match = HEX_RE.exec(input.trim());
  if (!match || !match[1]) return null;
  let hex = match[1].toLowerCase();
  if (hex.length === 3) {
    hex = hex
      .split("")
      .map((c) => c + c)
      .join("");
  }
  return `#${hex}`;
}

export function isValidHex(input: string): boolean {
  return normalizeHex(input) !== null;
}

export function hexToRgb(hex: string): Rgb {
  const normalized = normalizeHex(hex) ?? "#000000";
  const n = Number.parseInt(normalized.slice(1), 16);
  return { r: (n >> 16) & 0xff, g: (n >> 8) & 0xff, b: n & 0xff };
}

export function rgbToHex({ r, g, b }: Rgb): string {
  const part = (v: number) =>
    Math.round(Math.min(255, Math.max(0, v)))
      .toString(16)
      .padStart(2, "0");
  return `#${part(r)}${part(g)}${part(b)}`;
}

function channelToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(color: string | Rgb): number {
  const { r, g, b } = typeof color === "string" ? hexToRgb(color) : color;
  return 0.2126 * channelToLinear(r) + 0.7152 * channelToLinear(g) + 0.0722 * channelToLinear(b);
}

export function contrastRatio(foreground: string, background: string): number {
  const l1 = relativeLuminance(foreground);
  const l2 = relativeLuminance(background);
  const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

export interface ContrastGrade {
  ratio: number;
  /** 4.5:1 normal text (SC 1.4.3). */
  aaNormal: boolean;
  /** 3:1 large text (SC 1.4.3). */
  aaLarge: boolean;
  /** 7:1 normal text (SC 1.4.6). */
  aaaNormal: boolean;
  /** 4.5:1 large text (SC 1.4.6). */
  aaaLarge: boolean;
  /** 3:1 non-text UI components (SC 1.4.11). */
  nonText: boolean;
}

export function gradeContrast(foreground: string, background: string): ContrastGrade {
  const ratio = contrastRatio(foreground, background);
  return {
    ratio: round(ratio, 2),
    aaNormal: ratio >= 4.5,
    aaLarge: ratio >= 3,
    aaaNormal: ratio >= 7,
    aaaLarge: ratio >= 4.5,
    nonText: ratio >= 3,
  };
}

/** Picks white or near-black text, whichever contrasts more with `background`. */
export function bestOnColor(background: string): string {
  const white = "#ffffff";
  const ink = "#0a0a0a";
  return contrastRatio(white, background) >= contrastRatio(ink, background) ? white : ink;
}

export function rgbToHsl({ r, g, b }: Rgb): Hsl {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h /= 6;
  }
  return { h: h * 360, s: s * 100, l: l * 100 };
}

export function hslToRgb({ h, s, l }: Hsl): Rgb {
  const hn = (((h % 360) + 360) % 360) / 360;
  const sn = Math.min(100, Math.max(0, s)) / 100;
  const ln = Math.min(100, Math.max(0, l)) / 100;
  if (sn === 0) {
    const v = ln * 255;
    return { r: v, g: v, b: v };
  }
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  const hue = (t: number) => {
    let tn = t;
    if (tn < 0) tn += 1;
    if (tn > 1) tn -= 1;
    if (tn < 1 / 6) return p + (q - p) * 6 * tn;
    if (tn < 1 / 2) return q;
    if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
    return p;
  };
  return { r: hue(hn + 1 / 3) * 255, g: hue(hn) * 255, b: hue(hn - 1 / 3) * 255 };
}

/**
 * Shifts the lightness of `foreground` (keeping hue and saturation) until it
 * reaches `target` contrast against `background`. Moves toward white on dark
 * backgrounds and toward black on light backgrounds.
 */
export function adjustForContrast(foreground: string, background: string, target = 4.5): string {
  const fg = normalizeHex(foreground) ?? "#000000";
  if (contrastRatio(fg, background) >= target) return fg;
  const hsl = rgbToHsl(hexToRgb(fg));
  const lighten = relativeLuminance(background) < 0.5;
  for (let step = 1; step <= 100; step++) {
    const l = lighten ? hsl.l + step : hsl.l - step;
    if (l < 0 || l > 100) break;
    const candidate = rgbToHex(hslToRgb({ ...hsl, l }));
    if (contrastRatio(candidate, background) >= target) return candidate;
  }
  return lighten ? "#ffffff" : "#000000";
}

export type ContrastKind = "text" | "large-text" | "ui";

export interface ContrastPairCheck {
  id: string;
  label: string;
  description: string;
  foreground: string;
  background: string;
  /** Token that the auto-fix adjusts. `null` means the pair is derived and always passes. */
  fixToken: ColorTokenKey | null;
  kind: ContrastKind;
  required: number;
  ratio: number;
  passed: boolean;
  grade: ContrastGrade;
  weight: number;
}

function pair(
  id: string,
  label: string,
  description: string,
  foreground: string,
  background: string,
  fixToken: ColorTokenKey | null,
  kind: ContrastKind,
  weight: number,
): ContrastPairCheck {
  const grade = gradeContrast(foreground, background);
  const required = kind === "text" ? 4.5 : 3;
  return {
    id,
    label,
    description,
    foreground,
    background,
    fixToken,
    kind,
    required,
    ratio: grade.ratio,
    passed: grade.ratio >= required,
    grade,
    weight,
  };
}

/** The contrast pairs a SaaS dashboard actually renders with these tokens. */
export function evaluateDesignContrast(tokens: DesignTokens): ContrastPairCheck[] {
  const onPrimary = bestOnColor(tokens.primary);
  return [
    pair("body-surface", "Body text on surface", "Foreground copy on the page background (SC 1.4.3).", tokens.foreground, tokens.surface, "foreground", "text", 30),
    pair("body-card", "Body text on cards", "Foreground copy inside cards and panels (SC 1.4.3).", tokens.foreground, tokens.surfaceAlt, "foreground", "text", 15),
    pair("muted-surface", "Muted text on surface", "Secondary labels, timestamps and helper text (SC 1.4.3).", tokens.muted, tokens.surface, "muted", "text", 20),
    pair("primary-link", "Primary as link text", "Links and active nav items drawn in the primary color (SC 1.4.3).", tokens.primary, tokens.surface, "primary", "text", 15),
    pair("button-label", "Primary button label", "Auto-selected label color on primary buttons (SC 1.4.3).", onPrimary, tokens.primary, null, "text", 10),
    pair("accent-ui", "Accent UI on surface", "Focus rings, badges and chart strokes (SC 1.4.11, 3:1).", tokens.accent, tokens.surface, "accent", "ui", 10),
  ];
}

/** Returns tokens with every failing adjustable pair pushed to its required ratio. */
export function autoFixContrast(tokens: DesignTokens): DesignTokens {
  let next: DesignTokens = { ...tokens };
  // Fix against the harder background first so one adjustment satisfies both pairs.
  for (const check of evaluateDesignContrast(next)) {
    if (check.passed || !check.fixToken) continue;
    const backgrounds =
      check.fixToken === "foreground" ? [next.surface, next.surfaceAlt] : [check.background];
    let color = next[check.fixToken];
    for (const bg of backgrounds) {
      color = adjustForContrast(color, bg, check.required + 0.05);
    }
    next = { ...next, [check.fixToken]: color };
  }
  return next;
}

/** 0..100 weighted share of passing pairs. */
export function designContrastScore(tokens: DesignTokens): number {
  const checks = evaluateDesignContrast(tokens);
  const total = checks.reduce((sum, c) => sum + c.weight, 0);
  const passed = checks.reduce((sum, c) => sum + (c.passed ? c.weight : 0), 0);
  return total === 0 ? 100 : Math.round((passed / total) * 100);
}

export interface FontPairingSpec {
  id: FontPairing;
  label: string;
  display: string;
  body: string;
  mono: string;
  googleFamilies: string[];
}

export const FONT_PAIRINGS: Record<FontPairing, FontPairingSpec> = {
  "inter-jetbrains": {
    id: "inter-jetbrains",
    label: "Inter + JetBrains Mono",
    display: "Inter",
    body: "Inter",
    mono: "JetBrains Mono",
    googleFamilies: ["Inter:wght@400;500;600;700", "JetBrains+Mono:wght@400;500"],
  },
  "space-grotesk-inter": {
    id: "space-grotesk-inter",
    label: "Space Grotesk + Inter",
    display: "Space Grotesk",
    body: "Inter",
    mono: "JetBrains Mono",
    googleFamilies: ["Space+Grotesk:wght@500;600;700", "Inter:wght@400;500;600", "JetBrains+Mono:wght@400;500"],
  },
  "ibm-plex": {
    id: "ibm-plex",
    label: "IBM Plex Sans + Plex Mono",
    display: "IBM Plex Sans",
    body: "IBM Plex Sans",
    mono: "IBM Plex Mono",
    googleFamilies: ["IBM+Plex+Sans:wght@400;500;600;700", "IBM+Plex+Mono:wght@400;500"],
  },
  "manrope-fira": {
    id: "manrope-fira",
    label: "Manrope + Fira Code",
    display: "Manrope",
    body: "Manrope",
    mono: "Fira Code",
    googleFamilies: ["Manrope:wght@400;500;600;700;800", "Fira+Code:wght@400;500"],
  },
  "fraunces-inter": {
    id: "fraunces-inter",
    label: "Fraunces + Inter",
    display: "Fraunces",
    body: "Inter",
    mono: "JetBrains Mono",
    googleFamilies: ["Fraunces:opsz,wght@9..144,600;9..144,700", "Inter:wght@400;500;600", "JetBrains+Mono:wght@400;500"],
  },
};

const SANS_FALLBACK = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const SERIF_FALLBACK = 'ui-serif, Georgia, Cambria, "Times New Roman", serif';
const MONO_FALLBACK = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

export function fontStack(family: string, kind: "sans" | "mono"): string {
  const fallback = kind === "mono" ? MONO_FALLBACK : family === "Fraunces" ? SERIF_FALLBACK : SANS_FALLBACK;
  return `"${family}", ${fallback}`;
}

/** Hex color mixed toward white (amount > 0) or black (amount < 0), -1..1. */
export function shade(hex: string, amount: number): string {
  const { r, g, b } = hexToRgb(hex);
  const t = amount >= 0 ? 255 : 0;
  const p = Math.min(1, Math.abs(amount));
  return rgbToHex({ r: r + (t - r) * p, g: g + (t - g) * p, b: b + (t - b) * p });
}

/** `#rrggbb` → `r g b` channel triplet for CSS `rgb(var(--x) / <alpha>)` usage. */
export function hexToChannels(hex: string): string {
  const { r, g, b } = hexToRgb(hex);
  return `${r} ${g} ${b}`;
}
