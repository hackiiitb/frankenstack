# Implementation Plan: Stitched Blueprint

- [x] 1. Domain model and deterministic engines
  - Define `ProjectBlueprint` and derived types in `src/types/blueprint.ts`
  - Implement synthesizer, WCAG contrast, migration simulator, security engine + auto-patcher, SHA-256 audit chain, FinOps estimator, readiness scorer
  - _Requirements: 2.1, 3.1, 3.2, 5.1_

- [x] 2. Code generators and zip export
  - Generate API routes + Zod, SQL DDL + RLS, Dockerfile, CI, Terraform, README, architecture spec
  - Single file list in `src/lib/fileTree.ts` shared by code panels and the zip
  - _Requirements: 6.1_

- [x] 3. Presets with deliberate flaws
  - InvoiceFlow, CareVault, SupportPilot start at NO-GO and reach GO after every organ's fixes
  - _Requirements: 4.1_

- [x] 4. BlueprintContext (the bloodstream)
  - Single `mutate()` write path, localStorage persistence, serialized audit appends, BYOK route with fallback
  - _Requirements: 1.1, 1.3, 1.4, 2.2, 2.3_

- [x] 5. Organ views
  - Design Studio, API Architect, DB Time-Traveler, Security Immune, DevOps & FinOps wired to the shared blueprint
  - Sidebar score deltas on change
  - _Requirements: 1.2, 5.2_

- [x] 6. Verification
  - [x] 6.1 Engine smoke checks and generated-file syntax checks (`npm test`)
  - [x] 6.2 Install, lint, test and build all seven exported starter variants
  - [x] 6.3 `terraform validate` and `terraform fmt -check` on five infrastructure variants
  - [x] 6.4 Headless Chrome flow NO-GO → GO, tamper detection, zip download, 390px layout
  - _Requirements: 5.2, 6.2_
