/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { PLATFORM_TABLES } from './models/index.js';

const TENANT = `NULLIF(current_setting('nap.tenant_id', true), '')::uuid`;

// The policy's expression as PostgreSQL prints it back from the catalog.
const STORED_POLICY = `(tenant_id = (NULLIF(current_setting('nap.tenant_id'::text, true), ''::text))::uuid)`;

// Each trigger is written the way PostgreSQL prints it back from the catalog, so
// the same text creates it and checks it. %I is the table's name.
const TRIGGERS = {
  record_event: `CREATE TRIGGER record_event AFTER INSERT OR DELETE OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.record_event()`,
  refuse_posted_change: `CREATE TRIGGER refuse_posted_change BEFORE DELETE OR UPDATE ON public.%I FOR EACH ROW WHEN ((old.posted_at IS NOT NULL)) EXECUTE FUNCTION public.refuse_posted_change()`,
};

// PostgreSQL prints a function's schema only when it is not on the search path.
const withoutSchema = sql => sql.replaceAll('public.', '');

// The table is named with its schema so that a temporary table called events
// cannot receive the event instead. The function runs with the rights of the
// role making the change, so a shard's policy also covers the event.
const FUNCTIONS = `
CREATE OR REPLACE FUNCTION public.record_event() RETURNS trigger
LANGUAGE plpgsql AS $body$
DECLARE
  before_row jsonb;
  after_row jsonb;
  row_values jsonb;
  actor uuid := NULLIF(current_setting('nap.actor_id', true), '')::uuid;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    before_row := public.loggable_values(to_jsonb(OLD));
  END IF;
  IF TG_OP <> 'DELETE' THEN
    after_row := public.loggable_values(to_jsonb(NEW));
  END IF;
  row_values := coalesce(after_row, before_row);
  INSERT INTO public.events (
    tenant_id, action, table_name, record_id, before_values, after_values,
    request_id, support_session_id, created_by, updated_by
  ) VALUES (
    (row_values ->> 'tenant_id')::uuid, TG_OP, TG_TABLE_NAME,
    (row_values ->> 'id')::uuid, before_row, after_row,
    NULLIF(current_setting('nap.request_id', true), '')::uuid,
    NULLIF(current_setting('nap.support_session_id', true), '')::uuid,
    actor, actor
  );
  RETURN NULL;
END
$body$;

CREATE OR REPLACE FUNCTION public.loggable_values(row_values jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE AS $body$
  SELECT jsonb_object_agg(key, value) FROM jsonb_each(row_values)
  WHERE key !~ '(_hash|_ciphertext)$'
$body$;

CREATE OR REPLACE FUNCTION public.refuse_posted_change() RETURNS trigger
LANGUAGE plpgsql AS $body$
BEGIN
  RAISE EXCEPTION 'A posted record in % cannot be changed', TG_TABLE_NAME
    USING ERRCODE = 'integrity_constraint_violation';
END
$body$;`;

// Every table except pg-schemata's migration tracking, with what it has now.
const TABLES = `
  SELECT c.relname AS name,
         c.relrowsecurity AS has_rls,
         ARRAY(SELECT p FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE',
                 'TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN']) p
               WHERE has_table_privilege('nap_app', c.oid, p)) AS privileges,
         ARRAY(SELECT p FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'REFERENCES']) p
               WHERE has_any_column_privilege('nap_app', c.oid, p)) AS column_privileges,
         ARRAY(SELECT polname = 'tenant_isolation' AND polpermissive
                      AND polcmd = '*' AND polroles = '{0}'
                      AND pg_get_expr(polqual, polrelid) IS NOT DISTINCT FROM $1
                      AND pg_get_expr(polwithcheck, polrelid) IS NOT DISTINCT FROM $1
               FROM pg_policy WHERE polrelid = c.oid) AS policies_match,
         (SELECT coalesce(jsonb_object_agg(tgname, pg_get_triggerdef(oid))
                            FILTER (WHERE tgenabled = 'O'), '{}')
          FROM pg_trigger
          WHERE tgrelid = c.oid AND NOT tgisinternal) AS enabled_triggers,
         ARRAY(SELECT tgname::text FROM pg_trigger
               WHERE tgrelid = c.oid AND NOT tgisinternal) AS triggers,
         format($2, c.relname) AS record_event,
         format($3, c.relname) AS refuse_posted_change,
         EXISTS (SELECT 1 FROM pg_attribute
                 WHERE attrelid = c.oid AND attname = 'tenant_id'
                   AND atttypid = 'uuid'::regtype AND attnotnull
                   AND NOT attisdropped) AS has_tenant,
         EXISTS (SELECT 1 FROM pg_attribute
                 WHERE attrelid = c.oid AND attname = 'posted_at'
                   AND NOT attisdropped) AS can_be_posted
  FROM pg_class c
  WHERE c.relnamespace = 'public'::regnamespace
    AND c.relkind IN ('r', 'p')
    AND c.relname <> 'schema_migrations'
  ORDER BY c.relname`;

async function attachTrigger(tx, table, trigger) {
  if (!table.triggers.includes(trigger)) {
    await tx.none(table[trigger]);
    return;
  }
  const current = table.enabled_triggers[trigger] ?? '';
  if (withoutSchema(current) !== withoutSchema(table[trigger]))
    throw new Error(
      `Trigger ${trigger} on table ${table.name} is disabled or is not NAP's`
    );
}

/**
 * Add the grants, policies, and triggers that a database's tables are missing,
 * and revoke any other privilege `nap_app` has on them. It reads the catalog
 * first and changes only what is wrong, so a run with nothing to do takes no
 * locks on the tables.
 * @param tx A `nap_owner` transaction.
 * @param {'global' | 'tenant'} scope `tenant` for a shard.
 * @throws If a table on a shard has no `tenant_id uuid NOT NULL`, or has a
 * policy or a version of these triggers other than the one this step creates.
 */
export async function isolateTables(tx, scope) {
  await tx.none(FUNCTIONS);
  const tables = await tx.any(TABLES, [
    STORED_POLICY,
    TRIGGERS.record_event,
    TRIGGERS.refuse_posted_change,
  ]);
  for (const table of tables) {
    const { name } = table;
    if (scope === 'tenant' && !table.has_tenant)
      throw new Error(`Table ${name} needs a tenant_id uuid NOT NULL column`);

    const wanted =
      name === 'events'
        ? ['SELECT', 'INSERT']
        : ['SELECT', 'INSERT', 'UPDATE', 'DELETE'];
    const missing = wanted.filter(p => !table.privileges.includes(p));
    if (missing.length)
      await tx.none(
        `GRANT ${missing.join(', ')} ON public.$1:name TO nap_app`,
        [name]
      );
    // nap_app also holds whatever PUBLIC does. Revoking a privilege on a table
    // also revokes it on each column.
    const held = new Set([...table.privileges, ...table.column_privileges]);
    const extra = [...held].filter(p => !wanted.includes(p));
    if (extra.length)
      await tx.none(
        `REVOKE ${extra.join(', ')} ON public.$1:name FROM nap_app, PUBLIC`,
        [name]
      );

    if (scope === 'tenant') {
      // PostgreSQL lets a row through if any one permissive policy does.
      if (table.policies_match.length > 1 || table.policies_match[0] === false)
        throw new Error(
          `Table ${name} must have no policy except NAP's tenant_isolation`
        );
      if (!table.has_rls)
        await tx.none('ALTER TABLE public.$1:name ENABLE ROW LEVEL SECURITY', [
          name,
        ]);
      if (table.policies_match.length === 0)
        await tx.none(
          `CREATE POLICY tenant_isolation ON public.$1:name
             USING (tenant_id = ${TENANT}) WITH CHECK (tenant_id = ${TENANT})`,
          [name]
        );
    }

    if (!PLATFORM_TABLES.includes(name))
      await attachTrigger(tx, table, 'record_event');
    if (table.can_be_posted)
      await attachTrigger(tx, table, 'refuse_posted_change');
  }
}
