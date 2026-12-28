# Deferred decisions

Review these proposals when [designing each slice](../CLAUDE.md#every-slice).
They remain open until the maintainer approves the slice's page.

## Slice 3 · Reference data and bootstrap

A platform row that names no tenant, such as a login, gives its event Napsoft's
tenant. Have the event trigger look it up from the directory's `is_napsoft` row.
Bootstrap must then insert the Napsoft tenant before its first login.

## Slice 8 · Deployment

### Migrations

- Freeze each module's first migration at the first release. It builds tables
  from the current schema objects, so a later migration that adds a column would
  fail on a new database, where the column already exists.
- Run `db:migrate` outside the web service's environment. The API refuses to
  start with `nap_owner` variables.

### Roles

Render does not allow a superuser. Its default user runs this once per server,
with one `CREATE DATABASE` for each database:

```sql
CREATE ROLE nap_owner LOGIN PASSWORD '…';
CREATE ROLE nap_app LOGIN PASSWORD '…';
GRANT nap_owner TO CURRENT_USER;
CREATE DATABASE nap_platform OWNER nap_owner;
```

Without the `GRANT`, PostgreSQL refuses to make `nap_owner` the database's owner.
This worked on a local PostgreSQL 19.0 server with an admin role that had only
`CREATEDB` and `CREATEROLE`. Render does not document whether its default user has
`CREATEROLE`, so check on a real instance first:

```sql
SELECT rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname = current_user;
```

### Recovery

- Restore only the affected server where possible, to its latest safe point.
- Run a consistency script after recovery, even if recovery times match.
  Reconcile memberships, shared profile references, and provisioning records.
  Check financial integrity and account for missing transactions.
- Before restoring the platform, suspend all application instances through
  Render. Verify tenant status, memberships, and permissions and end all
  recovered sessions before resuming service.
- For a shard, suspend its tenants through the platform until recovery and
  reconciliation finish. Keep other tenants online.

### Shard outages

Return `503 Service Unavailable` for requests that need an unavailable shard.
Log and report shard failures separately.

## Every slice after 8

Extend the consistency script whenever a slice adds a cross-database reference.
The initial script covers only references present in slice 8.

## Slice 11 · Business directory

Use the names entered by the tenant in vendor and client lists until slice 24.

## Slices 12 and 13 · Provisioning and portal access

Keep unsaved form values available for Retry while the form stays open.
Exclude passwords and other sensitive values. Avoid storing tenant data on
the platform for retries.

## Slice 24 · Joining and approvals

- Archive the tenant's original details when it approves its first version.
- For vendor lists, read permitted vendors from the shard. Fetch approved
  names from the platform in one batch using shared profile references.
- Search and sort the combined names before paginating. Fetch remaining
  details only for the requested page.
- Use the same approach for client lists where needed.
- Measure performance before proposing a cache, replica, or other infrastructure.

## Slice 38 · Reporting

Create reporting views with `security_invoker`. An ordinary view runs as
`nap_owner` and showed one tenant's rows to another in a test. The isolation step
should refuse one.

## Slice 41 · Support

- Merge permitted events from the platform and the customer's shard in time
  order before paginating the support log.
- Identify the affected tenant and support session on each platform support
  event so customers see only work done on their behalf.
