# NAP

Requirements: docs/requirements.md. Read docs/progress.md first: its "Next"
section says what this session does.
Follow docs/architecture.md and docs/conventions.md once they exist.

## Every session

- Plan first, and plan only what "Next" names. If it is too big for one
  session, propose a split instead.
- Work on a new branch, never on `main`.
- Before stopping:
  - Run `npm run lint`, `npm run format:check`, `npm test`, and
    `npm run licenses`.
  - Add an entry for the change under `## [Unreleased]` in CHANGELOG.md.
  - Update docs/progress.md: what was done, the checks run and their results,
    the assumptions made, and the new "Next".
- Then stop with the changes uncommitted, so the maintainer can review them.
  Do not commit, push, or open a pull request. The maintainer does that.
- Every commit needs a `Signed-off-by` line (`git commit -s`).

## Every slice

- Every plan starts with writing or updating docs/modules/<module>.md, or
  docs/workflows/<workflow>.md for work that spans modules.
- Every plan ends with correcting that page to match the code.
- Follow "How to work" and "Documentation" in docs/requirements.md.
- A slice is not finished until its docs match the code.
