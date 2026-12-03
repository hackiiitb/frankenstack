# Requirements: FrankenStack Pull Request Review Action

## Introduction

Teams should get FrankenStack's findings where they already review code: on the pull request. A
GitHub Action runs the analyzer on the PR's checkout, comments the findings that touch changed
files, and can fail the check above a severity threshold.

## Requirement 1: Drop-in usage

**User story:** As a maintainer, I want to add FrankenStack to my repo in a few lines of YAML, so
that every pull request is reviewed without anyone remembering to run it.

1.1 THE action SHALL be usable as `uses: hackiiitb/frankenstack@main` with no required inputs.

1.2 THE action SHALL analyze the checked-out code locally on the runner; source code SHALL NOT be
sent to the hosted FrankenStack service.

1.3 THE action SHALL use the workflow's own `GITHUB_TOKEN` only to post the comment.

## Requirement 2: Findings that matter for this PR

2.1 WHEN the workflow runs on a pull request THE action SHALL by default report only findings located
in files the PR changed, plus repository-level findings the PR introduced (for example a new
committed `.env` file).

2.2 WHERE `changed-only: false` is set THE action SHALL report every finding in the repository.

2.3 THE action SHALL write the agent brief to the job summary.

## Requirement 3: One comment, kept current

3.1 WHEN no FrankenStack comment exists on the PR THE action SHALL create one; WHEN one exists THE
action SHALL update it in place instead of adding a new comment.

3.2 THE comment SHALL show the counts by severity, each finding with file:line linked to the PR's
head commit, its fix, and a collapsed full agent brief that a coding agent can be pointed at.

3.3 IF there are no findings in the changed files THEN THE comment SHALL say so in one line.

## Requirement 4: Gate

4.1 WHERE `fail-on` is set to a severity THE action SHALL fail the step when any reported finding is
at or above that severity. The default is `critical`.

4.2 WHERE `fail-on: never` is set THE action SHALL never fail the step.

## Requirement 5: Dependencies

5.1 WHERE `check-dependencies: true` (default) THE action SHALL include the OSV.dev dependency check.
