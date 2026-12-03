---
inclusion: always
---

# Tech stack and conventions

- Next.js 15 App Router, React 19, TypeScript strict (`noUncheckedIndexedAccess` on), Tailwind CSS 3.
- Runtime deps are kept tiny: `jszip`, `lucide-react`, `zod`, self-hosted fonts. No ORM, no external DB.
- State lives in `src/context/BlueprintContext.tsx`. Mutate only through `mutate()` / `replaceBlueprint()`
  so every change bumps the revision, persists to localStorage and appends a SHA-256 audit entry.
- Engines in `src/lib/engines/*` are pure functions of the blueprint. Generators in
  `src/lib/generators/*` turn the blueprint into files; `src/lib/fileTree.ts` is the single file list
  for both the code panels and the zip export.
- The existing-app analyzer lives in `src/lib/analyzer/*`. All outbound HTTP goes through
  `netguard.ts` (`safeFetch`), which blocks private, loopback and cloud-metadata addresses.

## Commands

- `npm run lint`, `npm run typecheck`, `npm test` (engine + generated-file checks), `npm run build`
- `npx tsx scripts/audit.ts . --no-deps` – FrankenStack audits its own working tree
- `npx tsx scripts/benchmark.ts` – SAST benchmark against cr0hn/vulnerable-node ground truth
- `node scripts/e2e/flow.mjs` – browser flow (needs `npm start -- -p 3123` running)

## Definition of done

Lint, typecheck, `npm test` and `npm run build` pass; the self-audit shows 0 actionable findings;
browser flow passes; any new analyzer rule is checked against the benchmark for false positives.
