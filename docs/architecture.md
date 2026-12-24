# Architecture

How NAP is built to meet [requirements.md](requirements.md). The rules for
writing code are in [conventions.md](conventions.md).

★ marks a decision that is expensive to reverse once code or data depends
on it. Review those first.

`platform/` is `apps/api/src/platform/`, the shared code every module uses; see
[Modules](#modules).

## Stack

- JavaScript ES modules on the current Node LTS release, in npm workspaces.
- `apps/api`: Express.
- `apps/web`: React, Vite, React Router, and MUI. Lists, reports, and line
  entry are built on `@tanstack/react-table`, drawn with MUI.
- `packages/shared`: Zod request and response schemas, and rules both sides
  need, such as phone and tax ID formatting.
- PostgreSQL 19 through `pg-schemata`, which supplies table models, validation,
  soft delete, cursor pagination, and migrations. Read its documentation before
  designing models. Read and write tables through models; use raw SQL only where
  no model applies.
- `@nap-sft/tablsx` for Excel import and export.
- Argon2id for passwords, Pino for logs, Vitest for tests.
- License: AGPL-3.0-or-later, with an SPDX header in each source file.

Use no cache server, message broker, or second service. PostgreSQL is the only
store besides each tenant's file bucket.

## Shape

```mermaid
flowchart LR
  browser[Browser]
  subgraph process[Node process]
    web[Web app files]
    api[API]
  end
  db[(Database)]
  buckets[Tenant file buckets]
  browser -->|page load| web
  browser -->|/api/...| api
  api --> db
  api --> buckets
  browser -.->|short-lived link| buckets
```

One Node process serves the built web app and the API from one origin.

- **No background worker.** A change finishes inside the request that asks
  for it, in one transaction. Work that could be scheduled, such as a recurring
  journal, runs when a person asks for it.
- **Several copies** of the process can run at once. They share nothing but
  the database.

### Backend for Frontend

The API is a Backend for Frontend (BFF): it exists to serve this web app, and
is not a separate service.

- **One origin.** The browser loads pages and calls `/api/...` on the same
  host and port. The session cookie is first-party, and the API sends no CORS
  headers. The origin check in [Authorization](#authorization) compares a
  request's `Origin`, or its `Referer` when it has no `Origin`, with the one
  origin the environment configures, which is the URL people type into the
  browser. A request that changes data and has neither is refused.
- **Shaped for screens.** A route returns what its screen shows in one
  response, such as a party with the names of its contacts and addresses, so
  the browser does not stitch together follow-up requests. No other client is
  supported, so routes change with their screens.
- **Rules on the server.** The browser displays and submits. The server
  validates, decides, and computes totals and states, even where the web app
  checks a form first for quick feedback.

**Production.** The Node process serves the built files from `apps/web` and
the API.

**Development.** Two processes run: the API, and Vite's dev server for fast
reloads. Vite's `server.proxy` sends `/api` to the API, so the browser still
sees one origin, Vite's, and that is the origin the environment configures.
The slice that creates `apps/web` sets the ports and variables.

## Database

★ One PostgreSQL database holds everything: Napsoft's control data and every
tenant's business data. A change that touches both saves in one transaction,
so nothing is copied or synced.

★ The database keeps its tables in one PostgreSQL schema, `public`. Global
and tenant-owned tables reference each other, and `pg-schemata` migrates one
schema per run and orders modules by their foreign keys only inside it.

A table is one of two kinds, set by its module's `scope`; see
[Modules](#modules).

| Kind         | Holds                                                                                        | Guarded by                                                    |
| ------------ | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Global       | Logins, sessions, tenants, memberships, entitlements, shared profiles, countries, currencies | Capabilities and `platform/`; no row-level security           |
| Tenant-owned | Everything a tenant's business owns, including its roles                                     | Row-level security; see [Tenant isolation](#tenant-isolation) |

### Roles

The database has two PostgreSQL roles.

| Role        | Used by             | May                                                             |
| ----------- | ------------------- | --------------------------------------------------------------- |
| `nap_owner` | The migrate command | Own the tables, change the schema, define policies and triggers |
| `nap_app`   | The API             | Read and change rows                                            |

`nap_app` owns nothing and has `NOBYPASSRLS`, so a fault in request handling
cannot drop a table, alter a policy, or read past one. The web process never
holds `nap_owner`'s credentials.

### Connections

A **handle** is one `pg-schemata` database object, made with `createDb()`. It
owns its own connection pool and models.

- The process keeps one long-lived `nap_app` handle.
- A `nap_owner` handle opens for one run of the migrate command, then closes.

## Tenant isolation

A **tenant-owned table** is a table whose rows belong to one tenant.

★ Each one has PostgreSQL row-level security (RLS) enabled, with one policy:

```sql
CREATE POLICY tenant_isolation ON parties
  USING (tenant_id = NULLIF(current_setting('nap.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('nap.tenant_id', true), '')::uuid);
```

- `platform/` sets `nap.tenant_id` with `set_config(..., true)` at the start of
  each transaction. The setting ends with the transaction, so a pooled
  connection never carries one tenant into the next request.
- All work on tenant-owned tables runs in a transaction, reads included,
  because outside one the setting is unset.
- When the setting is unset, the policy matches no row. Reads return nothing
  and writes fail, so a missing tenant fails closed. `NULLIF` is there because
  a connection that has set the value once reads it back as an empty string,
  not as null.
- Only `platform/` sets it. Work for two tenants, such as provisioning, which
  writes the Napsoft client and the new tenant's rows, changes it inside one
  transaction.
- A request reads its roles under the membership's tenant, then switches to
  the target tenant for the handler. The two differ only for Napsoft staff
  working in a customer's tenant, whose roles are Napsoft's.
- RLS is not forced, so `nap_owner`, as the tables' owner, sees and changes
  every row. Only the migrate command uses it.

★ **Foreign keys carry the tenant.** PostgreSQL's foreign key checks bypass RLS,
so a row could point at another tenant's record if someone guessed its ID.
Every tenant-owned table therefore has `UNIQUE (tenant_id, id)`, and a foreign
key between two tenant-owned tables includes `tenant_id`.

**Global tables have no RLS.** Their rows are Napsoft's control data and
reference data, guarded by `NAP` capabilities and by `platform/`.

One request, from cookie to commit:

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant D as Database
  B->>A: Request with session cookie
  A->>D: Read session, membership, entitlements
  A->>D: BEGIN and set nap.tenant_id to the membership's tenant
  A->>D: Read roles
  A->>A: Check capability and scope
  A->>D: Set nap.tenant_id to the target tenant
  A->>D: Read and write through models
  Note over D: The policy hides other tenants' rows
  Note over D: A trigger writes the event log
  A->>D: COMMIT
  A-->>B: Response envelope
```

## Modules

A module owns its tables, models, rules, routes, and screens.

- Only the owning module writes to a table.
- Any module may read any table, in a join or through a model, so a list can
  show names from other modules in one query.
- A foreign key may point to another module's table.
- Work that changes several modules' records lives in `application/`, named
  for what it does, and calls each module's public functions.

```text
apps/api/src/
  modules/<module>/
    module.js        name, scope, entitlement, requires, capabilities
    migrations/
    models/
    rules/
    routes.js
  application/       work that spans modules
  platform/          database, sessions, authorization, HTTP
  scripts/           operator commands
apps/api/tests/      mirrors apps/api/src/
apps/web/src/
  modules/<module>/  screens
  ui/                shell, grid, dialogs, forms, API client
apps/web/tests/      mirrors apps/web/src/, plus the browser journey
```

A module creates only the folders it needs. Routes mount at
`/api/<module>/v1/...`. Build shared behavior once in `platform/` and `ui/`, so
that adding a module takes a migration, models, rules, routes, and screens, with
no edits to the framework. `platform/` owns the event log and idempotency key
tables.

| Module                | Scope  | Entitlement | Owns                                                                                                         |
| --------------------- | ------ | ----------- | ------------------------------------------------------------------------------------------------------------ |
| `admin-tenancy`       | global | always      | Logins, sessions, tenants, memberships, entitlements                                                         |
| `shared-profiles`     | global | always      | Shared profiles, their addresses, links, profile managers                                                    |
| `reference-data`      | global | always      | Countries and currencies                                                                                     |
| `access-control`      | tenant | always      | Roles, grants, role assignments                                                                              |
| `business-directory`  | tenant | always      | Parties, emails, phones, addresses, designations, labels, tax ID formats, approved copies of shared profiles |
| `tenant-settings`     | tenant | always      | Settings, member profiles, files, numbering, payment terms, approval rules                                   |
| `support`             | tenant | always      | Tickets, consent, support sessions                                                                           |
| `companies`           | tenant | entitled    | The tenant's companies, their parents, tax IDs, and addresses                                                |
| `catalog`             | tenant | entitled    | Products, materials, vendor SKUs and prices, assemblies                                                      |
| `cost-codes`          | tenant | entitled    | Cost categories and activities                                                                               |
| `projects`            | tenant | entitled    | Projects, components, project members, operational changes                                                   |
| `estimating`          | tenant | entitled    | Estimate templates, versions, cost inputs, bids                                                              |
| `sales`               | tenant | entitled    | Opportunities, quotes, buyer selections                                                                      |
| `contracts`           | tenant | entitled    | Agreements, versions, amendments, change orders, billing milestones                                          |
| `scheduling`          | tenant | entitled    | Activities, dependencies, milestones, deliverables                                                           |
| `project-costs`       | tenant | entitled    | Baselines, approved changes, forecasts, variances                                                            |
| `accounting`          | tenant | entitled    | Accounts, sales tax rates, periods, journals, intercompany                                                   |
| `accounts-payable`    | tenant | entitled    | Purchase orders, vendor invoices, payments, credits                                                          |
| `loans`               | tenant | entitled    | Loans, draws, loan payments                                                                                  |
| `accounts-receivable` | tenant | entitled    | Customer invoices, receipts, credits, closings                                                               |
| `reporting`           | tenant | always      | Read-only reporting views                                                                                    |

`module.js` exports five fields:

| Field          | Meaning                                                              |
| -------------- | -------------------------------------------------------------------- |
| `name`         | The module's name, as in the table above                             |
| `scope`        | `global`, or `tenant` when its tables are tenant-owned               |
| `entitlement`  | `always`, or `entitled` when a tenant must have the module turned on |
| `requires`     | The modules this one needs                                           |
| `capabilities` | Every `module::router::action` its routes use                        |

The API loads every `modules/*/module.js` at startup. The web app finds each
module's screens with Vite's `import.meta.glob`. Adding a module edits no list
and no framework file.

## Authorization

★ A tenant's **code** is 3 or 4 uppercase letters or digits, starting with a
letter, such as `SAB` or `MSFT`. That allows about 1.2 million codes. It is
unique and never changes, because role patterns store it. Raising the limit
later is safe; lowering it is not.

Every route after sign-in passes these checks, in this order:

```mermaid
flowchart TD
  start([Request]) --> origin{Changes data, and not from our origin?}
  origin -->|yes| forbidden[403 FORBIDDEN]
  origin -->|no| session{Live session?}
  session -->|no| unauth[401 UNAUTHENTICATED]
  session -->|yes| own{Session-only route?}
  own -->|yes| run([Run the handler])
  own -->|no| entitled{Target tenant entitled to the module?}
  entitled -->|no| forbidden
  entitled -->|yes| match{A role pattern matches the capability?}
  match -->|no| forbidden
  match -->|yes| scope{Route's scope fits the membership?}
  scope -->|no| forbidden
  scope -->|yes| staff{Napsoft staff writing in a customer's tenant?}
  staff -->|no| run
  staff -->|yes| support{Support rules met?}
  support -->|no| forbidden
  support -->|yes| run
```

- **Nothing is cached.** The session, membership, entitlements, and roles are
  read from the database on every request.
- ★ **Routes are data.** Each module's `routes.js` exports a list, so
  `platform/` can run the startup checks before serving.
- ★ **Each route declares a scope**, which says how far its records can be
  narrowed:

  | Scope          | The route's records            | A vendor's or client's membership | A project-limited membership |
  | -------------- | ------------------------------ | --------------------------------- | ---------------------------- |
  | `global`       | Belong to no tenant            | Allowed                           | Allowed                      |
  | `tenant`       | Belong to the whole tenant     | Refused                           | Allowed                      |
  | `organization` | Each name one vendor or client | Sees its own organization's       | Allowed                      |
  | `project`      | Each name one project          | Refused                           | Sees its own projects'       |

  A route of a `global` module declares `global`: its records belong to no
  tenant, so its capability takes `NAP` as the tenant code and no membership
  limit applies. A tenant's screens get reference data, such as countries,
  through their own modules' routes, which may read any table.
  A route whose records name a project must declare `project`, so a
  project-limited membership never sees another project's records through a
  wider scope. A route may declare both `organization` and `project`. Both
  limits then apply, to a list and to a single record: a vendor's or client's
  membership sees its own organization's records, and a project-limited
  membership sees its own projects'. `platform/` applies the limit, not the
  handler. A route with no scope stops the API from starting. Project-limited
  access is a setting on the membership.

- **Outside records look missing.** A membership that asks for a record
  outside its organization or its projects gets `404 NOT_FOUND`, the same as
  for a record that does not exist.
- **A report names its module.** A `reporting` route says which module it
  reports on, and the entitlement check uses that module.

## Growth

One database is expected to serve the first several hundred tenants. That is
an estimate, not a measurement. The size of the event log and the time to
restore a backup are the first limits.

★ Past that, NAP grows by **stamps**. A stamp is one complete, independent
copy of NAP: its own processes, database, keys, and web address, such as an
`east` subdomain. Stamps run the same code and never talk to each other. A
tenant lives on one stamp and never moves.

Before a second stamp takes its first tenant, NAP gets a **central login**:
one small service that stores logins, signs a person in, and hands the browser
to the right stamp with a signed, short-lived ticket, using OpenID Connect.
The stamp then creates its own session. Opening the second stamp first would
give people a second login and businesses a second shared profile, and those
would have to be merged.

Neither is built yet. Four rules keep that step small, and apply from the
first slice:

- Sign-in ends by creating a session and does nothing else, so a ticket can
  replace the password check.
- Napsoft's operator routes stay in `admin-tenancy`, so a central system can
  call them.
- Login and shared profile tables hold no business data, and only
  `admin-tenancy` and `shared-profiles` write them, so they can be lifted out.
- The session cookie has no `Domain` attribute, and the origin comes from the
  environment, so stamps on sibling subdomains never share a session.

## Migrations

- Migrations belong to modules and never run at startup.
- Migrations use `pg-schemata`'s registry mode, which runs a module's
  migrations in the order listed and orders modules by their foreign keys.
- `npm run db:migrate` migrates the database, as `nap_owner`.
- `pg-schemata` records a hash of each applied migration and refuses to run if
  one has changed. Until the first release, a module's first migration is
  edited in place, so `npm run db:reset` drops and recreates the development
  and test databases instead of migrating forward.

**The isolation step.** After the migrations, the same command runs one step in
`platform/` over every table. It:

1. Grants `nap_app` the right to read and change rows, and nothing more. On
   `events` it grants only insert and select.
2. Enables RLS, and creates the policy, on each tenant-owned table: every
   table of a `tenant` module, and `platform/`'s `events` and idempotency key
   tables.
3. Stops if one of those tables has no `tenant_id`.
4. Attaches the event log trigger; see [Event log](#event-log).
5. Attaches the posted-record trigger to each table with a `posted_at`
   column; see [Posted records](#posted-records).

Because the step looks at the tables that exist, not at what each migration
remembered to do, a new table cannot miss isolation, the event log, or the
posted-record rule.

## Audit and operations

### Event log

- One trigger function writes the `events` table.
- `events` carries a `tenant_id` and has the same policy as a tenant-owned
  table, so the API reads and writes only the current tenant's events.
- The trigger function runs with the rights of `nap_owner`, the tables'
  owner, so the policy does not block its insert when no tenant is set, as at
  sign-in. It sets its `search_path` to `pg_catalog, public`, so nothing
  `nap_app` creates can shadow what it calls. An event takes the tenant named
  on the changed row, or Napsoft's tenant if the row names none.
- The actor, the request ID, and the support session, if any, come from
  transaction settings that `platform/` sets beside `nap.tenant_id`.
- The support log is the events that carry a support session, shown with that
  session's staff member and ticket text. Nothing writes it separately.
- The trigger never copies a sensitive field into an event; see
  [Sensitive fields](#sensitive-fields).
- A denied write's own transaction rolls back, so the API records it in a
  separate transaction.
- The trigger is on every table except a short list of `platform/` tables that
  would only record themselves, such as `events` and migration tracking.

### Posted records

A table with a `posted_at` column holds records that are posted. One trigger
function refuses an update or delete of a row once `posted_at` is set, so no
code path can change a posted record. Corrections are new rows that reverse or
credit it.

### Secrets and configuration

- One Zod schema in `platform/` reads the environment at startup and names
  each variable that is missing or malformed. The API refuses to start
  without them.
- Values encrypted at rest use AES-256-GCM under `NAP_ENCRYPTION_KEY`: bucket
  secrets and tax IDs. The ciphertext starts with a key version, so the key
  can be changed later.
- A tax ID's keyed hash is HMAC-SHA-256 under `NAP_HASH_KEY`. It is taken
  over the country and the value stripped to its letters and digits, in upper
  case, so `12-3456789` and `123456789` match.

### Logs

Each request gets an ID, which appears in every log line for that request, in
the events it causes, and in any error response. Logs drop sensitive fields,
and the `Cookie` and `Authorization` headers.

- A log line never includes a request or response body, in any environment.
  The `events` rows for the same request ID hold the data a write changed.

### Sensitive fields

★ A field is sensitive when its name ends in `_hash` or `_ciphertext`, such as
`password_hash` and `tax_id_ciphertext`. A new table is covered by how its
columns are named, not by a list someone must update.

The event trigger and the log redaction use the same suffixes. A test fails if
a column's name ends in `password`, `token`, `secret`, or `tax_id`. A column
about one, such as `token_expires_at`, passes.
