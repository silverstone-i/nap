# NAP

Requirements: docs/requirements.md. Read docs/progress.md first: its "Next"
section says what this session does.
Follow docs/architecture.md and docs/conventions.md once they exist.

## Every session

- Plan first, and plan only what "Next" names. If it is too big for one
  session, propose a split instead.
- Work on a new branch, never on `main`.
- Before stopping:
  - Run `npm run lint`, `npm run format:check`, `npm test`,
    `npm run licenses`, and `npm run build` once that script exists.
  - Add an entry for the change under `## [Unreleased]` in CHANGELOG.md.
  - Update docs/progress.md: what was done, the checks run and their results,
    the assumptions made, and the new "Next".
- Then stop with the changes uncommitted, so the maintainer can review them.
  Do not commit, push, or open a pull request. The maintainer does that.
- Every commit needs a `Signed-off-by` line (`git commit -s`).

## Every slice

A slice has a page: docs/modules/<module>.md, or docs/workflows/<workflow>.md
for work that spans modules. The page comes first, and the code waits for its
approval.

1. Plan the page only: what it will say about the slice's tables, rules,
   states, capabilities, routes, screens, and tests, and each decision the
   requirements don't settle.
2. Write or update the page, then stop for discussion. Write no code yet.
3. Once the maintainer approves the page, plan and write the code it
   describes.
4. Correct the page to match the code. A slice is not finished until they
   match.

Follow "How to work" and "Documentation" in docs/requirements.md.
