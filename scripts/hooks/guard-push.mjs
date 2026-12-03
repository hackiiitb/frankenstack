#!/usr/bin/env node
// Kiro PreToolUse hook: blocks `git push` while the self-audit has high or critical findings.
// Kiro sends the tool call as JSON on stdin. Exit 2 blocks the tool call; exit 0 lets it run.
import { execFileSync } from "node:child_process";

let raw = "";
process.stdin.on("data", (c) => (raw += c));
process.stdin.on("end", () => {
  let command = "";
  try {
    const event = JSON.parse(raw || "{}");
    const input = event.tool_input ?? event.toolInput ?? event.input ?? event.arguments ?? {};
    command = String(input.command ?? input.cmd ?? event.command ?? "");
  } catch {
    command = raw;
  }
  if (!/\bgit\s+push\b/.test(command)) process.exit(0);
  try {
    execFileSync("npx", ["tsx", "scripts/audit.ts", ".", "--no-deps", "--fail-on", "high"], { stdio: ["ignore", "pipe", "pipe"], encoding: "utf8", timeout: 120_000 });
    process.exit(0);
  } catch (e) {
    const out = String(e.stdout ?? "");
    const lines = out.split("\n").filter((l) => /^- \[ \] \*\*|^\s+`[^`]+`/.test(l)).slice(0, 12).join("\n");
    process.stderr.write(`FrankenStack blocked this push: the self-audit has high or critical findings.\n${lines}\nFix them (or add a reasoned frankenstack-ignore), then push again.\n`);
    process.exit(2);
  }
});
