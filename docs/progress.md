# Progress

Read this file first. "Next" says what the next session does.

## Next

**Architecture and conventions documents.** Documentation only, no code.

1. Write `docs/architecture.md` and `docs/conventions.md` in full, as the
   Documentation section of the requirements describes.
2. In `docs/conventions.md`, include what the repository already enforces: a
   `Signed-off-by` line on every commit, a changelog entry for every pull
   request, and the license allowlist.
3. In the plan, list each decision the requirements don't settle, with a
   proposal for each.
4. Update this file: add the work to "Done" and make slice 1 the new "Next".

## Done

| Work             | Result                                                                                                    |
| ---------------- | --------------------------------------------------------------------------------------------------------- |
| First commit     | Requirements, license, and project files                                                                  |
| Tooling          | ESLint, Prettier, Vitest, the license check, the sign-off hook, and continuous integration (CI) on `main` |
| Protected `main` | A change needs a pull request, and the `checks` job must pass                                             |

## Slices

One slice per session, in this order. "Step" is the build-order step in the
requirements. A session that finds its slice too big proposes a split and
updates this list.

| #   | Step  | Slice                                | Status      |
| --- | ----- | ------------------------------------ | ----------- |
| 1   | 1     | Databases, migrations, and isolation | Not started |
| 2   | 1     | Module framework                     | Not started |
| 3   | 2     | Cells and bootstrap                  | Not started |
| 4   | 2     | Jobs                                 | Not started |
| 5   | 2     | Sync and reference data              | Not started |
| 6   | 3–4   | Sign-in and sessions                 | Not started |
| 7   | 3–4   | Context selection and app shell      | Not started |
| 8   | 3–4   | Roles and capabilities               | Not started |
| 9   | 3–4   | Entitlements                         | Not started |
| 10  | 5     | Settings                             | Not started |
| 11  | 5     | Shared profiles                      | Not started |
| 12  | 5     | Business directory                   | Not started |
| 13  | 6–8   | Provisioning                         | Not started |
| 14  | 6–8   | Portal access                        | Not started |
| 15  | 6–8   | Napsoft screens                      | Not started |
| 16  | 6–8   | Joining and approvals                | Not started |
| 17  | 6–8   | Buyouts                              | Not started |
| 18  | 6–8   | Support                              | Not started |
| 19  | 9–10  | Companies                            | Not started |
| 20  | 9–10  | Files, numbering, and payment terms  | Not started |
| 21  | 9–10  | Approval service                     | Not started |
| 22  | 9–10  | Catalog                              | Not started |
| 23  | 9–10  | Cost codes                           | Not started |
| 24  | 11    | Projects                             | Not started |
| 25  | 11    | Estimating                           | Not started |
| 26  | 11    | Cost baselines                       | Not started |
| 27  | 12–14 | Accounts and periods                 | Not started |
| 28  | 12–14 | Journals and posting                 | Not started |
| 29  | 12–14 | Sales                                | Not started |
| 30  | 12–14 | Contracts                            | Not started |
| 31  | 12–14 | Scheduling                           | Not started |
| 32  | 15    | Purchase orders                      | Not started |
| 33  | 15    | Vendor invoices and payments         | Not started |
| 34  | 15    | Customer invoices and receipts       | Not started |
| 35  | 16    | Intercompany                         | Not started |
| 36  | 17    | Project costs                        | Not started |
| 37  | 18    | Loans                                | Not started |
| 38  | 18    | Closings                             | Not started |
| 39  | 19    | Reconciliation                       | Not started |
| 40  | 19    | Year-end close                       | Not started |
| 41  | 20    | Reporting                            | Not started |
| 42  | 20    | Rollup                               | Not started |
| 43  | 20    | Home                                 | Not started |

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
