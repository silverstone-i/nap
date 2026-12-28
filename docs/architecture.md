# Architecture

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
  designing models. Use models for table access. Follow the
  [raw SQL rules](conventions.md#database).
- `@nap-sft/tablsx` for Excel import and export.
- Argon2id for passwords, Pino for logs, Vitest for tests.
- License: AGPL-3.0-or-later, with an SPDX header in each source file.

Use no cache server, message broker, or second service. PostgreSQL is the only
store besides each tenant's file bucket.

## Shape

```mermaid
flowchart LR
  browser[Browser]
  subgraph instances[Application instances: one or more]
    web[Web app files]
    api[API]
  end
  platform[(Platform database)]
  shard1[(Shard 1)]
  shard2[(Shard 2)]
  buckets[Tenant file buckets]
  browser -->|page load| web
  browser -->|/api/...| api
  api --> platform
  api --> shard1
  api --> shard2
  api --> buckets
  browser -.->|short-lived link| buckets
```

Each application instance runs one Node process that can serve any tenant.
Instances share the databases and tenant file buckets. There is no background
worker. A person starts work such as a recurring journal through a request.

### Backend for Frontend

The API serves only the web app. Each read returns what its screen needs in one
response. The server validates requests, enforces rules, and computes totals
and states. The browser can check forms before submitting them.

The browser uses one origin for pages and `/api` requests.

- In production, Node serves the built web app and the API.
- In development, Vite serves the web app and proxies `/api` to Node through
  `server.proxy`. Configure Vite's URL as the application origin. The slice
  that creates `apps/web` sets the ports and variables.

The session cookie has no `Domain` attribute. The API sends no CORS headers.
For writes, compare `Origin` with the configured application origin. If
`Origin` is missing, check `Referer`. Reject a mismatch or a request with
neither header.

## Databases

★ NAP has one **platform database** and one or more **shards**. Every instance
uses the same platform database. A shard holds business data, and all of a
tenant's business data is on one shard. A shard serves several tenants or is
dedicated to one. A tenant on a dedicated shard still uses the platform database
to sign in and to share profiles.

A module's `scope` says which database holds its tables; see
[Modules](#modules).

| Database | Module `scope` | Holds                                                                                                                                                   | Guarded by                                                    |
| -------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Platform | `global`       | Logins, sessions, memberships, the tenant directory, entitlements, countries, currencies, and shared profiles with their versions, links, and approvals | Capabilities and `platform/`; no row-level security           |
| Shard    | `tenant`       | Everything a tenant's business owns, including its roles, grants, role assignments, and settings                                                        | Row-level security; see [Tenant isolation](#tenant-isolation) |

- ★ Every shard has the same schema and the same migrations, so business code
  never depends on which shard it runs against.
- ★ Each database keeps its tables in one PostgreSQL schema, `public`.
  `pg-schemata` migrates one schema per run and orders modules by their foreign
  keys only inside it.
- The databases never contact each other. The API talks to each one directly.
- The tenant directory names each tenant's shard. The shard's connection details
  come from the environment.
- Napsoft is a tenant, so its client records and support tickets are on its
  shard. A customer's consent and support sessions are on the customer's shard.

### References between databases

PostgreSQL cannot enforce a foreign key between databases. A row that names a
record in another database stores the ID, or the code of a country or currency,
and the API checks it against the owning database before writing.

- A membership's ID is created on the platform. The shard uses it to tie an
  employee or contact to their roles.
- An organization on a shard stores a reference to its shared profile. The
  platform holds the tenant's link to that profile and its approvals.

When a response needs both databases, the API reads each and combines them. The
context picker, for example, reads a login's memberships from the platform, then
the person or organization each stands for from that tenant's shard.

### Shared profiles

- ★ The platform stores each version of the fields that need approval as a row
  that never changes. A tenant's approval holds a foreign key to the version it
  approved.
- Shards keep no copy of a shared profile. A posted or issued document is the
  exception: it stores the names and addresses it was made with.
- Before posting a payment, the API reads the tenant's approved version from the
  platform and compares its payment details with those the person reviewed.

### Roles

NAP uses two PostgreSQL roles.

| Role        | Used by             | May                                                                           |
| ----------- | ------------------- | ----------------------------------------------------------------------------- |
| `nap_owner` | The migrate command | Own the databases and tables, change the schema, define policies and triggers |
| `nap_app`   | The API             | Read and change rows                                                          |

`nap_app` owns nothing and has `NOBYPASSRLS`, so a fault in request handling
cannot drop a table, alter a policy, or read past one. The web process never
holds `nap_owner`'s credentials.

### Connections

A **handle** is one `pg-schemata` database object, made with `createDb()`. It
owns its own connection pool and models.

- Each instance keeps one long-lived `nap_app` handle for the platform database
  and one for each shard. Only `platform/` chooses between them, so a handler
  works in the transaction it is given.
- Every instance connects to every database. A server's connection limit must
  cover the pools of all instances together.
- A `nap_owner` handle opens for each database during a run of the migrate
  command, then closes.

### Transactions

A transaction covers one database.

- A document and its ledger entries post in one transaction. For an
  intercompany entry, that transaction covers both companies' books.
- An audit event is written in the same transaction as the change it records.
- Changing a password writes only the platform database: the login, and a new
  session token.
- Work that writes to multiple databases commits in each separately; see
  [Work across databases](#work-across-databases).

## Tenant isolation

A **tenant-owned table** is a table on a shard whose rows belong to one tenant.

★ Each one has PostgreSQL row-level security (RLS) enabled, with one policy:

```sql
CREATE POLICY tenant_isolation ON parties
  USING (tenant_id = NULLIF(current_setting('nap.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('nap.tenant_id', true), '')::uuid);
```

- `platform/` sets `nap.tenant_id` with `set_config(..., true)` at the start of
  each transaction on a shard. The setting ends with the transaction, so a
  pooled connection never carries one tenant into the next request.
- All work on tenant-owned tables runs in a transaction, reads included,
  because outside one the setting is unset.
- When the setting is unset, the policy matches no row. Reads return nothing
  and writes fail, so a missing tenant fails closed. `NULLIF` is there because
  a connection that has set the value once reads it back as an empty string,
  not as null.
- Only `platform/` sets it, once per transaction. Work for two tenants, such as
  provisioning, uses a transaction for each, even when both are on one shard.
- The API reads Napsoft staff roles and any required ticket on Napsoft's
  shard. It uses a separate transaction on the customer's shard for tenant
  data, including the impersonated user's roles when applicable.
- RLS is not forced, so `nap_owner`, as the tables' owner, sees and changes
  every row. Only the migrate command uses it.

★ **Foreign keys carry the tenant.** PostgreSQL's foreign key checks bypass RLS,
so a row could point at another tenant's record if someone guessed its ID.
Every tenant-owned table therefore has `UNIQUE (tenant_id, id)`, and a foreign
key between two tenant-owned tables includes `tenant_id`.

**Platform tables have no RLS.** They are guarded by capabilities and by
`platform/`. Where a row names a tenant, as an approval does, the owning
module's functions filter by the target tenant.

One request for a tenant's data, from cookie to response:

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant P as Platform database
  participant S as Tenant's shard
  B->>A: Request with session cookie
  A->>P: Read session, membership, tenant status, entitlements, and shard
  A->>S: BEGIN and set nap.tenant_id
  A->>S: Read roles
  A->>A: Check capability and scope
  A->>S: Read and write through models
  Note over S: The policy hides other tenants' rows
  Note over S: A trigger writes the event log
  A->>S: COMMIT
  A-->>B: Response envelope
```

A `global` module's handler runs in a transaction on the platform database.
When a capability check is required, the API reads roles from the effective
membership's shard.

If the API cannot verify access, it denies the request. A platform database
outage therefore affects every tenant.

## Work across databases

Some work must write to the platform database and to a shard, or to two shards.
The API coordinates it as an **operation** made of steps. There is no outbox and
no distributed transaction: each database commits its own step.

Work that reads several databases but writes to one is not an operation. Posting
a payment, for example, reads the platform and writes only the shard.

Each step commits in one database. A pending tenant or membership grants no
access. For a new tenant, the two shard writes use separate transactions even
when both tenants share a shard.

| Step                        | New tenant                                                                                                         | New employee with portal access                           |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| 1. Register on the platform | Reserve the tenant ID and code, assign a shard, link the profile, and mark the tenant and first membership pending | Reuse or create the login and create a pending membership |
| 2. Write the tenant's shard | Set up the tenant and first administrator                                                                          | Save the employee, membership ID, and role assignments    |
| 3. Write Napsoft's shard    | Create the Napsoft client                                                                                          | Skip this step                                            |
| 4. Activate on the platform | Activate the tenant and first membership                                                                           | Activate the membership                                   |

- ★ **Each step records its completion** in the transaction that saves its
  changes. If the response is lost, the record still shows the step finished.
  The record also names the records the step created, so Cancel can tell them
  from existing ones the setup reused.
- **Retry** reuses the operation's ID. It first checks the activation step and
  is refused if Cancel has marked it cancelled. Otherwise it skips the steps
  recorded as complete. A unique constraint lets only one of two retries save a
  step.
- **Cancel** follows the rules in
  [Unfinished setup](requirements.md#unfinished-setup). It records its own steps,
  so one that stops partway can be finished.
- **Cancel stops a Retry that is still running.** Before archiving anything,
  Cancel records each unfinished step as cancelled, starting with activation.
  The unique constraint then keeps the Retry from saving that step, and the
  Retry stops. If activation is already recorded, Cancel is refused.

Any other work that writes to multiple databases, such as archiving a tenant and its
Napsoft client, is also an operation.

## Modules

A module owns its tables, models, rules, routes, and screens.

- Only the owning module writes to a table.
- A module may read any table in its own database, in a join or through a model,
  so a list can show names from other modules in one query.
- No join crosses databases. A `tenant` module reads platform records through
  the owning module's public functions.
- A foreign key may point to another module's table in the same database.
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
  lib/               constants and plain functions any API code can import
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
no edits to the framework. `platform/` owns the event log and completed-step
tables in every database, and the idempotency key table on each shard.

| Module                | Scope  | Entitlement | Owns                                                                                       |
| --------------------- | ------ | ----------- | ------------------------------------------------------------------------------------------ |
| `admin-tenancy`       | global | always      | Logins, sessions, the tenant directory, memberships, entitlements, provisioning operations |
| `shared-profiles`     | global | always      | Shared profiles, their versions, addresses, links, approvals, profile managers             |
| `reference-data`      | global | always      | Countries and currencies                                                                   |
| `access-control`      | tenant | always      | Roles, grants, role assignments                                                            |
| `business-directory`  | tenant | always      | Parties, emails, phones, addresses, designations, labels, tax ID formats                   |
| `tenant-settings`     | tenant | always      | Settings, member profiles, files, numbering, payment terms, approval rules                 |
| `support`             | tenant | always      | Tickets, consent, support sessions                                                         |
| `companies`           | tenant | entitled    | The tenant's companies, their parents, tax IDs, and addresses                              |
| `catalog`             | tenant | entitled    | Products, materials, vendor SKUs and prices, assemblies                                    |
| `cost-codes`          | tenant | entitled    | Cost categories and activities                                                             |
| `projects`            | tenant | entitled    | Projects, components, project members, operational changes                                 |
| `estimating`          | tenant | entitled    | Estimate templates, versions, cost inputs, bids                                            |
| `sales`               | tenant | entitled    | Opportunities, quotes, buyer selections                                                    |
| `contracts`           | tenant | entitled    | Agreements, versions, amendments, change orders, billing milestones                        |
| `scheduling`          | tenant | entitled    | Activities, dependencies, milestones, deliverables                                         |
| `project-costs`       | tenant | entitled    | Baselines, approved changes, forecasts, variances                                          |
| `accounting`          | tenant | entitled    | Accounts, sales tax rates, periods, journals, intercompany                                 |
| `accounts-payable`    | tenant | entitled    | Purchase orders, vendor invoices, payments, credits                                        |
| `loans`               | tenant | entitled    | Loans, draws, loan payments                                                                |
| `accounts-receivable` | tenant | entitled    | Customer invoices, receipts, credits, closings                                             |
| `reporting`           | tenant | always      | Read-only reporting views                                                                  |

`module.js` exports five fields:

| Field          | Meaning                                                                                     |
| -------------- | ------------------------------------------------------------------------------------------- |
| `name`         | The module's name, as in the table above                                                    |
| `scope`        | `global` when its tables are in the platform database, `tenant` when they are on the shards |
| `entitlement`  | `always`, or `entitled` when a tenant must have the module turned on                        |
| `requires`     | The modules this one needs                                                                  |
| `capabilities` | Every `module::router::action` its routes use                                               |

The API loads every `modules/*/module.js` at startup. The web app finds each
module's screens with Vite's `import.meta.glob`. Adding a module edits no list
and no framework file.

## Authorization

★ A tenant's **code** is 3 or 4 uppercase letters or digits, starting with a
letter, such as `SAB` or `MSFT`. Role patterns store the code, so it must be
unique and cannot change. Cancelling setup releases the reserved code, so the
unique constraint leaves out tenants whose setup was cancelled. Events and
operations name a tenant by its ID, so reusing a code does not affect them.

Every route after sign-in passes these checks, in this order:

```mermaid
flowchart TD
  start([Request]) --> origin{Changes data, and not from our origin?}
  origin -->|yes| forbidden[403 FORBIDDEN]
  origin -->|no| session{Live session?}
  session -->|no| unauth[401 UNAUTHENTICATED]
  session -->|yes| login{Route manages only the session or password?}
  login -->|yes| run([Run the handler])
  login -->|no| active{Selected context inactive or pending?}
  active -->|yes| forbidden
  active -->|no| own{Route needs no capability?}
  own -->|yes| run
  own -->|no| entitled{Target tenant entitled to the module?}
  entitled -->|no| forbidden
  entitled -->|yes| match{Do the effective roles grant the capability?}
  match -->|no| forbidden
  match -->|yes| scope{Route's scope fits the membership?}
  scope -->|no| forbidden
  scope -->|yes| staff{Napsoft staff writing in a customer's tenant?}
  staff -->|no| run
  staff -->|yes| support{Support rules met?}
  support -->|no| forbidden
  support -->|yes| run
```

- A person can always sign out, change their password, or choose another
  context, even when the selected one is inactive or pending.
- Read the session and selected context from the platform on every request.
  A profile manager can manage the selected shared profile without a tenant
  membership or a capability; see
  [Capabilities](requirements.md#capabilities).
- For membership requests, read the membership, tenant status, shard, and
  entitlements from the platform and roles from the membership's shard.
  Napsoft staff use their Napsoft roles unless
  [impersonating a customer user](requirements.md#support). During
  impersonation, use only that user's capabilities. Never cache access checks.
- ★ **Routes are data.** Each module's `routes.js` exports a list, so
  `platform/` can run the startup checks before serving.
- ★ **Each route declares a scope**, which says how far its records can be
  narrowed:

  | Scope          | The route's records                         | A vendor's or client's membership | A project-limited membership |
  | -------------- | ------------------------------------------- | --------------------------------- | ---------------------------- |
  | `global`       | Belong to the service                       | Allowed                           | Allowed                      |
  | `tenant`       | Belong to the whole tenant                  | Refused                           | Allowed                      |
  | `organization` | Each record belongs to one vendor or client | Only its organization's records   | Allowed                      |
  | `project`      | Each record belongs to one project          | Refused                           | Only its projects' records   |

  A `global` route runs the service, so its capability takes `NAP` as the tenant
  code and no membership limit applies. Every other route's capability takes the
  target tenant's code. A tenant's screens get reference data, such as countries,
  through their own modules' routes, which call the `global` module's functions.

  A route whose records name a project must declare `project`, so a
  project-limited membership never sees another project's records through a
  wider scope. Project-limited access is a setting on the membership. A route may
  declare both `organization` and `project`, and both limits then apply.

  `platform/` applies the limits, not the handler, to lists and to single
  records. A route with no scope stops the API from starting.

- ★ **Scope on a route is separate from scope on a module.** The module's says
  where data is stored; the route's helps decide who may use it. A route of a
  `global` module declares whichever scope fits its operation:

  | Operation                       | Writes to                                   | Who may do it                                |
  | ------------------------------- | ------------------------------------------- | -------------------------------------------- |
  | Provision a tenant              | Platform, customer shard, and Napsoft shard | Napsoft                                      |
  | Assign a shard                  | Platform                                    | Napsoft                                      |
  | Manage entitlements             | Platform                                    | Napsoft                                      |
  | Create an employee's membership | Platform and shard                          | A tenant administrator with the capability   |
  | Approve a vendor's changes      | Platform, and the shard on first approval   | A tenant's user with the capability          |
  | Change one's own password       | Platform                                    | The signed-in person, giving the current one |
  | Edit a managed shared profile   | Platform                                    | That profile's manager                       |

  Support rules apply to Napsoft staff writing in a customer's tenant whichever
  database the route writes to.

- **Outside records look missing.** A membership that asks for a record
  outside its organization or its projects gets `404 NOT_FOUND`, the same as
  for a record that does not exist.
- **A report names its module.** A `reporting` route says which module it
  reports on, and the entitlement check uses that module.

## Deployment stages

Each stage starts when its condition is met. None changes business code.

| Stage                   | When                                                 | Change                                                                                                                                                                                                                                  |
| ----------------------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Development          | Before launch                                        | One local PostgreSQL server holds the platform database and two shards. Test isolation, and retries after a lost response                                                                                                               |
| 2. First production     | Launch on Render                                     | One application instance. The platform database and the first shard share [one PostgreSQL instance](https://render.com/docs/postgresql-creating-connecting#adding-multiple-databases-to-a-single-instance). Test recovery before launch |
| 3. Application capacity | Traffic or uptime requires it                        | Add application instances behind a load balancer                                                                                                                                                                                        |
| 4. Shard capacity       | Load, restore time, or isolation requires it         | Register another shard and direct new tenants to it                                                                                                                                                                                     |
| 5. Platform capacity    | Platform queries compete with tenants' business work | Move the platform database to its own server                                                                                                                                                                                            |
| 6. Operations           | Administration by hand becomes unreliable            | Automate routine provisioning and recovery checks                                                                                                                                                                                       |

Our initial capacity planning assumption is 500 to 1,000 tenants per shared
shard. Use measured load and recovery time to decide when to add a shard.

## Migrations

- Each module owns its migrations. Migrations never run at startup.
- Migrations use `pg-schemata`'s registry mode, which runs a module's
  migrations in the order listed and orders modules by their foreign keys.
- The platform database gets the `global` modules' migrations, and every shard
  gets the `tenant` modules'.
- `npm run db:migrate` migrates the platform database, then each shard, as
  `nap_owner`. Each database records what it has applied, so running the command
  again finishes a run that stopped partway.
- `pg-schemata` records a hash of each applied migration and refuses to run if
  one has changed. The hash misses an edit to a table's schema object, so NAP
  puts a hash of those objects in the migration's description, which it covers.
  Until the first release, a module's first migration is
  edited in place, so `npm run db:reset` drops and recreates the development
  databases, platform and shards, instead of migrating forward. The tests
  create and drop their own databases.

**The isolation step.** After a database's migrations, and in the same
transaction, the command runs one step in `platform/`. It covers every table in
the database except `pg-schemata`'s migration tracking, which only `nap_owner`
uses. It:

1. Grants `nap_app` the right to read and change rows, and revokes anything
   more. On `events` it grants only insert and select.
2. On a shard, enables RLS and creates the policy on each tenant-owned table:
   every table of a `tenant` module, and `platform/`'s own tables.
3. Stops if one of those tables has no `tenant_id` or has any other policy.
4. Attaches the event log trigger; see [Event log](#event-log).
5. Attaches the posted-record trigger to each table with a `posted_at`
   column; see [Posted records](#posted-records).
6. In any database, stops if either trigger is disabled or altered.

Because the step looks at the tables that exist, not at what each migration
remembered to do, a new table cannot miss isolation, the event log, or the
posted-record rule.

## Audit and operations

### Event log

- Every database has an `events` table, written by one trigger function.
- On a shard, `events` is tenant-owned, so the API reads and writes only the
  current tenant's events.
- The trigger function runs with the rights of the role making the change, so a
  shard's policy also covers the event.
- An event takes the tenant named on the changed row. On the platform, a row
  that names none, such as a login, gives its event Napsoft's tenant.
- The actor, the request ID, and the support session, if any, come from
  transaction settings that `platform/` sets beside `nap.tenant_id`.
- The support log is the events, in either database, that carry one of the
  customer's support sessions, shown with that session's staff member and ticket
  text. Nothing writes it separately.
- A denied write's own transaction rolls back, so the API records it in a
  separate transaction, in the database the route writes to. If the route
  writes to several, the event goes to the platform database.
- The trigger is on every table the isolation step covers except the three that
  `platform/` owns: `events`, the completed-step table, and the idempotency key
  table.

### Posted records

A table with a `posted_at` column holds records that are posted. One trigger
function refuses an update or delete of a row once `posted_at` is set, so no
code path can change a posted record. Corrections are new rows that reverse or
credit it.

### Secrets and configuration

- `platform/` checks the environment at startup with Zod and names the first
  variable that is missing or malformed. The API refuses to start until it is
  fixed.
- Values encrypted at rest use AES-256-GCM under `NAP_ENCRYPTION_KEY`: bucket
  secrets and tax IDs. The ciphertext starts with a key version, so the key
  can be changed later.
- A tax ID's keyed hash is HMAC-SHA-256 under `NAP_HASH_KEY`. It is taken
  over the country and the value stripped to its letters and digits, in upper
  case, so `12-3456789` and `123456789` match.

### Logs

Include the request ID in every log line, event, and error response for that
request. Omit request and response bodies and the `Cookie` and `Authorization`
headers in every environment.

### Sensitive fields

★ A field is sensitive when its name ends in `_hash` or `_ciphertext`, such as
`password_hash` and `tax_id_ciphertext`. A new table is covered by how its
columns are named, not by a list someone must update.

The event trigger and application logger omit fields with either suffix.
Never expose passwords, tokens, secrets, or full tax IDs in error messages.

A test fails if
a column's name ends in `password`, `token`, `secret`, or `tax_id`. A column
about one, such as `token_expires_at`, passes.
