/**
 * One-click demo presets. Each starts from the deterministic synthesizer and
 * then injects realistic flaws so the Security, Database and DevOps organs have
 * something concrete to catch and fix, with visible score jumps.
 */
import type { Column, MigrationProposal, PresetId, ProjectBlueprint, Table } from "@/types/blueprint";
import { synthesizeBlueprint } from "@/lib/engines/synthesizer";
import { createProposal } from "@/lib/engines/migrationSimulator";

export interface PresetMeta {
  id: PresetId;
  name: string;
  category: string;
  tagline: string;
  prompt: string;
  /** What judges should watch for. */
  storyline: string[];
}

export const PRESETS: PresetMeta[] = [
  {
    id: "invoiceflow",
    name: "InvoiceFlow",
    category: "B2B SaaS Billing",
    tagline: "Multi-tenant invoicing, payments and subscriptions for agencies.",
    prompt: "Multi-tenant B2B invoice tracker for agencies with customers, invoices, Stripe payments and recurring subscriptions.",
    storyline: [
      "Starts at a NO-GO: RLS off on billing tables, wildcard CORS and a hardcoded Stripe key.",
      "A queued NOT NULL migration on 2.4M invoices would fail the deploy.",
      "Auto-Patch All plus the zero-downtime rewrite moves it to GO.",
    ],
  },
  {
    id: "carevault",
    name: "CareVault",
    category: "HealthTech Patient Portal",
    tagline: "HIPAA-aware patient portal for multi-clinic practices.",
    prompt: "HIPAA patient portal for clinics with patients, providers, appointments, medical records and prescriptions.",
    storyline: [
      "PHI schema: every patient table needs strict RLS.",
      "medical_records (9.2M rows) shipped with RLS disabled: a critical finding.",
      "Dropping legacy_ssn needs an expand/contract rollout.",
    ],
  },
  {
    id: "supportpilot",
    name: "SupportPilot",
    category: "Multi-Tenant AI Helpdesk",
    tagline: "Agentic helpdesk that triages tickets and drafts grounded replies.",
    prompt: "Multi-tenant AI helpdesk with tickets, messages, a knowledge base and agentic LLM triage and reply drafting.",
    storyline: [
      "Agent endpoints concatenate raw user text into prompts (prompt injection).",
      "No rate limit on LLM routes: unbounded AI spend.",
      "A volatile-default column on 18M messages would lock the table for minutes.",
    ],
  },
];

/** Fixed seed time keeps preset content identical across loads. */
const PRESET_SEED_TIME = "2025-01-15T09:00:00.000Z";

function mapTable(bp: ProjectBlueprint, name: string, fn: (t: Table) => Table): ProjectBlueprint {
  return { ...bp, tables: bp.tables.map((t) => (t.name === name ? fn(t) : t)) };
}

function addColumn(bp: ProjectBlueprint, table: string, column: Column): ProjectBlueprint {
  return mapTable(bp, table, (t) => {
    if (t.columns.some((c) => c.name === column.name)) return t;
    const at = t.columns.findIndex((c) => c.name === "created_at");
    const columns = [...t.columns];
    columns.splice(at >= 0 ? at : columns.length, 0, column);
    return { ...t, columns };
  });
}

function setRls(bp: ProjectBlueprint, tables: string[], enabled: boolean): ProjectBlueprint {
  return { ...bp, tables: bp.tables.map((t) => (tables.includes(t.name) ? { ...t, rlsEnabled: enabled } : t)) };
}

function patchResources(bp: ProjectBlueprint, match: (id: string) => boolean, patch: Partial<ProjectBlueprint["api"]["resources"][number]>): ProjectBlueprint {
  return { ...bp, api: { ...bp.api, resources: bp.api.resources.map((r) => (match(r.id) ? { ...r, ...patch } : r)) } };
}

function hardcode(bp: ProjectBlueprint, key: string): ProjectBlueprint {
  return { ...bp, env: bp.env.map((e) => (e.key === key ? { ...e, hardcoded: true } : e)) };
}

function queue(bp: ProjectBlueprint, ...proposals: MigrationProposal[]): ProjectBlueprint {
  return { ...bp, migrations: [...bp.migrations, ...proposals] };
}

function invoiceFlow(): ProjectBlueprint {
  const meta = PRESETS[0] as PresetMeta;
  let bp = synthesizeBlueprint({
    prompt: meta.prompt,
    name: meta.name,
    stack: { framework: "nextjs", database: "postgresql", docker: true, aws: true },
    multiTenant: true,
    entities: ["customers", "invoices", "payments", "subscriptions"],
    ai: false,
    presetId: "invoiceflow",
    now: PRESET_SEED_TIME,
  });
  bp = { ...bp, tagline: meta.tagline, appUrl: "https://app.invoiceflow.dev" };
  bp = addColumn(bp, "customers", { name: "legacy_fax", type: "text", nullable: true });
  bp = setRls(bp, ["customers", "invoices", "payments"], false);
  bp = patchResources(bp, (id) => id === "crud:payments", { authMutations: false, description: "Stripe webhook receiver (shipped without auth)." });
  bp = patchResources(bp, (id) => id === "crud:invoices", { zodValidation: false });
  bp = hardcode(bp, "STRIPE_SECRET_KEY");
  bp = {
    ...bp,
    api: { ...bp.api, settings: { ...bp.api.settings, corsOrigins: ["*"], rbac: false } },
    design: { ...bp.design, primary: "#4f46e5", accent: "#10b981", muted: "#5b6578", fontPairing: "inter-jetbrains", radius: 8 },
    devops: { ...bp.devops, ci: { lint: true, typecheck: false, test: false, securityScan: false }, monthlyRequestsMillions: 12 },
  };
  bp = queue(
    bp,
    createProposal({ kind: "add_column_not_null_no_default", table: "invoices", column: "tax_region", columnType: "text" }, PRESET_SEED_TIME),
    createProposal({ kind: "drop_column", table: "customers", column: "legacy_fax" }, PRESET_SEED_TIME),
  );
  return bp;
}

function careVault(): ProjectBlueprint {
  const meta = PRESETS[1] as PresetMeta;
  let bp = synthesizeBlueprint({
    prompt: meta.prompt,
    name: meta.name,
    stack: { framework: "nextjs", database: "supabase", docker: true, aws: true },
    multiTenant: true,
    entities: ["patients", "providers", "appointments", "medical_records", "prescriptions"],
    ai: false,
    presetId: "carevault",
    now: PRESET_SEED_TIME,
  });
  bp = { ...bp, tagline: meta.tagline, appUrl: "https://portal.carevault.health" };
  bp = addColumn(bp, "patients", { name: "legacy_ssn", type: "text", nullable: true, sensitive: true });
  // Clinic-scoped tables all ship with RLS except the largest PHI table.
  bp = setRls(
    bp,
    bp.tables.map((t) => t.name),
    true,
  );
  bp = setRls(bp, ["medical_records"], false);
  bp = patchResources(bp, (id) => id === "crud:patients" || id === "crud:medical_records", { rateLimited: true });
  bp = {
    ...bp,
    api: {
      ...bp.api,
      settings: {
        ...bp.api.settings,
        rbac: true,
        securityHeaders: { csp: false, hsts: false, frameOptions: true, contentTypeOptions: true, referrerPolicy: true },
      },
    },
    design: { ...bp.design, primary: "#14b8a6", accent: "#60a5fa", muted: "#94a3b8", fontPairing: "ibm-plex", radius: 10 },
    devops: { ...bp.devops, dockerNonRoot: true, budgetAlarm: true, monthlyRequestsMillions: 4 },
  };
  bp = queue(
    bp,
    createProposal({ kind: "drop_column", table: "patients", column: "legacy_ssn" }, PRESET_SEED_TIME),
    {
      ...createProposal({ kind: "create_index_concurrently", table: "appointments", column: "starts_at" }, PRESET_SEED_TIME),
      indexColumns: ["provider_id", "starts_at"],
      label: "Add concurrent index: appointments(provider_id, starts_at)",
    },
  );
  return bp;
}

function supportPilot(): ProjectBlueprint {
  const meta = PRESETS[2] as PresetMeta;
  let bp = synthesizeBlueprint({
    prompt: meta.prompt,
    name: meta.name,
    stack: { framework: "nextjs", database: "postgresql", docker: true, aws: true },
    multiTenant: true,
    entities: ["tickets", "messages", "knowledge_articles", "ai_agents"],
    ai: true,
    presetId: "supportpilot",
    now: PRESET_SEED_TIME,
  });
  bp = { ...bp, tagline: meta.tagline, appUrl: "https://desk.supportpilot.ai" };
  bp = setRls(bp, ["messages", "ai_agents"], false);
  bp = patchResources(bp, (id) => id === "agent:triage", { authMutations: false, zodValidation: false, description: "Public widget endpoint that triages incoming chats." });
  bp = hardcode(bp, "OPENAI_API_KEY");
  bp = {
    ...bp,
    api: { ...bp.api, settings: { ...bp.api.settings, corsOrigins: ["*"] } },
    design: { ...bp.design, primary: "#8b5cf6", accent: "#f59e0b", muted: "#8a93a6", fontPairing: "space-grotesk-inter", radius: 12 },
    devops: { ...bp.devops, instanceSize: "medium", monthlyRequestsMillions: 30, monthlyBudgetUsd: 450 },
  };
  bp = queue(
    bp,
    createProposal({ kind: "add_column_volatile_default", table: "messages", column: "embedding_id", columnType: "uuid", defaultValue: "gen_random_uuid()" }, PRESET_SEED_TIME),
    createProposal({ kind: "change_column_type", table: "tickets", column: "priority", columnType: "integer" }, PRESET_SEED_TIME),
  );
  return bp;
}

const BUILDERS: Record<PresetId, () => ProjectBlueprint> = {
  invoiceflow: invoiceFlow,
  carevault: careVault,
  supportpilot: supportPilot,
};

/** Builds a fresh preset blueprint. `now` stamps createdAt/updatedAt only. */
export function buildPreset(id: PresetId, now: string = new Date().toISOString()): ProjectBlueprint {
  const bp = BUILDERS[id]();
  return { ...bp, createdAt: now, updatedAt: now, revision: 1 };
}

export function getPresetMeta(id: PresetId): PresetMeta {
  const meta = PRESETS.find((p) => p.id === id);
  if (!meta) throw new Error(`Unknown preset: ${id}`);
  return meta;
}
