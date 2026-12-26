# Conventions

★ marks a decision that is expensive to reverse once code or data depends
on it. Review those first.

## Words

Add a word to
[Words with one meaning](requirements.md#words-with-one-meaning) before using
it for something new.

## Naming

| Thing                       | Rule                                                                   | Example                        |
| --------------------------- | ---------------------------------------------------------------------- | ------------------------------ |
| Files and folders           | kebab-case                                                             | `party-addresses.js`           |
| Functions and variables     | camelCase                                                              | `findRecipients`               |
| Classes, models, components | PascalCase                                                             | `PartyAddresses`               |
| Fixed lists and codes       | UPPER_SNAKE_CASE                                                       | `PARTY_KINDS`                  |
| ★ Tables                    | Plural snake_case, no module prefix. A child carries its parent's name | `party_addresses`              |
| ★ Columns and JSON fields   | snake_case, the same name in both                                      | `legal_name`                   |
| Foreign key columns         | The singular of the table, then `_id`                                  | `party_id`                     |
| Booleans                    | Start with `is_` or `has_`                                             | `is_napsoft`                   |
| Times                       | End in `_at`                                                           | `accepted_at`                  |
| Dates                       | End in `_date`                                                         | `due_date`                     |
| Encrypted values            | End in `_ciphertext`; a keyed hash ends in `_hash`                     | `tax_id_ciphertext`            |
| Constraints and indexes     | Let `pg-schemata` name them. Where it needs a name, follow its pattern | `uidx_logins_active_email`     |
| Migrations                  | Four digits, then what it does                                         | `0001-create-tables.js`        |
| Routes                      | Plural kebab-case nouns under the module                               | `/api/catalog/v1/vendor-skus`  |
| ★ Capabilities              | `module::router::action`; the router is the route's noun               | `catalog::vendor-skus::update` |
| Error codes                 | UPPER_SNAKE_CASE, saying what is wrong                                 | `STALE_REVISION`               |
| Environment variables       | `NAP_` then UPPER_SNAKE_CASE, except `PORT` and `NODE_ENV`             | `NAP_ENCRYPTION_KEY`           |
| Branches                    | `slice/<nn>-<name>` for a slice; else `docs/`, `fix/`, or `chore/`     | `slice/01-databases`           |

Use ES modules (`import` and `export`) throughout.

Table names are unique within a database, because its modules share one schema.
A test fails if two modules in one database declare the same table.

## Database

Raw SQL is for policies, triggers, grants, and reporting views only. It lives
in a migration or in `platform/`.

Put an invariant in the database when a constraint can express it, and in the
module's `rules/` otherwise.

### Which database

Follow the module's [database scope](architecture.md#databases).

- A handler works in the transaction `platform/` opens for it. It never opens a
  connection, picks a shard, sets `nap.tenant_id`, or asks which shard it is on.
- ★ A column that names a record in another database has no foreign key. The
  module checks the value through the owning module's public function before
  writing.
- Do not copy a record into a second database to avoid reading both. Read each
  and combine them in the handler.

### ★ Writes across databases

Implement [operations](architecture.md#work-across-databases) in `application/`.

- Grant access last and revoke it first.
- Close the transaction before writing to another database.

### Every table

- ★ `id` is a `uuid` with the default `uuidv7()`, which orders IDs by
  creation time.
- Set `hasAuditFields`, as the [table template](#table-template) does, on
  every table, and `pg-schemata` adds the audit columns `created_at`,
  `updated_at`, `created_by`, and `updated_by`. The two actors are nullable
  `uuid` login IDs. Null means the system did it. They have no foreign key,
  because logins are in the platform database.

### Records people edit

They carry `revision integer NOT NULL DEFAULT 1`. An update includes the
revision the client sent in its `WHERE`, and sets the revision one higher. If
no row changes and the record exists, return `409 STALE_REVISION`.

A document and its lines save together under the document's revision. A change
to any line raises it, so two people editing one document's lines conflict, and
a change to an approved document's lines returns it for approval.

### Archiving

- Records are archived and restored, never deleted. A posted financial record
  is never archived or edited, only reversed or credited; see
  [Posted records](architecture.md#posted-records).
- A table whose records can be archived sets `softDelete: true`. `pg-schemata`
  names the column `deactivated_at`. That is the one place the database says
  "deactivated"; routes, capabilities, and screens say Archive and Restore.
- Archive with `removeWhere` and restore with `restoreWhere`.
- "Unique among active records" is a partial unique index
  `WHERE deactivated_at IS NULL`.

### ★ Tenant-owned tables

- `tenant_id uuid NOT NULL`, immutable.
- `UNIQUE (tenant_id, id)`.
- A foreign key to another tenant-owned table includes `tenant_id`.
- Unique constraints and indexes start with `tenant_id`.
- Do not write the policy, the grants, or the event trigger. The migrate
  command applies them to every table; see
  [Migrations](architecture.md#migrations).

#### Table template

Start every new table from this schema. It applies the rules above to
`party_addresses`, a tenant-owned table of records people edit that can be
archived. Keep the parts that apply to your table, and add its own columns
after `revision`.

```js
export const partyAddressesSchema = {
  dbSchema: 'public',
  table: 'party_addresses',
  hasAuditFields: {
    enabled: true,
    userFields: { type: 'uuid', nullable: true, default: null },
  },
  softDelete: true,
  columns: [
    {
      name: 'id',
      type: 'uuid',
      default: 'uuidv7()',
      notNull: true,
      immutable: true,
    },
    { name: 'tenant_id', type: 'uuid', notNull: true, immutable: true },
    { name: 'party_id', type: 'uuid', notNull: true, immutable: true },
    { name: 'revision', type: 'integer', default: '1', notNull: true },
    // The table's own columns follow.
  ],
  constraints: {
    primaryKey: ['id'],
    unique: [['tenant_id', 'id']],
    foreignKeys: [
      {
        type: 'ForeignKey',
        columns: ['tenant_id', 'party_id'],
        references: { table: 'parties', columns: ['tenant_id', 'id'] },
      },
    ],
  },
};
```

### Money

- ★ Amounts are `numeric(19,4)`. Quantities and unit rates are `numeric(19,6)`.
  Exchange rates are `numeric(19,10)`.
- ★ A currency is an ISO 4217 code in a `char(3)` column. Store it once on the
  document or company, not beside each amount.
- In code, use `big.js`, never floating point. ★ In JSON, an amount is a
  decimal string, such as `"1250.00"`.
- Rounding is defined once, in `packages/shared`: half away from zero, to the
  currency's minor units. Call it; never round by hand.
- ★ A stored amount is already rounded. Only quantities, unit rates, and
  exchange rates keep more places.
- When one amount is split across lines, round each line and give the
  remainder to the last, so the lines add up to the amount.
- A journal for a document in another currency converts each line to the
  company's currency and rounds it, except the payables or receivables line.
  That line gets whatever amount makes debits equal credits, so any rounding
  difference lands there.

### Times and dates

- A moment is a `timestamptz`, stored in UTC. In JSON it is an ISO 8601 string
  in UTC.
- An accounting or schedule date is a `date`. In code and JSON it is the string
  `YYYY-MM-DD`. The `pg` date parser is turned off, so a date never becomes a
  JavaScript `Date` and cannot shift with a time zone.

### States

A status is a `text` column with a `CHECK (status IN (...))`. Do not create a
PostgreSQL enum type: a `CHECK` is easier to change. Define the list of states
once in `packages/shared`, where the API and the web app both read it.

### Migrations

A migration creates only its own module's tables. Every shard runs the same
migrations, so a migration never names a shard or a tenant.

## API

### Routes

| To               | Use                                        |
| ---------------- | ------------------------------------------ |
| Read a list      | `GET /<things>`                            |
| Read one         | `GET /<things>/:id`                        |
| Create           | `POST /<things>`                           |
| Edit             | `PATCH /<things>/:id`, with `revision`     |
| Do anything else | `POST /<things>/:id/<action>`              |
| Act on several   | `POST /<things>/bulk/<action>`, with `ids` |

Archive and restore are actions: `POST /parties/:id/archive`.

`routes.js` exports a list. `platform/` mounts it, validates the request,
checks the capability, and wraps the response.

```js
export const routes = [
  {
    method: 'PATCH',
    path: '/parties/:id',
    capability: 'business-directory::parties::update',
    scope: 'organization',
    request: updatePartyRequest,
    response: partyResponse,
    handler: updateParty,
  },
];
```

- The standard actions are `read`, `create`, `update`, and `archive`, which
  also covers restore. A module names any other verb it needs, such as
  `post`, `approve`, or `reveal`.
- Only a `GET` route may declare `read`.
- `scope` is `global`, `tenant`, `organization`, `project`, or both of the
  last two. Choose it by who may use the route, not by which database the
  module uses; see [Authorization](architecture.md#authorization).
- A bulk action takes up to 100 records and is all-or-nothing. It returns
  each failed record with its reason.
- A handler stays thin: it calls the module's rules and models.
- **A read returns what its screen shows**, in one response; see
  [Backend for Frontend](architecture.md#backend-for-frontend). A list row
  carries the names its columns show, not only IDs. A detail carries the
  child rows and related names its screen lists. When a screen needs data no
  resource route fits, add a `GET` under the resource it centers on, such as
  `GET /projects/:id/summary`.

### Validation

Request schemas live in `packages/shared`. The web app checks a form with the
same schema before sending it. Each response has a schema too.

### ★ Envelope

```json
{ "data": { "id": "…", "legal_name": "Acme Builders", "revision": 3 } }
```

```json
{ "data": [], "page": { "next_cursor": null } }
```

```json
{
  "error": {
    "code": "STALE_REVISION",
    "message": "Someone else changed this record. Reload it and try again.",
    "details": [],
    "request_id": "…"
  }
}
```

A message names the field or rule to fix. For a validation error, `details`
lists each field and what is wrong with it.
For a bulk action, it lists each failed record and its reason.

### Errors

Codes are defined once in `packages/shared`.

| Status | When                                                                  | Code                                   |
| ------ | --------------------------------------------------------------------- | -------------------------------------- |
| 400    | The request does not match its schema                                 | `VALIDATION_FAILED`                    |
| 401    | No live session                                                       | `UNAUTHENTICATED`                      |
| 403    | The origin, context, entitlement, capability, or support check failed | `FORBIDDEN`                            |
| 404    | No such record, or one the caller may not know exists                 | `NOT_FOUND`                            |
| 409    | The request conflicts with the record's current state                 | A named code, such as `STALE_REVISION` |
| 422    | The request breaks a rule                                             | The rule's own code                    |

### Lists

- The cursor is `pg-schemata`'s `nextCursor`, encoded as base64url. Clients
  treat it as opaque.
- `limit` defaults to the member's rows-per-page setting and is at most 1,000.
- Each list names the sorts it allows. `id` is always the last sort key, so
  the order is stable.
- Archived records are left out unless the request asks for them.

### Idempotency keys

A create request that records a payment or receipt requires an
`Idempotency-Key` header so retries cannot create duplicates. Updates use
`revision` to reject retries.

- The same key with the same body returns the first response and does nothing
  more.
- The same key with a different body returns `409 IDEMPOTENCY_KEY_REUSED`.
- A key is unique per tenant, login, and route, so the same key from another
  caller or on another route is a different key.
- Keys are kept for 24 hours, in a tenant-owned `platform/` table on the shard,
  so its rows fall under the tenant policy.

## Interface

- A module's screens live in `apps/web/src/modules/<module>/`. A screen never
  imports another module's screens.
- `ui/` holds the shell, the grid, dialogs, forms, and the API client. Build a
  screen from them. When two screens need the same new thing, it moves to
  `ui/`.
- The grid in `ui/` is the only code that imports `@tanstack/react-table`.
  Lists, reports, and line entry all use this grid.
- Call the API only through the client in `ui/`. Load data in React Router
  loaders and change it in actions.
- Use no state or data library. React context holds the session and the theme,
  and nothing else.
- Keep tabs, filters, search, and the cursor in the query string, so a screen
  can be reloaded and shared.
- A form is plain MUI inputs, checked with the shared Zod schema. A server
  error's `details` marks the fields at fault.
- The session response carries the member's patterns and entitled modules. Ask
  the matcher in `packages/shared`, the same function the server uses, whether
  an action is allowed.
- Colors and fonts are defined once, in the theme in `ui/`. A screen uses no
  color literal.

## Testing

### Test locations

Each workspace keeps them in a `tests/` folder
beside `src/` that mirrors its paths, so the tests for
`apps/api/src/modules/business-directory/rules/party-addresses.js` are in
`apps/api/tests/modules/business-directory/rules/party-addresses.test.js`. Tests for the
repository's own scripts live in `scripts/tests/`.

Vitest runs every file ending in `.test.js` in a workspace's `tests/`, and
every file ending in `.test.mjs` in `scripts/tests/`. The browser journey runs under
Playwright's own runner; its files live in `apps/web/tests/` and end in
`.e2e.js`, so Vitest skips them.

### Database tests

Use the [local PostgreSQL server](../README.md#postgresql) or a throwaway
PostgreSQL 19 service in CI. Set `NAP_TEST_DATABASE_URL` to a superuser
connection for creating roles and databases. For the default local port, use

```sh
export NAP_TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres
```

If you set `NAP_PG_PORT`, use that port in the URL.

Each test file creates fresh databases. Tests spanning tenants use one
platform database and two shards. Each developer keeps a separate platform
database and two development shards in the same container. Give them distinct
names from the test databases.

### Generated module tests

Generate these checks from module declarations.

- For each route requiring a capability, deny a caller without it.
- For each tenant-owned table, verify that `nap_app` cannot read or write
  another tenant's rows.
- For each scoped route, verify the limits for a vendor's membership and a
  project-limited membership.

### Slice tests

- Test the rules, each route's success, and every refusal on the slice's page.
- For tenant routes using platform tables, verify that other tenants' rows
  stay out of reach.
- For operations across databases, simulate failure after each step and a
  lost response after commit. Verify that concurrent retries finish the
  operation without duplicates.

## Repository

- **Branches.** Create a new branch from the latest `main` for each pull
  request, including follow-up work on the same slice. Merge into `main`
  only through a pull request that passes the `checks` job. Delete the
  branch after merging.
- **Checks.** `npm run lint`, `npm run format:check`, `npm test`,
  `npm run licenses`, and `npm run build` once it exists. CI runs the same
  ones.
- **Sign-off.** Every commit needs a `Signed-off-by` line, which asserts the
  Developer Certificate of Origin (DCO): that you have the right to submit the
  change. Use `git commit -s`, or **Commit (Signed Off)** in VS Code. A commit
  hook rejects a commit without one.
- **Changelog.** Every pull request adds an entry under `## [Unreleased]` in
  `CHANGELOG.md`, saying what changed for someone using or running NAP.
  Nothing checks this automatically; the reviewer does.
- **Licenses.** A production dependency must carry a license listed in
  `.licenses-allowed.json`. To allow another
  license, add it in the pull request that brings in the dependency, and
  justify it there. A missing or unknown license fails the check.
- **Dependencies.** Add one only when the requirements name it or a slice's
  page gives the reason.
- **License header.** Each source file starts with:

  ```js
  /*
   * Copyright (c) 2026–present NapSoft, LLC.
   * SPDX-License-Identifier: AGPL-3.0-or-later
   */
  ```

- **Node.** Use the version in `.nvmrc`.
- **Diagrams.** Mermaid blocks, which GitHub renders.

## How to add a module

1. Write `docs/modules/<module>.md` and get it approved.
2. Create `apps/api/src/modules/<module>/module.js` with the module's `name`,
   `scope`, `entitlement`, `requires`, and `capabilities`.
3. Add the models in `models/` and the first migration in `migrations/`. Follow
   [Database](#database).
4. Write the rules in `rules/`, and their tests in
   `apps/api/tests/modules/<module>/rules/`.
5. Add the request and response schemas to `packages/shared`.
6. Declare the routes in `routes.js`.
7. For modules with screens, build them in `apps/web/src/modules/<module>/`.
8. Run `npm run db:reset`, the checks, and the module's main journey in the
   app.
9. Correct the module's page to match the code.

None of these steps edits `platform/` or `ui/`. If a module seems to need a
change there, the change is shared behavior: build it there first, on its own.
