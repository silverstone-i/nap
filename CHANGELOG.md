# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Entries accumulate under `## [Unreleased]`.

## [Unreleased]

### Added

- Documented the architecture, coding conventions, and development workflow.
  `AGENTS.md` directs coding agents to `CLAUDE.md`.
- Added a local PostgreSQL 19 server through Docker Compose.
- Added linting, formatting, tests, production license checks, commit
  sign-off enforcement, and pull request checks.
- Moved open proposals to `docs/deferred-decisions.md` for review during
  slice design. `docs/progress.md` tracks the build order and next task.
- Added `npm run db:reset` and `npm run db:migrate`, which create and migrate the
  platform database and the shards. Row-level security keeps each tenant's rows
  apart. Triggers record every change to a module's tables and protect posted
  records. See `docs/workflows/databases.md`.
- Development and tests can use Docker or a PostgreSQL 19 server you already
  run. Copy `.env.example` and `.env.migrate.example` to choose one.
- `npm test` now needs PostgreSQL 19 and `NAP_TEST_DATABASE_URL`. Pull request
  checks run against PostgreSQL 19 and run `npm run build`.

### Changed

- Each pull request starts on a new branch from the latest `main`. Delete
  the branch after merging.
- Revised the design. Except for the databases, these decisions are not built yet:
  - The design uses one platform database for sign-in and shared profiles.
    Each tenant keeps its business data on one shard. Readiness checks cover
    the application and platform database.
  - Tenant and portal setup can be retried or cancelled. Pending setup grants
    no access.
  - Route scope controls organization and project access independently of
    database placement. Impersonation uses only the selected user's capabilities.
  - Businesses require tax IDs for duplicate detection. Tenants approve shared
    profile versions independently and reconfirm changed payment details
    before posting.
  - Project costs, commitments, and ledger lines can include a component.
    Posted records are immutable. Rounding rules cover splits and conversions.
  - Signed contracts require an attachment only when file storage is configured.
    Storage endpoints must use HTTPS and a public address.
  - The API returns screen data in one response. Lists, reports, and line entry
    share a grid built with MUI and `@tanstack/react-table`.
