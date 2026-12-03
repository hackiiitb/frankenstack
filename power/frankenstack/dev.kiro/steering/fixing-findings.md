# Working through a FrankenStack report

1. Fix critical, then high, then medium. Re-run the same tool afterwards and confirm the count dropped.
2. Open every location before editing. Findings with `confidence: low` are leads: if the code already
   handles the case (for example auth in app-level middleware), say so and move on.
3. Keep fixes minimal and in the project's existing style. Run the project's lint, typecheck and tests
   after each group of fixes.
4. Leaked credentials: remove them from code, move them to environment variables, and tell the user
   to rotate the value. Never print a secret.
5. For a confirmed false positive, add `// frankenstack-ignore <rule-id>: <reason>` on the line above,
   so the next report lists it as suppressed instead of open.
6. A clean report is not a security guarantee. Repeat the report's "Not checked" list to the user.
