# I built a security scanner with Kiro, then made Kiro pass it after every edit

*Written for the Kiroween 2026 hackathon (#KiroweenHackathon26).*

Small teams ship software without a security engineer or a platform engineer. I wanted a tool that
catches the usual launch mistakes before customers do: a database table with no row-level security,
a payment endpoint anyone can call, a migration that locks a two-million-row table, a staging
database that bills all weekend.

The result is **FrankenStack**. It has two modes.

**Build mode** stitches five tools onto one shared blueprint: a design studio with real WCAG contrast
math, an API architect that generates typed Next.js routes, a database time-traveler that dry-runs
migrations against a simulated production table, a security scanner with one-click patches and a
SHA-256 audit chain, and a DevOps/FinOps launchpad. Fix something in one tool and every other tool's
score moves.

**Analyze mode** takes an app you already built. Give it a GitHub repo or a live URL and it returns
findings with file and line, a plain-English reason and a fix. The same checks run as an MCP server,
so Kiro, Claude Code or Cursor can call them and work through the list.

Try it: https://frankenstack-phi.vercel.app · Code: https://github.com/hackiiitb/frankenstack

## How Kiro shaped the build

**Building in Kiro.** Almost all of FrankenStack was written in Kiro's agent chat, in phases: engines
first, then shared state, then each organ. I checked every phase with real runs (type checks, a
headless-browser walkthrough, building the exported starters) before moving on. The specs in
`.kiro/specs/` (EARS requirements, a design with sequence diagrams, task lists) were written after the
code to record what the system must keep doing, so the next change has something to be checked
against.

**Steering scoped by file.** The design rules (no eyebrow labels, no glyph icons, one button family)
load only when the agent edits UI files. The analyzer standards (every finding needs a fix and a
reference; never fire on your own rule table) load only for analyzer files.

**Hooks close the loop.** After every file the agent edits, a hook runs FrankenStack's own audit on
that file. Analyzer edits re-run a public benchmark, engine edits re-run the tests, and the agent
cannot finish a turn until typecheck and lint pass. I added these at the end, after doing the same
checks by hand all through the build and seeing how often they caught something.

The first time I pointed FrankenStack at its own repo it scored 85 and said NO-GO. Three of the ten
findings were false positives, and one was the scanner matching the regex in its own rule
definition. Each became a rule fix or a documented suppression, and the self-audit hook now catches that kind
of thing on the next edit.

## Stitching the two halves

The analyzer and the five tools started as two separate products. The last feature joined them: one
button reconstructs an analyzed repo as a blueprint, with its SQL tables and their real RLS state, its
route handlers with the auth and validation gaps the analyzer found, and its Docker and CI setup. The
organs then work on the real app. I built this one spec-first in Kiro: the requirements, design and
tasks were committed before any code, then one commit per task. The first real import, of an Express
app, found zero routes because I had only handled Next.js; that became a new line in the task list and
a fix in the next commit.

## On every pull request

The same analyzer ships as a GitHub Action. It runs on the CI runner, so code never leaves it, and
keeps one comment on the PR updated with line links and the agent brief. On its first real PR it said
"no findings" for a file full of bugs, because the file sat in an `examples/` folder the rules skip on
purpose. The comment now says which changed files it skipped and why.

## Measuring instead of claiming

A scanner that says "12 issues found" proves nothing. The cr0hn/vulnerable-node project publishes a
SAST ground truth: twelve seed files with one known bug each, plus two clean controls. Scored with
that project's own method:

| Tool | Found | False alarms |
| --- | --- | --- |
| FrankenStack | 12 / 12 | 0 |
| semgrep (p/default) | 10 / 12 | 1 |
| njsscan | 6 / 12 | 1 |

To be fair about it: I wrote some rules after studying those seeds, so that score is optimistic.
The honest number is the held-out one: on the same project's real shop code, which I never tuned
on, 11 of 12 documented vulnerabilities have a finding in their file.

## Things I didn't expect

- A tool that fetches user-supplied URLs is itself an attack surface. FrankenStack refuses private
  and cloud-metadata addresses and re-checks every redirect.
- A 285 KB zip can inflate to 300 MB. Repo archives are decompressed as a stream with a byte budget,
  including archives whose headers lie about their size.
- A strict Content-Security-Policy with per-request nonces works with Next.js, but every page has to
  render per request.

## What's next

Taint tracking across files, Python and Go rules, OAuth for the MCP server, and a GitHub Action that
posts the fix list on pull requests.
