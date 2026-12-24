# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Entries accumulate under `## [Unreleased]`.

## [Unreleased]

### Added

- `docs/architecture.md` and `docs/conventions.md`: the stack, database,
  tenant isolation, modules, authorization, and growth, and the naming,
  database, API, interface, testing, and repository rules that every slice
  follows.
- `compose.yaml`: a PostgreSQL 19 container for running NAP and its database
  tests locally, so developers need Docker instead of their own PostgreSQL.
  The README says how to start it.
- `docs/architecture.md`: how the API works as a Backend for Frontend, in
  production and in development behind Vite's proxy. `docs/conventions.md`
  adds the rule that a read returns what its screen shows.

### Changed

- Redesigned NAP around one PostgreSQL database after a design review. The
  admin database, cells, the outbox, sync, and jobs are gone, and with them
  the Cells screen and the "requested" and "failed" portal access states.
  Provisioning a tenant is one transaction. Growth beyond one database is by
  independent copies of NAP, with a central login built before the second.
- Each route declares a scope, so a vendor's, client's, or project-limited
  membership is limited by shared code. Project-limited access is a setting
  on the membership.
- Costs, commitments, and ledger lines carry an optional component as a
  fourth dimension. A contract's signed copy is required only when the tenant
  has file storage. A file bucket must use `https` and a public address.
- Modules may read each other's tables; only the owner writes. The database
  refuses changes to posted records. Rounding rules cover split amounts and
  other currencies.
- Moved the Architecture section of `docs/requirements.md` into
  `docs/architecture.md` and `docs/conventions.md`, and set a new build order:
  ledger first, then payables and receivables, with support and buyouts last.
- Set up the repository's tooling: ESLint, Prettier, Vitest, a production
  license check, a commit hook that requires a `Signed-off-by` line, and
  continuous integration with a Claude Code review on each pull request.
- Recorded the slice list and the next step in `docs/progress.md`, and the
  rules every session follows in `CLAUDE.md`. A slice's page is written and
  approved before its code, and a finished slice stops with its changes
  uncommitted for review.
- Replaced MUI's Community DataGrid with `@tanstack/react-table`, drawn with
  MUI, for lists, reports, and line entry. Lists can show more than 100 rows,
  and reports can group and total, without a paid license. Only the grid in
  `ui/` imports the table library, and a list request returns up to 1,000
  rows.
