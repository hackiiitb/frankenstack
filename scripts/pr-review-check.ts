/** Fixture check for the PR review renderer and gate (part of npm test). */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { analyzeDirectory } from "@/lib/analyzer";
import { MARKER, filterToChanged, gateFails, renderComment, skippedChanged } from "./pr-review";

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fs-pr-"));
  fs.mkdirSync(path.join(dir, "src"), { recursive: true });
  fs.writeFileSync(path.join(dir, "package.json"), '{"name":"fixture","dependencies":{"express":"4.21.0"}}');
  fs.writeFileSync(path.join(dir, "src/changed.js"), 'const { exec } = require("child_process");\napp.get("/ping", (req, res) => exec("ping -c 1 " + req.query.host));\n');
  fs.writeFileSync(path.join(dir, "src/untouched.js"), "const x = eval(input);\n");
  const report = await analyzeDirectory(dir, { checkDependencies: false });
  const shown = filterToChanged(report.findings, ["src/changed.js"]);
  const body = renderComment(report, shown, { changedOnly: true, repoUrl: "https://github.com/o/r", sha: "abc123" });
  let failed = 0;
  const ok = (n: string, c: boolean) => { console.log(`${c ? "PASS" : "FAIL"}  pr-review: ${n}`); if (!c) failed++; };
  ok("only changed files reported", shown.length > 0 && shown.every((f) => f.location === "src/changed.js"));
  ok("comment carries the sticky marker", body.startsWith(MARKER));
  ok("findings link to the head commit and line", body.includes("https://github.com/o/r/blob/abc123/src/changed.js#L2"));
  ok("gate fails at high for command injection", gateFails(shown, "high"));
  ok("gate never fails with fail-on never", !gateFails(shown, "never"));
  ok("clean change set renders the one-line message", renderComment(report, [], { changedOnly: true }).includes("no findings in the files this PR changes"));
  ok("skipped example paths are named in the comment", renderComment(report, [], { changedOnly: true, skipped: skippedChanged(["examples/a.js", "src/x.ts"]) }).includes("`examples/a.js`"));
  fs.rmSync(dir, { recursive: true, force: true });
  process.exitCode = failed ? 1 : 0;
})();
