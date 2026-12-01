/**
 * Tamper-evident audit log.
 *
 * Each entry stores SHA-256(canonical entry fields + previous hash), computed
 * with the Web Crypto API (`crypto.subtle.digest`). Changing any historical
 * field breaks that entry's hash; re-hashing it breaks the next entry's link.
 */
import type { AuditCategory, AuditEntry, ChainVerification, ProjectBlueprint } from "@/types/blueprint";
import { stableStringify } from "@/lib/utils";

export const GENESIS_HASH = "0".repeat(64);

function getSubtle(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Web Crypto (crypto.subtle) is unavailable. Serve the app over https:// or http://localhost.");
  }
  return subtle;
}

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await getSubtle().digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Digest of the blueprint content, ignoring bookkeeping fields that change on every save. */
export async function digestBlueprint(bp: ProjectBlueprint): Promise<string> {
  const { updatedAt: _updatedAt, revision: _revision, ...content } = bp;
  void _updatedAt;
  void _revision;
  return sha256Hex(stableStringify(content));
}

type HashableFields = Omit<AuditEntry, "hash">;

export function canonicalEntry(e: HashableFields): string {
  return [e.index, e.timestamp, e.category, e.action, e.detail, e.payloadDigest, e.prevHash].join("|");
}

export async function hashEntry(e: HashableFields): Promise<string> {
  return sha256Hex(canonicalEntry(e));
}

export interface NewAuditEvent {
  category: AuditCategory;
  action: string;
  detail: string;
}

export async function appendAuditEntry(
  chain: AuditEntry[],
  event: NewAuditEvent,
  blueprint: ProjectBlueprint,
  timestamp: string = new Date().toISOString(),
): Promise<AuditEntry[]> {
  const prev = chain[chain.length - 1];
  const fields: HashableFields = {
    index: chain.length,
    timestamp,
    category: event.category,
    action: event.action.slice(0, 120),
    detail: event.detail.slice(0, 500),
    payloadDigest: await digestBlueprint(blueprint),
    prevHash: prev ? prev.hash : GENESIS_HASH,
  };
  const entry: AuditEntry = { ...fields, hash: await hashEntry(fields) };
  return [...chain, entry];
}

export async function verifyChain(chain: AuditEntry[]): Promise<ChainVerification> {
  const results: ChainVerification["results"] = [];
  let brokenIndex: number | null = null;
  for (let i = 0; i < chain.length; i++) {
    const entry = chain[i] as AuditEntry;
    const { hash: storedHash, ...fields } = entry;
    const recomputedHash = await hashEntry(fields);
    const expectedPrev = i === 0 ? GENESIS_HASH : (chain[i - 1] as AuditEntry).hash;
    let status: ChainVerification["results"][number]["status"] = "ok";
    if (recomputedHash !== storedHash) status = "hash-mismatch";
    else if (entry.prevHash !== expectedPrev || entry.index !== i) status = "link-broken";
    if (status !== "ok" && brokenIndex === null) brokenIndex = i;
    results.push({ index: i, status, storedHash, recomputedHash });
  }
  return { valid: brokenIndex === null, checkedAt: new Date().toISOString(), brokenIndex, results };
}

/**
 * Demo helper: rewrites one historical entry's detail without re-hashing, the
 * way an attacker editing the stored log would. Picks the middle entry when no
 * index is given. Returns the chain unchanged if it has fewer than 2 entries.
 */
export function simulateTamper(chain: AuditEntry[], index?: number): { chain: AuditEntry[]; tamperedIndex: number | null } {
  if (chain.length < 2) return { chain, tamperedIndex: null };
  const target = index ?? Math.max(0, Math.floor((chain.length - 1) / 2));
  const next = chain.map((e, i) =>
    i === target ? { ...e, detail: `${e.detail} [silently edited: approved by admin]` } : e,
  );
  return { chain: next, tamperedIndex: target };
}

export function shortDigest(hash: string): string {
  return `${hash.slice(0, 8)}…${hash.slice(-6)}`;
}
