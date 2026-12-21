# Build NAP

Build the first version of NAP, its code and its documentation, in this
repository.

NAP ("Not Another Program", or "Next-generation Accounting Platform") is a
project-native, multi-company enterprise resource planning (ERP) system for
construction businesses, home builders included. It carries a project from
estimate through sale, contract, schedule, cost, invoice, and payment to the
general ledger. Napsoft runs NAP as a hosted service, and each customer is a
tenant.

The measure of success is a codebase that one developer can understand and
extend. When two designs meet a requirement, choose the one with fewer moving
parts. Build no abstraction before a second use needs it, and nothing this
document does not call for.

## How to work

1. Write `docs/architecture.md` and `docs/conventions.md` before any code. They
   settle the boundaries and names that everything else depends on.
2. Build in the order given under Build order. After the first step, each is one
   or more vertical slices: migration, models, rules, API, screens, and tests
   for one usable piece.
3. Finish a slice before starting the next. Finished means lint, tests, and
   build pass, and you have run its main user journey in the app.
4. Build each slice on its own branch. When it is finished, stop with the
   changes uncommitted, so I can review them. Do not commit, push, open a pull
   request, merge, or deploy. Do not sign up for, start, or upgrade any outside
   service that can cost money. Use free local stand-ins, or ask me.
5. Keep `docs/progress.md` current: slices done, checks run and their results,
   assumptions made, and what comes next. A new session must be able to continue
   from that file alone.

This document states requirements, not every detail. Where it is silent, choose
the simplest behavior consistent with it, record the choice in
`docs/progress.md`, and continue. Stop and ask only when a choice would be
expensive to reverse and this document gives no basis for making it.

Do not leave stubs, placeholder screens, or disabled menu items. A module that
is not built does not appear. If you run out of room, stop at the end of a slice
and say what is left.

## Words with one meaning

Use each word for one concept in code, database, API, screens, and docs.

| Word            | Meaning                                                                                                                                                                                               |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tenant          | A customer of Napsoft. Napsoft bills the tenant, never its companies. Napsoft is also a tenant, marked `is_napsoft`                                                                                   |
| Login           | An email and password. One login can belong to several tenants                                                                                                                                        |
| Membership      | One login acting as one person in one tenant                                                                                                                                                          |
| Cell            | A PostgreSQL database holding the business data of one or more tenants                                                                                                                                |
| Party           | Any directory record: employee, contact, vendor, client, vendor contact, client contact                                                                                                               |
| Organization    | A vendor or a client                                                                                                                                                                                  |
| Vendor          | Who the tenant buys from: suppliers and subcontractors. A subcontractor is a vendor with a contract, not a separate kind of party                                                                     |
| Client          | Who the tenant sells to. For a home builder, the unit being sold; its buyers are client contacts                                                                                                      |
| Napsoft client  | The client record in Napsoft's own directory that stands for a customer tenant                                                                                                                        |
| Company         | A subsidiary (or standalone reporting entity) that is a distinct business organization with its own assets, liabilities, revenues, and expenses that must be tracked on separate financial statements |
| Shared profile  | The one record of a tenant's, vendor's, or client's names, tax ID, and addresses, read by every tenant that does business with it                                                                     |
| Profile manager | A login at a vendor or client that is not a tenant, allowed to edit its shared profile and nothing else                                                                                               |
| Role            | A named set of capabilities. Never used for anything else                                                                                                                                             |
| Designation     | What a contact is for: Primary, Billing, or Notifications                                                                                                                                             |
| Job             | Background work that runs in stages, such as provisioning. Construction work is a project                                                                                                             |
| Capability      | A permission in the form `TENANT::module::router::action`                                                                                                                                             |

## Architecture

### Stack

- JavaScript ES modules on the current Node LTS release, in npm workspaces.
- `apps/api`: Express.
- `apps/web`: React, Vite, React Router, and MUI with the Community DataGrid.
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

### Shape

One Node process serves the built web app, the API, and the background worker
from one origin. The browser calls only `/api/...`. It never chooses a database.

The API is a Backend for Frontend (BFF): it exists to serve this web app. Each
screen gets the data it needs in one request where practical, and business rules
stay on the server. It is not a separate service.

There are two kinds of database:

- **Admin**, one per environment: logins, sessions, tenants, cells, memberships,
  module entitlements, shared profiles, jobs, and a copy of each customer
  tenant's designated employees.
- **Cell**, one or more: everything a tenant's business owns, including its
  roles.

The split keeps each tenant's business data out of the control database and lets
one cell fail without stopping the others. Each cell stores its own ID, and the
API verifies it before using the connection. A cell that is down returns
`503 CELL_UNAVAILABLE` for its tenants only.

In a cell, every tenant-owned row has a `tenant_id`. PostgreSQL row-level
security enforces it on every tenant-owned table, using a tenant set per
transaction. The runtime database role cannot bypass row-level security or
change the schema. Migrations, and the job stages that set up a cell, use a
separate role.

### Modules

A module owns its tables, models, rules, routes, and screens, in one database.
No module reads or writes another module's tables, except that `reporting` views
read them. A foreign key may point to another module's table in the same
database. Work that spans modules lives in `application/`, named for what it
does, and calls each module's public functions.

```text
apps/api/src/
  modules/<module>/
    module.js        name, database, capabilities, entitlement type
    migrations/
    models/
    rules/
    routes.js
  application/       work that spans modules
  platform/          databases, sessions, authorization, jobs, sync, HTTP
  scripts/           operator commands
apps/web/src/
  modules/<module>/  screens
  ui/                shell, grid, dialogs, forms, API client
```

A module creates only the folders it needs. Routes mount at
`/api/<module>/v1/...`. Build shared behavior once in `platform/` and `ui/`, so
that adding a module takes a migration, models, rules, routes, and screens, with
no edits to the framework. `platform/` owns the outbox, jobs, and event log
tables.

| Module                | Database | Owns                                                                                                       |
| --------------------- | -------- | ---------------------------------------------------------------------------------------------------------- |
| `admin-tenancy`       | admin    | Logins, sessions, tenants, cells, memberships, entitlements, copies of designated employees                |
| `shared-profiles`     | admin    | Shared profiles, their addresses, links, profile managers                                                  |
| `cell-tenancy`        | cell     | Cell identity and copies of tenants, their own shared profiles, memberships, entitlements                  |
| `reference-data`      | cell     | Countries and currencies                                                                                   |
| `access-control`      | cell     | Roles, grants, role assignments                                                                            |
| `business-directory`  | cell     | Parties, emails, phones, addresses, designations, labels, tax ID formats, copies of linked shared profiles |
| `tenant-settings`     | cell     | Settings, member profiles, files, numbering, payment terms, approval rules                                 |
| `support`             | cell     | Tickets, consent, support sessions, support log                                                            |
| `companies`           | cell     | The tenant's companies, their parents, tax IDs, and addresses                                              |
| `catalog`             | cell     | Products, materials, vendor SKUs and prices, assemblies                                                    |
| `cost-codes`          | cell     | Cost categories and activities                                                                             |
| `projects`            | cell     | Projects, components, project members, operational changes                                                 |
| `estimating`          | cell     | Estimate templates, versions, cost inputs, bids                                                            |
| `sales`               | cell     | Opportunities, quotes, buyer selections                                                                    |
| `contracts`           | cell     | Agreements, versions, amendments, change orders, billing milestones                                        |
| `scheduling`          | cell     | Activities, dependencies, milestones, deliverables                                                         |
| `project-costs`       | cell     | Baselines, approved changes, forecasts, variances                                                          |
| `accounting`          | cell     | Accounts, sales tax rates, periods, journals, balances, intercompany                                       |
| `accounts-payable`    | cell     | Purchase orders, vendor invoices, payments, credits                                                        |
| `loans`               | cell     | Loans, draws, loan payments                                                                                |
| `accounts-receivable` | cell     | Customer invoices, receipts, credits, closings                                                             |
| `reporting`           | cell     | Read-only reporting views                                                                                  |

From `companies` to `accounts-receivable`, a tenant needs an entitlement to
use the module. The rest are always on. Each module names the modules it
requires: turning one on needs those on, and one that another needs cannot be
turned off. Turning a module off hides it and keeps its data.

### Moving data between databases

Databases never connect to each other; only the API connects to them. A request
may read one database and write another. A change that must be saved in two goes
through the outbox:

- The admin database and every cell each have their own `outbox` table, with the
  same columns. A change that must reach the other side writes a row to the
  outbox in its own database, in the same transaction, so both save or neither
  does.
- One worker in the API process delivers rows from every outbox. It handles one
  tenant and direction at a time under a PostgreSQL advisory lock, so several
  API processes are safe.
- Rows that copy state hold a full snapshot and a revision. Applying one is
  idempotent, and an older revision never overwrites a newer one.
- A failed delivery retries with backoff capped at five minutes. One tenant's
  failure does not delay another.

Admin sends cells copies of tenants, their own shared profiles, memberships,
entitlements, and linked shared profiles. Cells send admin portal access
requests, profile invitations and link requests with the details the tenant
typed, and the Napsoft copy of each tenant's designated employees. Temporary
passwords are hashed before they enter an outbox. Job stages (below) are the one
exception: they write directly to the cells they set up.

### Jobs

Work that runs in ordered stages, such as provisioning a cell or a tenant, uses
one `jobs` table in the admin database. Each row has a type, its target, the
current stage, a status, an attempt count, and a failure code. One runner in the
API process claims, runs, and recovers every type of job; a job type supplies
only its list of stages. Every stage can be rerun safely. A failed job stays at
its stage, and Retry resumes there.

Keep jobs and the outbox separate. An outbox row holds the latest state of one
record, so a newer row replaces an older one. A job's stages must all run, in
order.

### Conventions

- IDs are UUIDs. Rows carry created and updated times and actors. Records users
  edit also carry a `revision`; a write with an old revision returns
  `409 STALE_REVISION`.
- Records are archived and restored, never deleted. Posted financial records are
  never archived or edited, only reversed or credited.
- Money is an exact decimal with a currency code, in the database and in code.
  Never use floating point. Define rounding once.
- Store times in UTC. Accounting and schedule dates are plain dates.
- Put an invariant in the database when a constraint can express it, and in the
  module's `rules/` otherwise.
- Every response uses one envelope. Errors carry a stable code, a message that
  names the field or rule to fix, and optional details.
- Lists use cursor pages. Bulk actions take up to 100 records and are
  all-or-nothing, returning each failed record with its reason.
- Creates that start a job or move money require an idempotency key.
- Validate every request with a shared Zod schema.
- Migrations belong to modules and never run at startup. One command migrates
  the admin database and every cell; a new cell is migrated by its job. Until
  the first release, edit a module's first migration in place.

## Identity and access

### Sign-in and sessions

- Passwords are 8 to 128 characters. An administrator may set a shorter
  temporary password, which the person must replace at first sign-in before
  reaching anything else.
- Sessions live in PostgreSQL. The browser holds an opaque token in a cookie
  that is `HttpOnly`, `SameSite=Lax`, and `Secure` in production; the database
  holds only its hash. Sessions end after 30 idle minutes or 12 hours. A login
  may have ten; an eleventh ends the oldest. Sign-in, password change, and
  changing context replace the token.
- Throttle failed sign-ins over 15 minutes: lock the pair of email and network
  address at 5 failures, the account at 20, and the network address at 100, with
  short growing delays before the last two. A browser that signed in before is
  exempt from the account lock, so an attacker cannot lock someone out. Every
  rejection reads the same and takes the same time.
- State-changing requests must come from the application's own origin, checked
  by the `Origin` header, then `Referer`.
- When a session ends in one tab, every tab of that browser returns to sign-in
  and can resume where it was.

### Choosing what to act as

After sign-in, a login picks one context: a membership, or a shared profile it
manages.
With only one, skip the choice. The picker groups memberships by tenant and
shows the person or organization each stands for. A login may hold several
memberships in one tenant, for example as a contact of two clients. The session
uses the roles of the selected membership only.

Napsoft staff whose roles reach other tenants can also pick a customer's tenant.
They keep their Napsoft membership and its roles.

### Capabilities

- Each route declares one `module::router::action`. The server adds the target
  tenant's code to form the required capability. The API refuses to start if a
  protected route has no declared capability, or if `read` is used on a route
  that changes data.
- Roles hold patterns. Any part can be `*`. A tenant `*` never matches Napsoft;
  reaching Napsoft takes its code, `NAP`.
- The target tenant must be entitled to the module, whatever the pattern.
- Roles live in the tenant's cell and attach to memberships. Napsoft staff use
  their Napsoft roles in whichever tenant they work.
- Every route after sign-in needs a session and a capability, with two
  exceptions that need only a session: a person's own session and member
  profile, and the shared profile a profile manager has selected.
- No role or user bypasses the check, including `platform_admin`.
- If a lookup fails during the check, deny the request.
- A change to a role, membership, or entitlement applies to the next request.

| Seeded role      | Where        | Grants                                                                              |
| ---------------- | ------------ | ----------------------------------------------------------------------------------- |
| `platform_admin` | Napsoft      | `*::*::*::*`, `NAP::*::*::*`                                                        |
| `support`        | Napsoft      | `*::*::*::read`, `*::admin-tenancy::users::impersonate`, `NAP::support::tickets::*` |
| `tenant_admin`   | Every tenant | `<CODE>::*::*::*`                                                                   |

Seeded roles cannot be changed. Tenants add their own. People can grant only
what their own patterns cover. The last `tenant_admin` of a tenant and the last
`platform_admin` cannot be removed.

Records about tenants, such as provisioning, cells, and entitlements, are
Napsoft's, so they use `NAP` capabilities.

### Support

- Napsoft staff have no special mode; their roles decide what they can read.
- A `platform_admin` can write in a customer's tenant only under an open ticket.
- A `support` user can write there only by impersonating one of its users, with
  an open ticket and consent from that user or a `tenant_admin`. While
  impersonating, only that user's capabilities apply.
- Every such write goes to a support log in the customer's cell, with the staff
  member, the customer-facing ticket text, and the values before and after. The
  tenant's administrators can read it.
- Tickets live in Napsoft's cell. Consent, support sessions, and the log live in
  the customer's cell, and a session keeps its own copy of the ticket text.

## Running the service

Napsoft staff work from Tenants, Cells, Portal Users, and Sessions screens.

- **Bootstrap.** A command creates the Napsoft tenant, its shared profile, its
  first cell, and its first login, which holds `platform_admin`. It runs the
  same job stages as the screens. That login is for setup and recovery and has
  no employee record.
- **Cells.** Napsoft adds cells as it needs them, separately from adding
  tenants. One cell can hold many tenants. Registering a cell queues a job:
  create the database, migrate, load reference data, verify identity, enable. No
  restart is needed: the admin database holds the cell's connection details,
  encrypted with a key from the environment. Support a local PostgreSQL server
  and Render behind one small interface. Request version 19 explicitly when
  creating a Render database; Render defaults to 18. When reference data
  changes, an operator rolls it out to existing cells.
- **Provisioning a tenant.** The operator assigns the tenant to an existing,
  enabled cell; provisioning never creates one. Ask for legal name, optional
  "doing business as" (DBA) name, code, cell, location address, and the first
  administrator's name, email, phone, and temporary password. One job creates
  the shared profile, the Napsoft client, the cell copies, the seeded roles and
  labels, and the administrator as an employee who holds `tenant_admin` and all
  three designations. The address becomes the default location and bill-to. The
  tenant can be selected only once all of it is in place. Napsoft clients are
  created only this way. A tenant never changes cells. If the business already
  has a shared profile, the operator picks it instead of typing the details. The
  tenant's users then edit it, and its profile managers lose access.
- **Entitlements.** Turn a module on or off for a tenant. Each tenant has only
  the modules its business needs; there are no tiers or plans. Pricing and
  billing tenants for modules are out of scope.
- **Portal Users.** See a login's memberships. Reset its password, unlock,
  disable, or enable it. Resetting or disabling ends its sessions.
- **Sessions.** List, filter, and revoke, one or many.

Archiving a tenant also archives its Napsoft client.

## Shared profiles

Businesses get bought, renamed, and moved. When each customer keeps its own copy
of a vendor's details, some miss the change and pay the wrong place. In NAP, a
business keeps one shared profile of itself, and everyone who does business with
it reads that profile.

A shared profile holds the legal name, DBA name, tax ID, addresses, and, for a
US business, its tax classification from IRS Form W-9: sole proprietor,
partnership, C corporation, S corporation, or a limited liability company (LLC)
with how it is taxed. Every tenant has one, Napsoft included, edited by the
tenant's own users on their Shared Profile screen. A vendor, or a client with
its own tax ID, has one once someone there accepts an invitation. A home buyer
client without its own tax ID stays private to the tenant. A tenant's companies
have none; see Companies.

Each tenant keeps its own private details about an organization: contacts,
organization emails and phones, designations, labels, and account owner.

**Joining**

1. A tenant adds a vendor, types its details, and invites someone there with a
   temporary password.
2. Until that person accepts, the tenant uses and edits what it typed.
3. Accepting creates the shared profile from the latest of those details and
   links the tenant's organization to it. A shared profile must have a tax ID.
   If the tax ID or classification is missing, the person enters it while
   accepting, and it waits for the tenant's approval. The tenant can no longer
   edit the shared details; trying returns `409 PROFILE_MANAGED`.
4. When another tenant enters the same tax ID, that business's profile managers
   get a link request. The tenant keeps using what it typed and sees nothing of
   the shared profile until a profile manager confirms. The same happens when
   two tenants invite one business and the second invitation is accepted.

One active shared profile may hold a tax ID. When the business is itself a
tenant, its users who can edit the Shared Profile screen do what a profile
manager does here.

**Changes**

| Change                                                             | Effect for each linked tenant       |
| ------------------------------------------------------------------ | ----------------------------------- |
| Legal name, DBA name, tax ID, tax classification, remit-to address | Waits until that tenant approves it |
| Any other address                                                  | Applies at once, with a notice      |
| Anything on Napsoft's own profile                                  | Applies at once                     |

- A tenant sees current and proposed values side by side, and approves or
  rejects with a reason. The business sees who has approved, who is waiting, and
  why anyone rejected.
- Approval covers the latest version. Approving an older one returns
  `409 CHANGE_SUPERSEDED`.
- Each tenant decides for itself. Its copy keeps the last approved values until
  it approves, and payments use that copy. After a rejection, the old values
  stay. The tenant can still approve that version later, unless the business has
  made a newer change, which then waits for approval instead.
- A new link starts with the names, tax ID, tax classification, and remit-to
  waiting for approval, so an impostor who joins first cannot redirect a
  payment. The tenant that sent the invitation approves only what was entered
  while accepting, because the rest started from its own details.
- Napsoft approves its customers' changes the same way, on the Napsoft client.

**Buyouts.** A profile manager marks the business as now part of another, named
by tax ID, and a profile manager there confirms. Each tenant then approves
moving its organization to the new profile, keeping its contacts. A tenant
linked to both businesses archives one of its two organizations to approve. The
old profile stays active until every tenant has moved. A tenant's own profile
cannot become part of another. When a tenant is bought, by another tenant or by
a business that does not use NAP, merging the two is a migration the new owner
plans, and is out of scope.

**Profile managers.** A profile manager can invite others. A business that is not
a tenant always keeps at least one. If the only one has left, a Napsoft operator
names another and records the reason.

Shared profiles live in the admin database, the only one every cell syncs with.
Edits and approvals are written there, and each linked cell receives a copy of
the values its tenant has approved.

## Business directory

- A party is an employee, contact, vendor, client, vendor contact, or client
  contact, and never changes kind. Each has emails, phones, and addresses, with
  at most one primary of each. An employee must have a primary email.
- Tenants define labels for emails, phones, and addresses, and tags for people.
  Labels never drive behavior.
- Phones are stored in E.164, the international format, and displayed in the
  tenant's local style.
- A tax ID has a tenant-defined format per country, such as `###-##-####`. It is
  stored encrypted, with a keyed hash for matching and its last four characters
  for display. Revealing one is recorded and needs its own capability, whose
  action is not `read`, so support's read access does not include it. A full
  value never reaches a log or event, and reaches an outbox row only as
  ciphertext.
- A vendor has its own tax ID, optional until its shared profile is created.
- Each tenant keeps its own 1099 flag on a vendor, for the IRS form that reports
  payments to contractors. The tax classification sets the default: off for a C
  or S corporation, or an LLC taxed as one, and on for the rest. The tenant can
  override it. A flagged vendor with no tax ID shows a warning.
- A client has its own tax ID or names one of its contacts as primary tax
  contact. Vendor contacts have none. No two records of the same kind share one,
  except client contacts.
- Saving an email, phone, or address that another record has warns and names the
  record, then allows it.

**Designations.** Vendor and client contacts may be Primary or Billing. A
customer tenant's employees may be Primary, Billing, or Notifications, and the
tenant always has at least one of each. Napsoft reads a copy of those employees
on the Napsoft client and keeps no contacts of its own there.

**Address purposes.** An organization's address can be a location, a bill-to,
or, for a vendor, a remit-to, with one default per purpose. A bill-to address
says how invoices arrive: email, mail, or portal.

**Who receives an invoice.** One function answers this for every module. With no
bill-to address named, use the default bill-to, then the default location, then
the primary address. Use the Billing contacts assigned to that bill-to address.
Without any, use the Billing contacts for the whole organization; without those,
the Primary contacts. A contact marked to be copied on all invoices is always a
copy, never the main recipient. An organization's shared mailbox can be a
Billing contact. A Billing contact must have what the delivery method needs: an
email address, or portal access.

**Account owner.** Each organization may name one of the tenant's employees as
responsible for it.

**Portal access.** A tenant turns access on for a person by choosing roles and a
temporary password. The login is created, or reused with its password unchanged,
and the roles apply when the person first signs in. A person's primary email
cannot change while access is on. Show whether access is requested, invited, on,
off, or failed. Turning access off ends that person's sessions and keeps their
roles for later. People cannot remove their own access, and an administrator's
role must be removed before their access. Contacts on a Napsoft client never get
access.

**Vendors and clients in the portal.** They use the same routes and screens as
everyone else, limited on the server to their own organization's records. Roles
decide the rest. A client can see its quotes, contracts, change orders, and
invoices, and make its buyer selections. A vendor can submit bids and invoices,
and see its orders and payments.

## Settings

- Tenant settings: default country, currency, time zone, and rows per page.
  Members may override time zone and rows per page for themselves. Define every
  setting once in `packages/shared`.
- A tenant connects its own S3-compatible bucket for files. Test the connection
  before saving, encrypt the secret, and serve files through short-lived links.
  Without storage, the app still works and upload controls are hidden.
- Light and dark logos for the tenant, and a profile image for each member.
- Document numbering per company and document type. A posted document gets
  its number when it posts, so the sequence has no gaps.
- Payment terms, such as net 30 or 2/10 net 30.
- Approval rules by document type, amount, and project: who must approve, and in
  what order. Estimating, purchasing, change orders, invoices, and payments all
  use one approval service. Where a rule applies, no one approves their own
  request. Where none does, anyone with the document's approve capability may,
  its author included. Editing an approved document returns it for approval. One
  that is executed, issued, or posted cannot be edited, nor can an approved
  estimate version.

## Work and money

Every business document below has a number, a status with defined transitions, a
history, attachments, and an owner. Project, cost code, and company are the
three dimensions shared by costs, commitments, and ledger lines.

**Companies.** A tenant has one or more, each with a base currency and its own
books. A company may have a parent company, which wholly owns it; the chain
never loops. A builder might own one company per project.

- A company can have its own names, tax ID, and addresses. Any it lacks come
  from the tenant's shared profile.
- The tenant alone manages these details. They are never part of a shared
  profile, and changing them needs no approval from Napsoft or anyone outside.
- Every business document belongs to one company and shows its details.
- Companies in one tenant are never each other's vendors or clients. They deal
  through intercompany entries; see Accounting.

**Catalog.** Products and materials with units of measure. Vendor SKUs map a
vendor's item to a material, with dated prices. Importing a vendor's price list
proposes matches for a person to confirm. An assembly is a list of materials and
quantities, such as one interior wall per linear foot, and may contain other
assemblies but never itself.

**Cost codes.** Categories, such as labor, material, subcontract, equipment, and
overhead, and the activities under them. A code in use can be archived, not
removed.

**Projects.** A project belongs to a company and breaks into components,
such as phases, buildings, lots, and units. A unit for sale ties to its client.
Members of a project have a responsibility on it. A person with project-limited
access sees only their projects. Operational changes record what changed in the
work, who asked, and what it affects; a change to the price or scope of an
agreement becomes a change order.

**Estimating.** Build an estimate from a template, catalog items, assemblies,
and cost codes, with quantity, unit cost, waste, markup, and contingency.
Collect and compare vendor bids, and select one per package. Versions are kept,
and an approved version cannot change. Releasing an approved estimate creates
the project, if there is none, and its cost baseline.

**Sales.** Opportunities move through stages to won or lost. Quotes come from an
estimate or a unit price, with versions and an expiry. Buyer selections are
options and upgrades with prices, allowances, and cutoff dates. An accepted
quote becomes a draft contract.

**Contracts.** Agreements with clients and with subcontractors. An executed
version cannot change; an amendment makes a new one. Executing means recording
the signature date and attaching the signed copy. Change orders adjust scope,
price, and dates once approved. Billing milestones or a schedule of values drive
billing. Retainage, the share held back until completion, is set here.

**Scheduling.** Activities with durations, dependencies, working calendars, and
assignments. Show the critical path, and keep a baseline to compare with actual
dates. Reject circular dependencies. Completing a schedule milestone or
deliverable can make a billing milestone billable.

**Project costs.** For each project, component, and cost code, show the original
budget, approved changes, current budget, committed cost, actual cost, forecast
to complete, and variance. Compute the figures from orders, contracts, and
posted entries; a person enters only the forecast. A cost one company pays for
another's project counts once. Labor cost comes from journals, since payroll is
out of scope.

**Accounts payable.** Purchase orders, receipts, vendor invoices, credits, and
payments. Match an invoice to its order and receipt, and hold differences
outside tolerance for review. Warn on a duplicate vendor invoice number.
Subcontractor invoices respect the contract and hold retainage. Payments cover
one or many invoices, take earned discounts, and go to the remit-to address the
tenant has approved. Show a pending change to that address before anyone pays.
Export payments for check printing, or record one made at the bank. NAP moves no
money and stores no vendor bank details.

**Accounts receivable.** Invoices from billing milestones, a schedule of values,
or direct entry. Receipts apply to one or many invoices, or stay unapplied.
Credits, retainage billing, statements, and aging. Deliver invoices to the
recipients the directory returns, by the bill-to address's method, and record
each delivery. Email goes through one small adapter, used only for invoices and
statements.

**Loans.** A loan belongs to one company, names its lender, and finances that
company's projects or units. Track its limit, interest rate, draws, payments,
and balance. Interest accrues on the drawn balance and is tracked apart from
principal. Each payment splits between interest and principal, and a payoff
includes the interest owed to that date. A draw is debt, never income.

**Closings.** The sale of a unit posts from one closing form. It splits the sale
price into loan payoffs, closing costs, and a receivable for the rest, and moves
the unit's cost to cost of sales. Custom builds are invoiced from contract
milestones instead.

**Accounting.**

- Double-entry books per company, with a chart of accounts and fiscal periods
  that open and close.
- Every journal balances, in the database and in code. Payables and receivables
  reach the ledger only by posting through this module, in the same transaction
  as the document.
- A posted entry never changes. Corrections reverse it. Nothing posts to a
  closed period.
- Any two companies in a tenant can transact. One intercompany entry posts
  balanced entries in both books, through due-to and due-from accounts. One
  company can pay bills for another and charge them on at cost, with any fee as
  a separate line.
- Bank reconciliation, recurring and reversing journals, and year-end close.
  Opening balances are a journal.
- Invoice lines can carry a sales tax rate that the tenant maintains. Tax posts
  to its own account.
- A document in another currency keeps its rate, entered by hand, and records
  the realized gain or loss.

Quotes, contracts, orders, invoices, statements, and payments can be saved as
PDF. Every issued invoice, order, and payment keeps the names and addresses it
was made with. Later changes to a shared profile or a company never
alter it.

**Reporting.** Trial balance, balance sheet, income statement, cash flow,
general ledger detail, payables and receivables aging, project cost,
profitability by project, commitments, and backlog. Filter by company, period,
and project. Figures drill down to their source documents, tie to the ledger,
and export to Excel. Home shows a short dashboard of what needs the member's
attention: approvals, pending shared profile changes, overdue invoices, and
projects over budget.

**Rollup.** A financial statement can cover one company, a parent with the
companies under it, or any chosen set that shares a base currency. It removes
what those companies owe and charge each other, including fees still in the cost
of unsold units, and changes no company's books.

Payroll, tax filing, inventory valuation, and electronic signatures are outside
this version.

## Interface

**Layout.** A full-width header holds the menu button, the tenant's logo and
name, and the account menu. Navigation on the left has at most two levels and
collapses to icons; on a phone it opens as a drawer. There are no breadcrumbs.
People see only what their capabilities allow: hide an unavailable action, and
show a value they cannot change as plain text.

**One pattern for lists**

- A standard grid, with the search, filters, and **New** button in the page
  header.
- Each row has a ⋮ menu. Checkboxes appear only where an action applies to
  several rows, and bulk actions appear in the header once rows are selected.
- Active and Archived are tabs, kept in the URL, for records that can be
  archived.
- Filters open in a popover, and active ones show as removable chips.

**One pattern for records**

- Selecting a name opens its detail, the only place it is edited. A pencil
  beside each section opens a small dialog for that section.
- **New** asks only for what the record cannot exist without, then opens its
  detail.
- Directory and settings records open in a dialog. Documents with lines, such as
  estimates and invoices, open as a page.
- Archiving, revoking, and disabling ask first, in one sentence. Restoring does
  not.
- Success is a brief notice. Errors stay until resolved and name what to fix.

**Line entry.** Estimates, budgets, journals, and price lists use one
spreadsheet-style editor with keyboard movement, copy and paste from Excel, and
errors shown in the cell.

**Words.** Screens do not explain themselves or repeat what is already visible.
Use one name per action everywhere: New, Edit, Archive, Restore, Disable,
Enable, Log out.

**Look.** Plain, dense, and quiet. Inter for text and JetBrains Mono for figures
and codes, 4px corners, light and dark themes. The wordmark is `nap.` at the
bottom of the navigation.

| Use                            | Light     | Dark      |
| ------------------------------ | --------- | --------- |
| Primary fill, under white text | `#2F3E52` | `#4F6B8C` |
| Primary text and icons         | `#2F3E52` | `#698BB8` |
| Page                           | `#FAFAF7` | `#0B0F14` |
| Card                           | `#FFFFFF` | `#131923` |
| Text                           | `#1A2332` | `#E8ECF2` |
| Secondary text                 | `#5A6475` | `#9AA4B4` |
| Border                         | `#898F9D` | `#636C7C` |
| Success                        | `#15803D` | `#22C55E` |
| Warning text                   | `#B45309` | `#F59E0B` |
| Error                          | `#B91C1C` | `#EF4444` |

Gold, `#F4B000`, appears in three places only: the dot in the wordmark, the
active navigation marker, and the rule above a report's totals. Meet WCAG 2.2
AA: keyboard access throughout, visible focus, and no meaning carried by color
alone.

## Audit and operations

- Each database keeps an append-only event log, written in the same transaction
  as the change, with actor, tenant, record, and before and after values. The
  runtime role cannot update or delete events. Denied writes are recorded too.
- Passwords, tokens, secrets, and full tax IDs never appear in logs, events, or
  error messages.
- Secrets come from the environment. The API refuses to start without them.
- `/health/live` reports the process, and `/health/ready` reports the admin
  database.
- Shutting down finishes requests and the current job stage before closing
  connections.
- Continuous integration runs lint, format, tests, build, and a license check.
  Include a Render Blueprint and a guide to production setup.

## Tests

Test rules as plain functions, and test routes and isolation against a real
PostgreSQL server. Do not mock the database. These must be proven:

- One tenant cannot read or write another's rows, through the API or directly as
  the runtime role.
- Every route denies a caller without its capability.
- A vendor's or client's login sees only its own organization's records.
- Sync survives a cell outage, a repeated delivery, and deliveries out of order.
- Provisioning resumes after a failure at each stage.
- With two tenants linked to one vendor, a remit-to change reaches only the
  tenant that approved it, and payments follow.
- Journals balance, closed periods refuse entries, and payables, receivables,
  and project costs agree with the ledger.
- A rollup removes what its companies owe and charge each other.
- A closing balances, pays down the right loan, and leaves the right receivable.
- One journey runs end to end in the browser: provision a tenant, add a client,
  estimate, quote, contract, order, invoice, pay, bill, receive, and read the
  resulting reports.

## Documentation

Write for an engineer joining the project. State what is true and why, once, in
the document that owns it. Use short sentences, define terms, and cut anything
the reader does not need.

| File                           | Contents                                                                       |
| ------------------------------ | ------------------------------------------------------------------------------ |
| `README.md`                    | What NAP is, how to run it, and where things are                               |
| `docs/architecture.md`         | Databases, modules, sync, jobs, tenant isolation, authorization, with diagrams |
| `docs/conventions.md`          | Naming, API, database, interface, and testing rules, and how to add a module   |
| `docs/modules/<module>.md`     | Purpose, tables, rules, states, capabilities, routes, and screens              |
| `docs/workflows/<workflow>.md` | Work that spans modules: the steps, and what happens when each fails           |
| `docs/operations.md`           | Development setup, production setup, and recovery                              |
| `docs/progress.md`             | Slices done, results, assumptions, and what is next                            |

Write `architecture.md` and `conventions.md` in full at the start. Write each
module or workflow document at the start of its slice, and stop for my approval
before writing the slice's code. Correct the document before the slice is
finished.

## Build order

1. Repository, tooling, both databases, migrations, isolation, and the module
   framework
2. Cells, jobs, sync, reference data, and the bootstrap command
3. Sign-in, sessions, context selection, and the application shell
4. Roles, capabilities, and entitlements, adding `platform_admin` to bootstrap
5. Tenant settings, shared profiles, and the business directory, adding
   Napsoft's own shared profile to bootstrap
6. Tenant provisioning, portal access, and the Napsoft screens
7. Joining, approvals, and buyouts for shared profiles
8. Support
9. Companies, files, numbering, payment terms, and the approval service
10. Catalog and cost codes
11. Projects, estimating, and cost baselines
12. Accounting core: accounts, periods, journals, and posting
13. Sales and contracts
14. Scheduling
15. Accounts payable, then accounts receivable
16. Intercompany
17. Project costs: commitments, actuals, and forecasts
18. Loans and closings
19. Reconciliation and year-end close
20. Reporting, rollup, and the Home dashboard

Until Home exists, sign-in opens the first screen the person can use.

When you stop, report what works, what you tested and the results, the
assumptions that most need review, and what remains.
