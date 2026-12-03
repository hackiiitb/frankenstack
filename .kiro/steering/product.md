---
inclusion: always
---

# Product: FrankenStack

FrankenStack stitches five developer tools onto one shared `ProjectBlueprint` (the "bloodstream"):
Design Studio, API Architect, DB Time-Traveler, Security Immune System and DevOps/FinOps Launchpad.
A change in any organ re-scores every other organ and the 0–100 Production Readiness score.

It also analyzes existing apps (a GitHub repo and/or a live URL) and returns a prioritized task
list to the user's AI agent over MCP (`/api/mcp`) or REST (`/api/v1/analyze`).

## Who it is for

- Founders and small teams shipping a SaaS without a dedicated security or platform engineer.
- Students and junior developers learning why RLS, validation and rate limits matter.
- AI coding agents that need a deterministic, explainable checklist instead of vague advice.

## Product rules

- Every engine is deterministic and runs with zero API keys. BYOK only adds optional LLM hints.
- Every finding names the exact file/line or table, explains the risk in plain English, and gives a fix.
- Every report lists what was NOT checked. Never imply a passing score means "secure".
- The website check is passive: one normal page visit, no crawling, no attack traffic.
- Scores must move when a fix is applied, in every organ that the fix affects.
