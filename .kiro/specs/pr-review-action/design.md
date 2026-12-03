# Design: Pull Request Review Action

## Shape

A composite action at the repository root (`action.yml`), so `uses: hackiiitb/frankenstack@main`
works without a separate repo or a published container.

```mermaid
sequenceDiagram
  participant GH as GitHub Actions runner
  participant A as action.yml (composite)
  participant S as scripts/pr-review.ts
  participant API as GitHub REST (GITHUB_TOKEN)
  GH->>A: pull_request event, workspace checked out
  A->>A: setup-node, npm ci in $GITHUB_ACTION_PATH
  A->>A: git diff --name-only base...head > changed.txt
  A->>S: tsx pr-review.ts --dir $GITHUB_WORKSPACE --changed changed.txt
  S->>S: analyzeDirectory() (local, no upload)
  S->>S: filter to changed files, render comment + summary
  S->>API: find comment with <!-- frankenstack-review --> marker, PATCH or POST
  S-->>GH: exit 1 when a finding meets fail-on
```

## Inputs

| Input | Default | Meaning |
| --- | --- | --- |
| `changed-only` | `true` | Report only findings in files the PR changed |
| `fail-on` | `critical` | `critical`, `high`, `medium`, `low` or `never` |
| `check-dependencies` | `true` | Include the OSV.dev lookup |
| `comment` | `true` | Post or update the sticky PR comment |
| `github-token` | `${{ github.token }}` | Token used only for the comment |

## Comment format

```
<!-- frankenstack-review -->
### FrankenStack review · 2 high · 1 medium
| Severity | Where | Finding | Fix |
...
<details><summary>Agent brief</summary> ...markdown... </details>
```

Repository-level findings (location `(repository)` or a path not in the tree) are included under
`changed-only` only when they relate to a changed file's kind (for example a committed `.env*`).

## Error handling

- Not a pull request event: still runs, writes the summary, skips the comment.
- Comment API errors (forked PRs have a read-only token): logged as a warning, never fail the check.

## Testing strategy

- `scripts/pr-review.ts --dry-run` renders the comment for a local checkout; checked in `npm test`
  against a fixture repo with a planted finding.
- A real pull request on this repository that adds a vulnerable example file must receive the
  comment and a failing check at `fail-on: high`.
