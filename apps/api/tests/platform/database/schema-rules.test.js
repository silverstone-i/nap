/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import { platformModule } from '../../../src/platform/database/models/index.js';
import { useDatabases } from '../../helpers/databases.js';
import { sampleModules } from '../../helpers/sample-module.js';

// Later modules join this list, so the same rules cover them.
const modules = sampleModules;
const databases = useDatabases({ modules });
const query = (database, sql) =>
  databases.owner(databases.names[database]).any(sql);

describe('every table', () => {
  it('has UNIQUE (tenant_id, id) on a shard', async () => {
    const missing = await query(
      'shard1',
      `SELECT relname FROM pg_class c
       WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p')
         AND relname <> 'schema_migrations'
         AND NOT EXISTS (
           SELECT 1 FROM pg_constraint
           WHERE conrelid = c.oid AND contype = 'u'
             AND (SELECT array_agg(attname::text ORDER BY k.n)
                  FROM unnest(conkey) WITH ORDINALITY k(num, n)
                  JOIN pg_attribute ON attrelid = c.oid AND attnum = k.num
                 ) = ARRAY['tenant_id', 'id'])`
    );
    expect(missing).toEqual([]);
  });

  it('carries the tenant in every foreign key on a shard', async () => {
    const keys = await query(
      'shard1',
      `SELECT conname,
              EXISTS (
                SELECT 1 FROM unnest(conkey, confkey) k(own, other)
                JOIN pg_attribute a ON a.attrelid = conrelid AND a.attnum = k.own
                JOIN pg_attribute b ON b.attrelid = confrelid AND b.attnum = k.other
                WHERE a.attname = 'tenant_id' AND b.attname = 'tenant_id'
              ) AS has_tenant
       FROM pg_constraint
       WHERE contype = 'f' AND connamespace = 'public'::regnamespace`
    );
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.filter(key => !key.has_tenant)).toEqual([]);
  });

  it.each(['platform', 'shard1'])(
    'names no column for a secret on %s',
    async database => {
      const columns = await query(
        database,
        `SELECT table_name, column_name FROM information_schema.columns
         WHERE table_schema = 'public'
           AND column_name ~ '(password|token|secret|tax_id)$'`
      );
      expect(columns).toEqual([]);
    }
  );

  it.each(['global', 'tenant'])(
    'belongs to one module in the %s scope',
    scope => {
      const names = [platformModule(scope), ...modules]
        .filter(module => module.scope === scope)
        .flatMap(module => Object.values(module.models))
        .map(Model => new Model({}, databases.server.pgp).schema.table);
      expect(names.length).toBeGreaterThan(0);
      expect(new Set(names).size).toBe(names.length);
    }
  );
});
