/** Small deterministic helpers shared by every engine. No randomness, no I/O. */

/** 32-bit FNV-1a hash. Deterministic across runtimes. */
export function fnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function shortHash(input: string, length = 8): string {
  return fnv1a(input).toString(16).padStart(8, "0").slice(0, length);
}

/** Deterministically pick an item from a non-empty list based on a seed string. */
export function seededPick<T>(items: readonly T[], seed: string): T {
  if (items.length === 0) throw new Error("seededPick: empty list");
  const item = items[fnv1a(seed) % items.length];
  return item as T;
}

export function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function round(value: number, decimals = 0): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

export function slugify(input: string): string {
  const slug = input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
  return slug || "project";
}

/** Coerce arbitrary text into a safe lower_snake SQL identifier. */
export function toSqlIdentifier(input: string): string {
  const id = input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/_+/g, "_")
    .slice(0, 63);
  if (!id) return "unnamed";
  return /^[0-9]/.test(id) ? `t_${id}`.slice(0, 63) : id;
}

export function words(input: string): string[] {
  return input
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
}

export function capitalize(input: string): string {
  return input.charAt(0).toUpperCase() + input.slice(1);
}

export function toPascalCase(input: string): string {
  return words(input)
    .map((w) => capitalize(w.toLowerCase()))
    .join("");
}

export function toCamelCase(input: string): string {
  const pascal = toPascalCase(input);
  return pascal.charAt(0).toLowerCase() + pascal.slice(1);
}

export function toTitle(input: string): string {
  return words(input)
    .map((w) => capitalize(w.toLowerCase()))
    .join(" ");
}

export function singularize(input: string): string {
  if (/ies$/.test(input)) return input.replace(/ies$/, "y");
  if (/(ss|x|ch|sh)es$/.test(input)) return input.replace(/es$/, "");
  if (/s$/.test(input) && !/ss$/.test(input)) return input.replace(/s$/, "");
  return input;
}

export function pluralize(input: string): string {
  if (/[^aeiou]y$/.test(input)) return input.replace(/y$/, "ies");
  if (/(s|x|ch|sh)$/.test(input)) return `${input}es`;
  return `${input}s`;
}

/** JSON.stringify with sorted object keys so equal values always hash equally. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableStringify(v === undefined ? null : v)).join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((k) => record[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(record[k])}`).join(",")}}`;
}

export function formatUsd(value: number, decimals = 0): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US").format(Math.round(value));
}

export function formatCompact(value: number): string {
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

export function unique<T>(items: readonly T[]): T[] {
  return Array.from(new Set(items));
}

/** Indent every non-empty line of a multi-line string. */
export function indent(text: string, spaces: number): string {
  const pad = " ".repeat(spaces);
  return text
    .split("\n")
    .map((line) => (line.length ? pad + line : line))
    .join("\n");
}

export function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
