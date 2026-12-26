# Deferred decisions

Review these proposals when [designing each slice](../CLAUDE.md#every-slice).
They remain open until the maintainer approves the slice's page.

## Slice 1 · Databases, migrations, and isolation

- Decide whether to drop test databases after each run or keep them for inspection.
- Run the event trigger with the privileges of the role making the change.
- Identify a completed step by `(operation_id, step_name)` on the platform
  and `(tenant_id, operation_id, step_name)` on a shard. Step names are unique
  within an operation.
- Create `nap_owner` and `nap_app` once per PostgreSQL cluster, with separate
  credentials per cluster. Check both roles before migrating each database
  and grant privileges in that database.

## Slice 8 · Deployment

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

## Slice 41 · Support

- Merge permitted events from the platform and the customer's shard in time
  order before paginating the support log.
- Identify the affected tenant and support session on each platform support
  event so customers see only work done on their behalf.
