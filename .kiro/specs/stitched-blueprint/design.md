# Design: Stitched Blueprint

## Architecture

```mermaid
flowchart LR
  UI[Organ views] -->|mutate()| Ctx[BlueprintContext]
  Ctx -->|persist| LS[(localStorage)]
  Ctx -->|append| Audit[SHA-256 audit chain]
  Ctx -->|useMemo per revision| Derived
  subgraph Derived[Derived, never stored]
    R[readiness.ts] --- S[securityEngine.ts] --- M[migrationSimulator.ts] --- F[finops.ts] --- G[fileTree.ts]
  end
  G --> Zip[zipExporter.ts]
```

- `ProjectBlueprint` (`src/types/blueprint.ts`) is the only state. Scores, findings, costs and files
  are pure functions of it, so they can never drift apart.
- `mutate(updater, event)` is the single write path. It bumps `revision`, writes localStorage and
  queues an audit append. Appends are serialized through a promise chain so fast clicks cannot fork
  the hash chain.

## Data flow for one fix

1. Security organ calls `patchFinding(id)` → `applySecurityPatch(bp, finding)` returns a new blueprint.
2. `mutate()` commits it; every `useMemo` keyed on `blueprint` recomputes.
3. The sidebar compares previous and current category scores and flashes the changed organs (the
   "suture" signature move in DESIGN.md).

## Interfaces

- Engines: `scanBlueprint`, `applySecurityPatch`, `simulateMigration`, `estimateCosts`,
  `computeReadiness`, `evaluateDesignContrast`, `appendAuditEntry`, `verifyChain`.
- Generators: `apiFiles`, `sqlFiles`, `devopsFiles`, `docsFiles`, `designFiles` → `GeneratedFile[]`.

## Error handling

- Corrupt or old localStorage data fails the `isBlueprint` guard and the sandbox reloads the default
  preset instead of crashing.
- `app/error.tsx` and `app/global-error.tsx` keep the saved blueprint and offer a retry.

## Testing strategy

- `scripts/smoke.ts`: determinism, WCAG reference values, presets NO-GO → GO, zip contents, tamper
  detection at the exact index.
- `scripts/syntax.ts`: every generated starter file parses across five stack variants.
- `scripts/export-starters.ts`: writes the starters to disk so each can be installed and built.
- `scripts/e2e/flow.mjs`: headless Chrome walks every organ from NO-GO to GO and downloads the zip.
