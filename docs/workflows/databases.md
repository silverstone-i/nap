# Databases, migrations, and isolation

This slice builds the shared database code in `platform/`: connections,
transactions, migrations, the isolation step, the event log, and completed
steps. It has no routes, screens, or business tables. The
[architecture](../architecture.md#databases) says why there are several
databases. This page says how the code works with them.

## Workspace

The root `package.json` lists `apps/*` and `packages/*` as npm workspaces. This
slice creates `apps/api` only.

```text
apps/api/
  src/lib/
    columns.js           columns shared by every module's tables
  src/platform/
    config.js            reads and checks the environment
    database/
      handles.js         opens and closes the connection pools
      context.js         holds the running transaction's context
      transactions.js    opens a transaction and sets its context
      migrate.js         migrates and isolates one database, or all of them
      isolation.js       grants, policies, and triggers
      create-tables-migration.js
      steps.js           runs an operation's step once
      local-server.js    superuser work on a development or test server
      reset.js           recreates the development databases
      errors.js          describes a database error
      models/            events, operation_steps
      migrations/        0001-create-tables.js
  src/scripts/           db-migrate.js, db-reset.js
  tests/                 mirrors src/, plus helpers/
```

| Root command         | Does                                                           |
| -------------------- | -------------------------------------------------------------- |
| `npm run db:reset`   | Creates the development databases, or drops and recreates them |
| `npm run db:migrate` | Migrates and isolates the platform database, then each shard   |
| `npm run build`      | Runs each workspace's build script, where it has one           |
| `npm test`           | Runs every workspace's tests and the repository's script tests |

Each workspace is a Vitest project. `npx vitest run --project scripts` runs the
script tests without PostgreSQL.
CI adds a PostgreSQL 19 service for the database tests and a build step. The
build has nothing to do until `apps/web` exists.

`apps/api` depends on `pg-schemata` and `zod`, both named in the
[stack](../architecture.md#stack).

## Names and connections

| Database | Development    | Connection variable, as `nap_app` | Connection variable, as `nap_owner` |
| -------- | -------------- | --------------------------------- | ----------------------------------- |
| Platform | `nap_platform` | `NAP_PLATFORM_DATABASE_URL`       | `NAP_PLATFORM_OWNER_DATABASE_URL`   |
| Shard 1  | `nap_shard_1`  | `NAP_SHARD_1_DATABASE_URL`        | `NAP_SHARD_1_OWNER_DATABASE_URL`    |
| Shard 2  | `nap_shard_2`  | `NAP_SHARD_2_DATABASE_URL`        | `NAP_SHARD_2_OWNER_DATABASE_URL`    |

★ A shard is known by its number, which never changes and is never reused. The
number in the variable's name is the number the tenant directory will store in
slice 3. Adding a shard means adding its variables.

`config.js` requires the platform variable and at least one shard. An error
names the variable and never prints its value.

Two files at the repository root hold the development values. Git ignores both,
and each has a committed example to copy.

| File           | Read by                         | Holds                                              |
| -------------- | ------------------------------- | -------------------------------------------------- |
| `.env`         | The API, from slice 2           | The `nap_app` variables                            |
| `.env.migrate` | `db:migrate`, `db:reset`, tests | The `nap_owner` variables, `NAP_TEST_DATABASE_URL` |

The API refuses to start if its environment has a `nap_owner` variable, or if one
of its own URLs logs in as any role but `nap_app`. `nap_owner` owns the tables,
so the tenant policy does not apply to it. The migrate command's URLs must log in
as `nap_owner`. No connection variable may set `user`, `host`, or `port` in its
query string, because `pg` would use those instead of the parts that NAP checks.

### Choosing the local server

The [README](../../README.md#postgresql) covers setup with Docker or with a
PostgreSQL 19 server you already run. No code or command depends on how PostgreSQL
was installed.

- `NAP_TEST_DATABASE_URL` is a superuser login to the server's `postgres`
  database. `db:reset` and the tests use it to create their roles and databases.
- `db:reset` and the tests stop if the server is not version 19. A machine with
  two versions has them on different ports, and the wrong one is easy to reach.

## PostgreSQL roles

Roles belong to a PostgreSQL server, not to one database, so `nap_owner` and
`nap_app` are created once per server. Production servers each have their own
passwords. Development and test servers use the role's name as its password.

- `nap_owner` owns each database, and so its `public` schema. Without that,
  `pg-schemata` cannot create its tracking table.
- `nap_app` can log in and nothing else. The isolation step grants it access to
  tables.

`db:reset` and the test setup create the roles on a local server. Slice 8 covers
production. Before changing a database, `db:migrate` checks that:

- it is connected as `nap_owner`, which owns the database;
- `nap_app` exists, is not a superuser, lacks `BYPASSRLS`, `CREATEDB`,
  `CREATEROLE`, and `REPLICATION`, and is not a member of any role.

## Handles and transactions

`openDatabases(config, modules)` opens one `nap_app` handle for the platform
database and one per shard, with the models of the modules in its scope. Each pool
keeps the `pg` default of 10 connections, and waits at most 5 seconds for one.
`closeDatabases()` ends them and waits for every connection to close.

Code outside `platform/` never receives a handle. It receives a transaction from
one of two functions:

```js
await platformTransaction(context, async tx => { … });
await shardTransaction(shard, context, async tx => { … });
```

`tx` carries the models of that database's modules. `context` becomes settings
that end with the transaction:

| Context field        | Setting                  | Used by                 |
| -------------------- | ------------------------ | ----------------------- |
| `tenant_id`          | `nap.tenant_id`          | The policy, shards only |
| `actor_id`           | `nap.actor_id`           | The event log           |
| `request_id`         | `nap.request_id`         | The event log           |
| `support_session_id` | `nap.support_session_id` | The event log           |

- `shardTransaction` throws if `tenant_id` is missing or the shard is unknown.
  The policy would hide every row anyway, but an error is easier to find than an
  empty list.
- `actor_id` is the login making the change. It is null for the system.
- Models fill `created_by` and `updated_by` from the same context. `pg-schemata`
  asks for the actor through a function without arguments, so the context is
  also held in Node's `AsyncLocalStorage` while the transaction runs.
- A `date` or `date[]` value is read as a string or strings. See
  [Times and dates](../conventions.md#times-and-dates).

**How a request selects a handle.** Slices 2 to 5 add the parts around this path.

1. Read the session, membership, tenant, and shard number in a platform
   transaction.
2. For a `global` module's route, run the handler in a platform transaction. For
   a `tenant` module's route, run it in a transaction on the tenant's shard.

The handler gets `tx` either way. It cannot tell which shard it is on.

## Tables

`platform/` owns two tables in every database. Both follow
[Every table](../conventions.md#every-table). On a shard they are tenant-owned
and have the same policy as any other table.

### `events`

One row for each inserted, updated, or deleted row. The change and its event
commit together or not at all.

| Column               | Type            | Holds                                          |
| -------------------- | --------------- | ---------------------------------------------- |
| `tenant_id`          | `uuid NOT NULL` | The tenant named on the changed row; see below |
| `action`             | `text NOT NULL` | `INSERT`, `UPDATE`, or `DELETE`                |
| `table_name`         | `text NOT NULL` | The changed table                              |
| `record_id`          | `uuid NOT NULL` | The changed row's `id`                         |
| `before_values`      | `jsonb`         | The row before the change; null for an insert  |
| `after_values`       | `jsonb`         | The row after the change; null for a delete    |
| `request_id`         | `uuid`          | The request; null for a command                |
| `support_session_id` | `uuid`          | The support session, if any                    |

`created_by` is the actor and `created_at` is the time. The before and after
values leave out every column ending in `_hash` or `_ciphertext`.

On the platform, a change to a module's row that names no tenant fails, because
its event would have none. Slice 3 gives those events Napsoft's tenant.

### `operation_steps`

One row for each finished or cancelled step of an
[operation](../architecture.md#work-across-databases).

| Column            | Type             | Holds                                              |
| ----------------- | ---------------- | -------------------------------------------------- |
| `tenant_id`       | `uuid NOT NULL`  | Shards only: the tenant whose data the step writes |
| `operation_id`    | `uuid NOT NULL`  | The operation                                      |
| `step_name`       | `text NOT NULL`  | The step, unique within its operation              |
| `status`          | `text NOT NULL`  | `COMPLETED` or `CANCELLED`                         |
| `created_records` | `jsonb NOT NULL` | The table and `id` of each record the step created |

★ The unique key is `(operation_id, step_name)` on the platform and
`(tenant_id, operation_id, step_name)` on a shard.

## Migrating a database

`migrateDatabase(handle, scope, modules)` does all the work on one database in
one transaction:

1. `pg-schemata` takes its lock, checks the hashes of applied migrations, and
   runs the pending ones.
2. The [isolation step](../architecture.md#migrations) covers every table except
   `schema_migrations`.

If either part fails, the database is left as it was. A table is therefore never
committed without its policy, grants, and triggers.

`db:migrate` runs this on the platform database, then on each shard by number.
It stops at the first failure, names the database, and exits with an error.
Databases already done stay done, and running the command again finishes the rest.

In this slice the only module is `platform/` itself. Slice 2 adds the modules
found in `modules/`. Tests pass their own.

**Detecting an edited table.** `pg-schemata` hashes a migration's `id`,
`description`, and the text of its `up()` function. A first migration only calls
`createTable()`, so an edit to the table's schema object would go unnoticed and
the column would be missing. `createTablesMigration(id, schemas)` puts a hash of
the schema objects in the description. An edited table then stops `db:migrate`
until `db:reset` is run.

### The isolation step

The step reads the catalog first. It adds what is missing and revokes extra
privileges, but stops at a wrong policy or trigger. A run with nothing to do takes
no locks on the tables.

| Applies to                       | Action                                                                        |
| -------------------------------- | ----------------------------------------------------------------------------- |
| Every table except `events`      | Grant `nap_app` select, insert, update, and delete                            |
| `events`                         | Grant `nap_app` select and insert                                             |
| Every table                      | Revoke any other table or column privilege from `nap_app` and `PUBLIC`        |
| Every table on a shard           | Stop if `tenant_id uuid NOT NULL` is missing; enable RLS and add the policy   |
| Every table on a shard           | Stop if the policy differs from NAP's or the table has another policy         |
| Tables with either trigger       | Stop if the trigger is disabled or differs from NAP's                         |
| All but `platform/`'s own tables | Attach `record_event()`, after each insert, update, or delete                 |
| Tables with `posted_at`          | Attach `refuse_posted_change()`, before each update or delete of a posted row |

`nap_app` never gets `TRUNCATE`, which would skip both the policy and the
triggers. `record_event()` runs with the rights of the role making the change, so
the policy also covers the event it writes.

### Resetting

`db:reset` also does the first setup. It connects with `NAP_TEST_DATABASE_URL`,
a superuser connection that production never has, and refuses any host other than
the local machine.

1. Create the two roles, or reset their passwords.
2. Drop every database that a `nap_owner` variable names.
3. Create them again, owned by `nap_owner`, and migrate them.

Before the first drop, it checks that every `nap_owner` variable points to the
same local host and port as `NAP_TEST_DATABASE_URL`, and names a different
database that starts with `nap_`, but not `nap_test_`. It leaves every other
database on the server alone.

## Running a step once

```js
const records = await runStep(transaction, { operation_id, step_name }, work);
```

`transaction` is one of the two functions above with its shard and context
already filled in, so it says which database the step writes to. `runStep` opens
the transaction, inserts the step's row, runs `work(tx)`, and saves the records
that `work` reports it created. All of it commits together.

`work` returns a list of `{ table, id }`, which is empty if it created none.
Anything but a list rolls the step back with an error.

The row goes in first so that the unique key settles any race before work is
done:

| Situation                                 | Result                                                 |
| ----------------------------------------- | ------------------------------------------------------ |
| The step is new                           | Runs `work` and returns the records it created         |
| The step finished, but its reply was lost | Skips `work` and returns the recorded records          |
| Two retries run at once                   | The second waits, then returns the first one's records |
| The first of two retries fails            | Its row rolls back, and the second runs `work`         |
| Cancel recorded the step as cancelled     | Throws `OPERATION_CANCELLED` without running `work`    |

Slice 3 is the first to use it. Slice 12 adds Cancel, which inserts the
`CANCELLED` rows.

## Failures

| Failure                                       | What happens                                                                 |
| --------------------------------------------- | ---------------------------------------------------------------------------- |
| A migration or the isolation step fails       | That database rolls back, and the command stops                              |
| Two `db:migrate` runs overlap                 | The second waits for the lock, then finds nothing pending                    |
| An applied migration or its table was edited  | The command stops before changing that database                              |
| A role is missing or has too many rights      | The command stops before changing that database                              |
| An event cannot be written                    | The change it records rolls back                                             |
| A database is unreachable or its pool is full | The transaction fails within 5 seconds; slice 8 decides what the caller sees |

## Tests

Tests use real PostgreSQL. If `NAP_TEST_DATABASE_URL` is unset, the database
tests fail and say so. They are never skipped. Like `db:reset`, they refuse any
host other than the local machine.

**Setup and cleanup**

A test file that calls `useDatabases()` gets new databases with NAP's tables and no
rows. The migration and handle tests ask for databases without tables.

1. At the start of a run, drop the templates left by an interrupted run and any
   `nap_test_` database whose test file no longer exists. Then create the roles
   and two migrated template databases: one platform, one shard.
2. Each of those files drops any databases left from its last run, then copies the
   templates into its own platform database and two shards. They are named
   `nap_test_<file>_platform`, `_shard_1`, and `_shard_2`. Files can run in
   parallel.
3. A file that passes drops its databases. A file that fails keeps them and
   prints their names, so a developer can see what was written. They last until
   that file runs again.
4. The run drops the templates at the end.

The names repeat from run to run, so only one run at a time can use a server. A
run holds a PostgreSQL advisory lock, and a second run stops with an error instead
of dropping databases in use.

This slice has no business tables, so its tests migrate a small sample module. It
has a parent and a child table, a `posted_at` column, and a `_hash` column.

**What they prove**

- Isolation, as `nap_app` on a shard:
  - One tenant cannot read, insert, update, or delete another's rows, events, or
    steps.
  - Without a tenant, reads return nothing and writes fail.
  - A pooled connection does not carry a tenant into its next transaction.
  - `nap_app` cannot truncate or alter a table, change an event, or read
    `schema_migrations`.
- Migration:
  - A second run changes nothing, and a run that stopped between databases
    finishes.
  - A table without `tenant_id` rolls back the whole run on that shard.
  - A table added later gets its grants, policy, and triggers.
  - Extra privileges are revoked, and a wrong or additional policy or a
    disabled or different trigger is refused.
  - An edited table schema is refused.
  - Each failed role check stops the run.
- Event log: values before and after are right, sensitive columns are absent, and
  a change rolls back when its event cannot be written.
- Posted records: neither role can update or delete one.
- Steps: every row of the table in [Running a step once](#running-a-step-once),
  on the platform and on a shard.
- Reset and configuration: reset refuses a remote host or a repeated database, and
  an error about a connection variable never contains its value.
- Schema rules, for `platform/` and each module listed in `schema-rules.test.js`. Add
  every new module to that list:
  - Every tenant-owned table has `UNIQUE (tenant_id, id)`.
  - Every foreign key between tenant-owned tables includes `tenant_id`.
  - No column name ends in `password`, `token`, `secret`, or `tax_id`.
  - No two modules in a database declare the same table. PostgreSQL would not
    complain, because `pg-schemata` creates tables with `IF NOT EXISTS`.

## Not in this slice

| Left out                                   | Comes with                               |
| ------------------------------------------ | ---------------------------------------- |
| Finding modules and starting the API       | Slice 2                                  |
| The tenant directory and its shard numbers | Slice 3                                  |
| Events for platform rows without a tenant  | Slice 3                                  |
| Events for denied writes                   | The slice that adds the capability check |
| Production roles, pool sizes, and `503`    | Slice 8                                  |
| Cancel                                     | Slice 12                                 |
| The idempotency key table                  | The first route that needs a key         |
