# Progress

## Next

Review the code for slice 1 against
[Databases, migrations, and isolation](workflows/databases.md). Once it is
merged, write the page for slice 2, the module framework, and stop for approval.

## Slices

Work on one slice at a time, in this order.

| #   | Slice                                                      | Status      |
| --- | ---------------------------------------------------------- | ----------- |
| 1   | Databases, migrations, and isolation                       | In review   |
| 2   | Module framework                                           | Not started |
| 3   | Reference data and bootstrap                               | Not started |
| 4   | Sign-in and sessions                                       | Not started |
| 5   | Context selection and app shell                            | Not started |
| 6   | Roles and capabilities                                     | Not started |
| 7   | Entitlements                                               | Not started |
| 8   | Deployment                                                 | Not started |
| 9   | Settings                                                   | Not started |
| 10  | Shared profiles                                            | Not started |
| 11  | Business directory                                         | Not started |
| 12  | Provisioning                                               | Not started |
| 13  | Portal access                                              | Not started |
| 14  | Napsoft screens                                            | Not started |
| 15  | Companies                                                  | Not started |
| 16  | Files, numbering, and payment terms                        | Not started |
| 17  | Cost codes                                                 | Not started |
| 18  | Projects                                                   | Not started |
| 19  | Accounts and periods                                       | Not started |
| 20  | Journals and posting, with trial balance and ledger detail | Not started |
| 21  | Approval service                                           | Not started |
| 22  | Catalog                                                    | Not started |
| 23  | Purchase orders                                            | Not started |
| 24  | Joining and approvals                                      | Not started |
| 25  | Contracts                                                  | Not started |
| 26  | Vendor invoices and payments, with aging                   | Not started |
| 27  | Customer invoices and receipts, with aging                 | Not started |
| 28  | Intercompany                                               | Not started |
| 29  | Estimating                                                 | Not started |
| 30  | Cost baselines                                             | Not started |
| 31  | Sales                                                      | Not started |
| 32  | Scheduling                                                 | Not started |
| 33  | Project costs                                              | Not started |
| 34  | Loans                                                      | Not started |
| 35  | Closings                                                   | Not started |
| 36  | Reconciliation                                             | Not started |
| 37  | Year-end close                                             | Not started |
| 38  | Reporting                                                  | Not started |
| 39  | Rollup                                                     | Not started |
| 40  | Home                                                       | Not started |
| 41  | Support                                                    | Not started |
| 42  | Buyouts                                                    | Not started |
| 43  | Browser journey                                            | Not started |

### Required reading by slice

| Slices             | Section                                                                                                                                      |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 1                  | [Databases](architecture.md#databases), [Migrations](architecture.md#migrations), [Event log](architecture.md#event-log)                     |
| 2                  | [Databases](architecture.md#databases), [Authorization](architecture.md#authorization)                                                       |
| 3, 12, 13          | [Work across databases](architecture.md#work-across-databases)                                                                               |
| 4 to 7             | [Tenant isolation](architecture.md#tenant-isolation), [Authorization](architecture.md#authorization)                                         |
| 8                  | [Deployment stages](architecture.md#deployment-stages)                                                                                       |
| 10, 11, 24, 26, 42 | [Shared profiles](architecture.md#shared-profiles)                                                                                           |
| 14, 41             | [Tenant isolation](architecture.md#tenant-isolation), [Authorization](architecture.md#authorization), [Event log](architecture.md#event-log) |

## Tooling by slice

- The slice that creates `apps/web` adds React lint rules and restricts
  table library imports to `ui/` with ESLint's `no-restricted-imports`.

## Assumptions

- A denied write on a route that writes to several databases is recorded on
  the platform. See [Event log](architecture.md#event-log).
- Test database names repeat between runs, so only one test run at a time can use
  a server.
- `npm run build` does nothing until a workspace has a build script.

## Checks

Slice 1 code, 2026-12-28, on PostgreSQL 19.0.

- Lint, formatting, license, and build checks passed.
- All 85 tests passed, 82 of them for `apps/api`.
- `db:reset` and `db:migrate` ran on a throwaway server with passwords turned on.
- Breaking the policy, the sensitive-column filter, the step retry, the schema
  hash, and the tenant setting on purpose each made tests fail.
- The first CI run failed because connections were still closing when the tests
  dropped their databases. Closing a handle now waits for them.
