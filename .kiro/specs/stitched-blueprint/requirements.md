# Requirements: Stitched Blueprint (the bloodstream)

## Introduction

FrankenStack's five organs (Design, API, Database, Security, DevOps/FinOps) read and mutate one
`ProjectBlueprint`. This spec covers the shared state, the readiness score, the presets and the
zip export.

## Requirement 1: One shared blueprint

**User story:** As a builder, I want every organ to react to a change made in any other organ, so
that I can see the real impact of each decision.

1.1 WHEN any organ mutates the blueprint THE SYSTEM SHALL bump the revision, persist it to
localStorage and recompute readiness, security findings, cost, pending migrations and generated files
from that same revision.

1.2 WHEN a mutation changes an organ's score THE SYSTEM SHALL show the delta on that organ in the
sidebar and in the header readiness meter.

1.3 WHEN the page reloads THE SYSTEM SHALL restore the blueprint and audit chain from localStorage.

1.4 WHEN the user confirms Reset Sandbox THE SYSTEM SHALL clear saved state and reload the
InvoiceFlow preset.

## Requirement 2: Deterministic synthesis without keys

2.1 WHEN the user clicks Stitch Blueprint THE SYSTEM SHALL produce the same blueprint for the same
prompt and stack, with no API key configured.

2.2 IF a BYOK key is set and the LLM call fails or returns invalid JSON THEN THE SYSTEM SHALL fall
back to the deterministic synthesizer and tell the user why.

2.3 THE SYSTEM SHALL never store or log the BYOK key on the server.

## Requirement 3: Weighted readiness

3.1 THE SYSTEM SHALL compute a 0–100 score weighted Design 15%, API 20%, DB 20%, Security 30%,
DevOps/FinOps 15%.

3.2 WHEN any critical finding or downtime-risk migration exists THE SYSTEM SHALL report NO-GO and
list each blocker in plain English.

## Requirement 4: Presets that teach

4.1 THE SYSTEM SHALL ship InvoiceFlow, CareVault and SupportPilot presets that start at NO-GO with
realistic flaws, and reach GO when every organ's fixes are applied.

## Requirement 5: Tamper-evident audit log

5.1 WHEN the blueprint changes THE SYSTEM SHALL append an entry whose SHA-256 hash covers the
previous entry's hash and a digest of the blueprint (Web Crypto `crypto.subtle.digest`).

5.2 WHEN the user runs Verify Chain after Simulate Tamper THE SYSTEM SHALL identify the exact
tampered entry and mark every later entry untrusted.

## Requirement 6: Real export

6.1 WHEN the user clicks Export THE SYSTEM SHALL download `<slug>-production-starter.zip` containing
every generated file (tokens, API routes, SQL + RLS, Dockerfile, CI, Terraform, README,
`.kiro/specs/architecture.md`).

6.2 THE exported starter SHALL pass `tsc`, ESLint, its tests and `next build` for every stack variant.
