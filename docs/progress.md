# Progress

## Done

| Work         | Result                                                                                                    |
| ------------ | --------------------------------------------------------------------------------------------------------- |
| First commit | Requirements, license, and project files                                                                  |
| Tooling      | ESLint, Prettier, Vitest, the license check, the sign-off hook, and continuous integration (CI) on `main` |

## Checks

Run for the tooling pull request, locally and in CI:

- `npm run lint`, `npm run format:check`, and `npm run licenses` pass.
- `npm test` passes. Its 3 tests cover the license check.
- A commit without a `Signed-off-by` line is rejected.

## Assumptions

The root `package.json` has no `workspaces` yet, because npm fails on a
`--workspaces` script when no workspace exists. The slice that creates
`apps/api` adds:

- `workspaces`, and tests per workspace
- the `build` script and the CI build step
- the PostgreSQL service and database tests in CI

ESLint covers Node code only. The React rules come with `apps/web`.

## Next

1. Protect `main`: require a pull request and the `checks` job.
2. Write `docs/architecture.md` and `docs/conventions.md`, and add the slice
   list to this file.
