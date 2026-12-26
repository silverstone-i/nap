# Progress

## Next

Write `docs/workflows/databases.md` for slice 1 and stop for approval.
Cover the following topics.

- Workspace setup and the [slice 1 tooling](#tooling-by-slice).
- The platform database and two shards, their development names, and
  connection variables.
- PostgreSQL roles, connection handles, and how requests select a handle.
- Migration, reset, isolation, and completed-step tracking.
- Database tests and cleanup.

## Slices

Work on one slice at a time, in this order.

| #   | Slice                                                      | Status      |
| --- | ---------------------------------------------------------- | ----------- |
| 1   | Databases, migrations, and isolation                       | Not started |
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

- Slice 1 (`apps/api`) adds npm workspaces, per-workspace tests, the build
  script, a CI build step, and a temporary PostgreSQL service for CI database
  tests.
- The slice that creates `apps/web` adds React lint rules and restricts
  table library imports to `ui/` with ESLint's `no-restricted-imports`.

## Assumptions

- A denied write on a route that writes to several databases is recorded on
  the platform. See [Event log](architecture.md#event-log).

## Checks

Documentation cleanup, 2026-12-26. Clarified the branch rules for pull
requests and removed duplicate instructions and project history.

- Lint, formatting, and license checks passed.
- All 3 tests passed. There is no build script yet.
- Local documentation links and heading anchors resolved.
