# FrankenStack

Use this power to check whether an app is ready for production and to get a concrete fix list.

Tools (all read-only):

- `analyze_repository` – `{ "repo": "owner/repo" }`. Static analysis of a GitHub repo: secrets,
  unauthenticated or unvalidated API routes, rate limits, CORS, headers, Postgres/Supabase RLS,
  injection (SQL, NoSQL, command, path, SSRF, code), XSS, weak crypto, ReDoS, prototype pollution,
  unsafe deserialization, LLM prompt injection, vulnerable npm packages, CI and Docker hygiene.
- `analyze_website` – `{ "url": "https://app.example.com" }`. One passive page visit: HTTPS, HSTS,
  CSP, framing, cookies, CORS, version leaks, mixed content, source maps, accessibility basics.
- `analyze_saas` – both at once.

Private repositories need the user's read-only GitHub token in an `X-GitHub-Token` header; ask the
user to add it to their MCP config rather than pasting it into chat.
