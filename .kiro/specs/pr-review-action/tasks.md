# Implementation Plan: Pull Request Review Action

- [x] 1. Review renderer
  - `scripts/pr-review.ts`: analyze a directory, filter to changed files, render comment and summary, compute the gate
  - `--dry-run` prints the comment; fixture check in `npm test`
  - _Requirements: 2.1, 2.2, 2.3, 3.2, 3.3, 4.1, 4.2, 5.1_

- [ ] 2. Sticky comment
  - Find the marker comment through the GitHub REST API and update it, else create it; warn on permission errors
  - _Requirements: 1.3, 3.1_

- [ ] 3. Composite action
  - `action.yml` with inputs, node setup, dependency install in the action path, changed-file list, gate exit code
  - _Requirements: 1.1, 1.2_

- [ ] 4. Real pull request
  - Workflow on this repo; a PR adding a vulnerable example receives the comment and fails at `fail-on: high`
  - README usage section
  - _Requirements: 1.1, 3.1, 4.1_
