# Progress

## Next

**Slice 1: database, migrations, and isolation.**

1. Write `docs/workflows/database.md`. Slice 1 is `platform/` work, not a
   module, so its page is a workflow page. Cover the workspaces, the database
   and its two roles, the connection handle, the migrate and reset commands,
   the isolation step, and the tests. Name the development database and its
   connection variables, and say whether tests drop their databases when they
   finish or keep them for inspection.
2. Stop for approval. Write no code before it.
3. Write the code the page describes, including what "Assumptions" says the
   slice that creates `apps/api` must add.
4. Correct the page, and `docs/architecture.md` and `docs/conventions.md`
   where the code proves them wrong.

## Done

Work outside the slice list. Slices are tracked in "Slices".

| Work             | Result                                                                                                         |
| ---------------- | -------------------------------------------------------------------------------------------------------------- |
| First commit     | Requirements, license, and project files                                                                       |
| Tooling          | ESLint, Prettier, Vitest, the license check, the sign-off hook, and continuous integration (CI) on `main`      |
| Protected `main` | A change needs a pull request, and the `checks` job must pass                                                  |
| Design documents | `docs/architecture.md` and `docs/conventions.md`                                                               |
| Local PostgreSQL | `compose.yaml` runs PostgreSQL 19 in Docker for local runs and database tests                                  |
| Design review    | One database in place of an admin database and cells; route scopes; a fourth cost dimension; a new build order |

## Slices

One slice per session, in this order. "Step" is the build-order step in the
requirements.

| #   | Step | Slice                                                      | Status      |
| --- | ---- | ---------------------------------------------------------- | ----------- |
| 1   | 1    | Database, migrations, and isolation                        | Not started |
| 2   | 1    | Module framework                                           | Not started |
| 3   | 2    | Reference data and bootstrap                               | Not started |
| 4   | 3    | Sign-in and sessions                                       | Not started |
| 5   | 3    | Context selection and app shell                            | Not started |
| 6   | 4    | Roles and capabilities                                     | Not started |
| 7   | 4    | Entitlements                                               | Not started |
| 8   | 5    | Deployment                                                 | Not started |
| 9   | 6    | Settings                                                   | Not started |
| 10  | 6    | Shared profiles                                            | Not started |
| 11  | 6    | Business directory                                         | Not started |
| 12  | 7    | Provisioning                                               | Not started |
| 13  | 7    | Portal access                                              | Not started |
| 14  | 7    | Napsoft screens                                            | Not started |
| 15  | 8    | Companies                                                  | Not started |
| 16  | 8    | Files, numbering, and payment terms                        | Not started |
| 17  | 8    | Cost codes                                                 | Not started |
| 18  | 8    | Projects                                                   | Not started |
| 19  | 9    | Accounts and periods                                       | Not started |
| 20  | 9    | Journals and posting, with trial balance and ledger detail | Not started |
| 21  | 10   | Approval service                                           | Not started |
| 22  | 10   | Catalog                                                    | Not started |
| 23  | 10   | Purchase orders                                            | Not started |
| 24  | 11   | Joining and approvals                                      | Not started |
| 25  | 12   | Contracts                                                  | Not started |
| 26  | 13   | Vendor invoices and payments, with aging                   | Not started |
| 27  | 13   | Customer invoices and receipts, with aging                 | Not started |
| 28  | 14   | Intercompany                                               | Not started |
| 29  | 15   | Estimating                                                 | Not started |
| 30  | 15   | Cost baselines                                             | Not started |
| 31  | 16   | Sales                                                      | Not started |
| 32  | 17   | Scheduling                                                 | Not started |
| 33  | 18   | Project costs                                              | Not started |
| 34  | 19   | Loans                                                      | Not started |
| 35  | 19   | Closings                                                   | Not started |
| 36  | 20   | Reconciliation                                             | Not started |
| 37  | 20   | Year-end close                                             | Not started |
| 38  | 21   | Reporting                                                  | Not started |
| 39  | 21   | Rollup                                                     | Not started |
| 40  | 21   | Home                                                       | Not started |
| 41  | 22   | Support                                                    | Not started |
| 42  | 23   | Buyouts                                                    | Not started |
| 43  | 24   | Browser journey                                            | Not started |

## Checks

The latest run only. Earlier runs are in git history.

Run for the design review's changes to the documents, locally, on 2026-12-23:

- `npm run lint`, `npm run format:check`, and `npm run licenses` pass.
- `npm test` passes, 3 tests. `npm run build` does not exist yet.
- `compose.yaml` was not run or validated: Docker is not installed on this
  machine.
- The 3 Mermaid diagrams in `docs/architecture.md` changed in this run and
  were not parsed or rendered.

## Assumptions

Choices made where the requirements are silent. One leaves this list once a
slice's page or a design document records it.

The root `package.json` has no `workspaces` yet, because npm fails on a
`--workspaces` script when no workspace exists. The slice that creates
`apps/api` adds:

- `workspaces`, and tests per workspace
- the `build` script and the CI build step
- the throwaway PostgreSQL service and database tests in CI

ESLint covers Node code only. The React rules come with `apps/web`.
