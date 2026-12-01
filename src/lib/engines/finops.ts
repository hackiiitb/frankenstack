/**
 * FinOps cost estimator and idle-resource guard.
 *
 * Uses published on-demand list prices (us-east-1, Linux, early 2025) with a
 * per-region multiplier. Figures are planning estimates, not quotes.
 */
import type { AwsRegion, DbInstanceClass, DevOpsConfig, InstanceSize, ProjectBlueprint } from "@/types/blueprint";
import { round } from "@/lib/utils";
import { estimateRowBytes } from "@/lib/engines/migrationSimulator";

export const HOURS_PER_MONTH = 730;
const SECONDS_PER_MONTH = 30 * 24 * 3600;
const WEEKS_PER_MONTH = 4.345;

export const REGION_MULTIPLIER: Record<AwsRegion, number> = {
  "us-east-1": 1,
  "us-west-2": 1,
  "eu-west-1": 1.08,
  "eu-central-1": 1.14,
  "ap-south-1": 1.06,
  "ap-southeast-1": 1.15,
};

export const REGION_LABELS: Record<AwsRegion, string> = {
  "us-east-1": "US East (N. Virginia)",
  "us-west-2": "US West (Oregon)",
  "eu-west-1": "EU (Ireland)",
  "eu-central-1": "EU (Frankfurt)",
  "ap-south-1": "Asia Pacific (Mumbai)",
  "ap-southeast-1": "Asia Pacific (Singapore)",
};

const FARGATE_VCPU_HOUR = 0.04048;
const FARGATE_GB_HOUR = 0.004445;

export const SIZE_SPECS: Record<InstanceSize, { vcpu: number; memoryGb: number; ec2Type: string; ec2Hourly: number; rpsCapacity: number }> = {
  small: { vcpu: 0.5, memoryGb: 1, ec2Type: "t4g.small", ec2Hourly: 0.0168, rpsCapacity: 40 },
  medium: { vcpu: 1, memoryGb: 2, ec2Type: "t4g.medium", ec2Hourly: 0.0336, rpsCapacity: 110 },
  large: { vcpu: 2, memoryGb: 4, ec2Type: "t4g.large", ec2Hourly: 0.0672, rpsCapacity: 260 },
};

export const DB_HOURLY: Record<DbInstanceClass, number> = {
  "db.t4g.micro": 0.016,
  "db.t4g.small": 0.032,
  "db.t4g.medium": 0.065,
  "db.r6g.large": 0.225,
};

const RDS_GP3_GB_MONTH = 0.115;
const BACKUP_GB_MONTH = 0.095;
const ALB_HOUR = 0.0225;
const ALB_LCU_HOUR = 0.008;
const EGRESS_GB = 0.09;
const LOG_INGEST_GB = 0.5;
const CLOUDWATCH_BASE = 3;
const AVG_RESPONSE_KB = 24;

/* Vercel + managed Postgres (Pro plan list prices). */
const VERCEL_PRO_SEAT = 20;
const VERCEL_INCLUDED_GB_HOURS = 1000;
const VERCEL_GB_HOUR = 0.18;
const VERCEL_INCLUDED_EGRESS_GB = 1000;
const VERCEL_EGRESS_GB = 0.15;
const MANAGED_PG_MONTHLY: Record<DbInstanceClass, number> = {
  "db.t4g.micro": 25,
  "db.t4g.small": 35,
  "db.t4g.medium": 85,
  "db.r6g.large": 235,
};

export type CostCategory = "compute" | "database" | "network" | "storage" | "observability" | "platform";

export interface CostLineItem {
  id: string;
  label: string;
  detail: string;
  monthlyUsd: number;
  category: CostCategory;
  environment: "production" | "staging";
}

export interface FinOpsEstimate {
  target: "aws" | "vercel";
  monthlyRequestsMillions: number;
  avgRps: number;
  peakRps: number;
  computeUnits: number;
  storageGb: number;
  egressGb: number;
  lineItems: CostLineItem[];
  productionMonthly: number;
  stagingAlwaysOnMonthly: number;
  stagingGuardedMonthly: number;
  /** Monthly spend on staging hours nobody uses (always-on minus guarded). */
  idleWasteMonthly: number;
  /** Savings actually realized: equals idleWasteMonthly when the guard is on, else 0. */
  idleSavingsMonthly: number;
  totalMonthly: number;
  budgetUsd: number;
  budgetUtilization: number;
  overBudget: boolean;
  stagingActiveHoursMonthly: number;
  recommendations: string[];
}

export function trafficProfile(monthlyRequestsMillions: number) {
  const avgRps = (Math.max(0, monthlyRequestsMillions) * 1_000_000) / SECONDS_PER_MONTH;
  return { avgRps: round(avgRps, 2), peakRps: round(avgRps * 4, 1) };
}

export function estimateStorageGb(bp: ProjectBlueprint): number {
  const bytes = bp.tables.reduce((sum, t) => sum + t.estimatedRows * estimateRowBytes(t), 0);
  // 1.25x heap overhead, 1.6x for indexes and WAL headroom, minimum 20 GB volume.
  return Math.max(20, Math.ceil((bytes * 1.25 * 1.6) / 1024 ** 3));
}

function item(
  id: string,
  label: string,
  detail: string,
  monthlyUsd: number,
  category: CostCategory,
  environment: CostLineItem["environment"],
  multiplier: number,
): CostLineItem {
  return { id, label, detail, monthlyUsd: round(monthlyUsd * multiplier, 2), category, environment };
}

function computeHourly(cfg: DevOpsConfig, size: InstanceSize): number {
  const spec = SIZE_SPECS[size];
  return cfg.compute === "fargate" ? spec.vcpu * FARGATE_VCPU_HOUR + spec.memoryGb * FARGATE_GB_HOUR : spec.ec2Hourly;
}

function awsItems(cfg: DevOpsConfig, peakRps: number, storageGb: number, egressGb: number, activeHours: number) {
  const m = REGION_MULTIPLIER[cfg.region];
  const spec = SIZE_SPECS[cfg.instanceSize];
  const minUnits = cfg.multiAz ? 2 : 1;
  const units = Math.max(minUnits, Math.ceil(peakRps / spec.rpsCapacity));
  const computeLabel = cfg.compute === "fargate" ? `Fargate ${spec.vcpu} vCPU / ${spec.memoryGb} GB` : `EC2 ${spec.ec2Type}`;
  const dbHourly = DB_HOURLY[cfg.dbInstance] * (cfg.multiAz ? 2 : 1);
  const logsGb = Math.max(1, egressGb * 0.05);

  const prod: CostLineItem[] = [
    item("prod-compute", "App compute", `${units} × ${computeLabel}, 730 h`, units * computeHourly(cfg, cfg.instanceSize) * HOURS_PER_MONTH, "compute", "production", m),
    item("prod-db", "RDS PostgreSQL", `${cfg.dbInstance}${cfg.multiAz ? " Multi-AZ" : ""}, 730 h`, dbHourly * HOURS_PER_MONTH, "database", "production", m),
    item("prod-storage", "RDS gp3 storage", `${storageGb} GB${cfg.multiAz ? " × 2 (Multi-AZ)" : ""}`, storageGb * RDS_GP3_GB_MONTH * (cfg.multiAz ? 2 : 1), "storage", "production", m),
    item("prod-backup", "Automated backups", cfg.backupsEnabled ? `${cfg.backupRetentionDays}-day retention beyond free tier` : "Disabled", cfg.backupsEnabled ? storageGb * BACKUP_GB_MONTH * Math.max(0, cfg.backupRetentionDays / 7 - 1) : 0, "storage", "production", m),
    item("prod-alb", "Application Load Balancer", "1 ALB + LCUs", ALB_HOUR * HOURS_PER_MONTH + Math.max(1, peakRps / 25) * ALB_LCU_HOUR * HOURS_PER_MONTH * 0.4, "network", "production", m),
    item("prod-egress", "Data transfer out", `${round(egressGb, 0)} GB`, egressGb * EGRESS_GB, "network", "production", 1),
    item("prod-obs", "CloudWatch logs + metrics", `${round(logsGb, 1)} GB logs`, CLOUDWATCH_BASE + logsGb * LOG_INGEST_GB, "observability", "production", m),
  ];

  const stagingCompute = computeHourly(cfg, "small");
  const stagingDb = DB_HOURLY["db.t4g.micro"];
  const stagingFixed = 20 * RDS_GP3_GB_MONTH + ALB_HOUR * HOURS_PER_MONTH;
  const alwaysOn = (stagingCompute + stagingDb) * HOURS_PER_MONTH * m + stagingFixed * m;
  const guarded = (stagingCompute + stagingDb) * activeHours * m + stagingFixed * m;
  return { prod, units, alwaysOn, guarded };
}

function vercelItems(cfg: DevOpsConfig, monthlyRequestsMillions: number, egressGb: number, activeHours: number) {
  // 1 GB functions at ~120 ms average duration.
  const gbHours = (monthlyRequestsMillions * 1_000_000 * 0.12) / 3600;
  const prod: CostLineItem[] = [
    item("prod-platform", "Vercel Pro", "1 seat", VERCEL_PRO_SEAT, "platform", "production", 1),
    item("prod-functions", "Serverless functions", `${round(gbHours, 0)} GB-h (${VERCEL_INCLUDED_GB_HOURS} included)`, Math.max(0, gbHours - VERCEL_INCLUDED_GB_HOURS) * VERCEL_GB_HOUR, "compute", "production", 1),
    item("prod-egress", "Fast data transfer", `${round(egressGb, 0)} GB (${VERCEL_INCLUDED_EGRESS_GB} GB included)`, Math.max(0, egressGb - VERCEL_INCLUDED_EGRESS_GB) * VERCEL_EGRESS_GB, "network", "production", 1),
    item("prod-db", "Managed PostgreSQL", `${cfg.dbInstance}-equivalent compute${cfg.multiAz ? " + HA replica" : ""}`, MANAGED_PG_MONTHLY[cfg.dbInstance] * (cfg.multiAz ? 2 : 1), "database", "production", 1),
  ];
  // Staging = preview deployments (free) + a small always-on database branch.
  const stagingDbHourly = 10 / HOURS_PER_MONTH;
  return { prod, units: 0, alwaysOn: 10, guarded: Math.max(0.5, stagingDbHourly * activeHours) };
}

export function estimateCosts(bp: ProjectBlueprint, overrides?: { monthlyRequestsMillions?: number }): FinOpsEstimate {
  const cfg = bp.devops;
  const monthlyRequestsMillions = overrides?.monthlyRequestsMillions ?? cfg.monthlyRequestsMillions;
  const { avgRps, peakRps } = trafficProfile(monthlyRequestsMillions);
  const storageGb = estimateStorageGb(bp);
  const egressGb = (monthlyRequestsMillions * 1_000_000 * AVG_RESPONSE_KB) / 1024 ** 2;
  const target = bp.stack.aws ? "aws" : "vercel";
  const activeHours = Math.min(HOURS_PER_MONTH, Math.max(0, cfg.stagingActiveHoursPerWeek) * WEEKS_PER_MONTH);

  const model = target === "aws" ? awsItems(cfg, peakRps, storageGb, egressGb, activeHours) : vercelItems(cfg, monthlyRequestsMillions, egressGb, activeHours);
  const productionMonthly = round(model.prod.reduce((s, i) => s + i.monthlyUsd, 0), 2);

  const hasStaging = cfg.stagingEnvironment;
  const stagingAlwaysOnMonthly = hasStaging ? round(model.alwaysOn, 2) : 0;
  const stagingGuardedMonthly = hasStaging ? round(model.guarded, 2) : 0;
  const idleWasteMonthly = round(stagingAlwaysOnMonthly - stagingGuardedMonthly, 2);
  const idleSavingsMonthly = cfg.idleAutoStop ? idleWasteMonthly : 0;
  const stagingMonthly = cfg.idleAutoStop ? stagingGuardedMonthly : stagingAlwaysOnMonthly;

  const lineItems = [...model.prod];
  if (hasStaging) {
    lineItems.push({
      id: "staging",
      label: "Staging environment",
      detail: cfg.idleAutoStop ? `Auto-stopped outside ${cfg.stagingActiveHoursPerWeek} h/week` : "Always on (730 h)",
      monthlyUsd: round(stagingMonthly, 2),
      category: "compute",
      environment: "staging",
    });
  }

  const totalMonthly = round(productionMonthly + stagingMonthly, 2);
  const budgetUsd = Math.max(1, cfg.monthlyBudgetUsd);
  const budgetUtilization = round(totalMonthly / budgetUsd, 3);

  const recommendations: string[] = [];
  if (!cfg.idleAutoStop && idleWasteMonthly > 1) {
    recommendations.push(`Enable the idle guard to stop staging outside working hours: saves ≈ $${Math.round(idleWasteMonthly)}/mo ($${Math.round(idleWasteMonthly * 12)}/yr).`);
  }
  if (!cfg.budgetAlarm) recommendations.push(`Add a budget alarm at $${budgetUsd}/mo so overspend pages someone before the invoice does.`);
  if (target === "aws") {
    const spec = SIZE_SPECS[cfg.instanceSize];
    if (model.units > 0 && peakRps < spec.rpsCapacity * 0.15 && cfg.instanceSize !== "small") {
      recommendations.push(`Peak load is ${peakRps} rps against ${spec.rpsCapacity} rps per ${cfg.instanceSize} task. Drop to small.`);
    }
    if (cfg.dbInstance === "db.r6g.large" && avgRps < 20) {
      recommendations.push("db.r6g.large is idle at this traffic level. db.t4g.medium covers it for ≈ 70% less.");
    }
  }
  if (totalMonthly > budgetUsd) {
    recommendations.push(`Projected spend $${Math.round(totalMonthly)} exceeds the $${budgetUsd} budget by ${Math.round((budgetUtilization - 1) * 100)}%.`);
  }

  return {
    target,
    monthlyRequestsMillions,
    avgRps,
    peakRps,
    computeUnits: model.units,
    storageGb,
    egressGb: round(egressGb, 1),
    lineItems,
    productionMonthly,
    stagingAlwaysOnMonthly,
    stagingGuardedMonthly,
    idleWasteMonthly,
    idleSavingsMonthly,
    totalMonthly,
    budgetUsd,
    budgetUtilization,
    overBudget: totalMonthly > budgetUsd,
    stagingActiveHoursMonthly: round(activeHours, 0),
    recommendations,
  };
}
