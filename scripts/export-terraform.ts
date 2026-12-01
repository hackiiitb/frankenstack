/** Writes terraform/main.tf for each infrastructure combination so it can be validated. */
import fs from "node:fs";
import path from "node:path";
import { buildPreset } from "@/data/presets";
import { terraform } from "@/lib/generators/devopsCode";
import type { DevOpsConfig, ProjectBlueprint } from "@/types/blueprint";

const out = process.argv[2] ?? "/tmp/fs-tf";
const base = buildPreset("invoiceflow");
const variant = (patch: Partial<DevOpsConfig>): ProjectBlueprint => ({ ...base, devops: { ...base.devops, ...patch } });
const cases: Record<string, ProjectBlueprint> = {
  "fargate-flawed": base,
  "fargate-guarded": variant({ budgetAlarm: true, idleAutoStop: true, multiAz: true }),
  "ec2-guarded": variant({ compute: "ec2", budgetAlarm: true, idleAutoStop: true, instanceSize: "large" }),
  "ec2-no-staging": variant({ compute: "ec2", stagingEnvironment: false, budgetAlarm: true }),
  "carevault-supabase": { ...buildPreset("carevault"), devops: { ...buildPreset("carevault").devops, idleAutoStop: true, region: "eu-central-1" } },
};
for (const [name, bp] of Object.entries(cases)) {
  const dir = path.join(out, name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "main.tf"), terraform(bp));
  console.log(name);
}
