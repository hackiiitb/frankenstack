# Requirements: Existing-App Analyzer (MCP + REST)

## Introduction

Users with an app that is already built point FrankenStack at its GitHub repo and/or live URL. Their
AI coding agent receives prioritized findings over MCP or REST and fixes them.

## Requirement 1: Repository analysis

**User story:** As a developer, I want my agent to get a precise list of problems in my repo, so
that it can fix them without guessing.

1.1 WHEN given `owner/repo` or a GitHub URL THE SYSTEM SHALL download the repository archive once and
analyze its text files for secrets, API auth/validation, rate limiting, CORS, security headers, RLS,
injection (SQL, NoSQL, command, path traversal, SSRF, code), XSS, weak crypto, ReDoS, prototype
pollution, unsafe deserialization, LLM prompt injection, vulnerable npm packages (OSV.dev), CI and
Docker hygiene, and accessibility basics.

1.2 WHEN a finding is reported THE SYSTEM SHALL include file and line, masked evidence, a
plain-English explanation, a fix, a confidence level and a CWE/OWASP reference where one exists.

1.3 WHEN a private repo is analyzed THE SYSTEM SHALL accept a token in the `X-GitHub-Token` header and
use it only for that request.

1.4 WHEN code carries `frankenstack-ignore <rule>: <reason>` on or above a finding's line THE SYSTEM
SHALL suppress that finding and still list it in the report.

## Requirement 2: Website analysis

2.1 WHEN given a public URL THE SYSTEM SHALL make only passive requests (the page, its http:// variant,
one source map HEAD, security.txt) and check HTTPS, HSTS, CSP, framing, cookies, CORS, version leaks,
mixed content, public source maps and basic accessibility.

## Requirement 3: Agent delivery

3.1 THE SYSTEM SHALL expose `analyze_repository`, `analyze_website` and `analyze_saas` as tools on a
stateless Streamable HTTP MCP server at `/api/mcp`.

3.2 THE SYSTEM SHALL expose `POST /api/v1/analyze` returning JSON, or Markdown with
`?format=markdown`.

3.3 THE agent brief SHALL tell the agent to verify each finding before editing, treat low-confidence
items as leads, and never paste secrets.

## Requirement 4: Safety of the service itself

4.1 IF a target URL or any redirect resolves to a private, loopback, link-local, CGNAT or metadata
address THEN THE SYSTEM SHALL refuse the request, checking the resolved IP at connect time.

4.2 IF an archive entry would decompress past the per-file or total budget THEN THE SYSTEM SHALL skip
it without decompressing it fully, even when its header understates the size.

4.3 WHEN a client exceeds the per-minute request budget THE SYSTEM SHALL return 429 with
Retry-After, using a store shared by all instances when one is configured.

4.4 WHEN a request body contains unknown fields THE SYSTEM SHALL reject it with a message naming them.

4.5 WHERE `FRANKENSTACK_API_KEYS` is set THE SYSTEM SHALL require `Authorization: Bearer <key>`.

## Requirement 5: Measured accuracy

5.1 THE SYSTEM SHALL ship a reproducible benchmark against a public ground truth and publish recall,
missed findings and false positives next to established tools.
