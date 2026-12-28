/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { describeError } from '../../../src/platform/database/errors.js';
import { createHandle } from '../../../src/platform/database/handles.js';
import { isolateTables } from '../../../src/platform/database/isolation.js';
import {
  createDatabase,
  dropDatabase,
} from '../../../src/platform/database/local-server.js';
import {
  migrateDatabase,
  migrateDatabases,
} from '../../../src/platform/database/migrate.js';
import { useDatabases } from '../../helpers/databases.js';
import {
  billLinesSchema,
  billsSchema,
  sampleModule,
  sampleModules,
} from '../../helpers/sample-module.js';

const databases = useDatabases({ empty: true });

const config = () => ({
  platform: databases.url('nap_owner', databases.names.platform),
  shards: new Map([
    [1, databases.url('nap_owner', databases.names.shard1)],
    [2, databases.url('nap_owner', databases.names.shard2)],
  ]),
});
const run = async (modules = sampleModules) => {
  const lines = [];
  await migrateDatabases(config(), { modules, log: line => lines.push(line) });
  return lines;
};
const failure = async promise => {
  try {
    await promise;
  } catch (error) {
    return describeError(error);
  }
  throw new Error('Expected a failure');
};
const tables = async name =>
  (
    await databases
      .owner(name)
      .any(`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`)
  ).map(row => row.tablename);
const without = (schema, column) => ({
  ...schema,
  columns: schema.columns.filter(({ name }) => name !== column),
  constraints: { primaryKey: ['id'] },
});

beforeEach(async () => {
  for (const name of Object.values(databases.names)) {
    await dropDatabase(databases.server, name);
    await createDatabase(databases.server, name);
  }
});

describe('migrateDatabases', () => {
  it('migrates every database, then finds nothing to do', async () => {
    expect(await run()).toEqual([
      'Platform: platform/0001-create-tables, sample-global/0001-create-tables',
      'Shard 1: platform/0001-create-tables, sample-tenant/0001-create-tables',
      'Shard 2: platform/0001-create-tables, sample-tenant/0001-create-tables',
    ]);
    expect(await run()).toEqual([
      'Platform: up to date',
      'Shard 1: up to date',
      'Shard 2: up to date',
    ]);
  });

  it('locks no table when there is nothing to do', async () => {
    await run();
    const owner = databases.owner(databases.names.shard1);
    await owner.tx(async tx => {
      // A reader would block any change to the table.
      await tx.any('SELECT * FROM bills');
      const second = databases.owner(databases.names.shard1);
      await second.tx(async other => {
        await other.none("SET LOCAL lock_timeout = '500ms'");
        await isolateTables(other, 'tenant');
      });
    });
  });

  it('stops at the first failure and finishes on the next run', async () => {
    const { server, names } = databases;
    await server.none('ALTER DATABASE $1:name OWNER TO CURRENT_USER', [
      names.shard2,
    ]);
    expect(await failure(run())).toMatch(/^Shard 2 was not migrated/);
    expect(await tables(names.shard1)).toContain('bills');
    await server.none('ALTER DATABASE $1:name OWNER TO nap_owner', [
      names.shard2,
    ]);
    expect(await run()).toEqual([
      'Platform: up to date',
      'Shard 1: up to date',
      'Shard 2: platform/0001-create-tables, sample-tenant/0001-create-tables',
    ]);
  });

  it('lets one of two runs at once do the work', async () => {
    const lines = (await Promise.all([run(), run()])).flat();
    expect(lines.filter(line => line === 'Shard 1: up to date')).toHaveLength(
      1
    );
  });

  it('rolls back a shard with a table that has no tenant_id', async () => {
    const bad = sampleModule('tenant', [without(billsSchema, 'tenant_id')]);
    expect(await failure(run([bad]))).toMatch(/Table bills needs a tenant_id/);
    expect(await tables(databases.names.shard1)).toEqual([]);
  });

  it('isolates a table that is added later', async () => {
    await run([]);
    await run();
    const owner = databases.owner(databases.names.shard1);
    const { ok } = await owner.one(
      `SELECT relrowsecurity
          AND has_table_privilege('nap_app', oid, 'DELETE')
          AND EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = c.oid)
          AND (SELECT count(*) = 2 FROM pg_trigger
               WHERE tgrelid = c.oid AND NOT tgisinternal) AS ok
       FROM pg_class c WHERE oid = 'bills'::regclass`
    );
    expect(ok).toBe(true);
  });

  it('revokes privileges nap_app should not have', async () => {
    await run();
    const owner = databases.owner(databases.names.shard1);
    await owner.none('GRANT UPDATE, DELETE ON events TO nap_app');
    await owner.none('GRANT TRUNCATE ON bills TO PUBLIC');
    const shard2 = databases.owner(databases.names.shard2);
    await shard2.none('GRANT UPDATE (action) ON events TO nap_app');
    await run();
    const privileges = await owner.one(
      `SELECT has_table_privilege('nap_app', 'events', 'UPDATE, DELETE') AS events,
              has_table_privilege('nap_app', 'bills', 'TRUNCATE') AS truncate,
              has_table_privilege('nap_app', 'events', 'INSERT') AS insert`
    );
    expect(privileges).toEqual({
      events: false,
      truncate: false,
      insert: true,
    });
    const { column } = await shard2.one(
      `SELECT has_any_column_privilege('nap_app', 'events', 'UPDATE') AS column`
    );
    expect(column).toBe(false);
  });

  it.each([
    [
      'a wrong tenant_isolation policy',
      'ALTER POLICY tenant_isolation ON bills USING (true)',
    ],
    ['a second policy', 'CREATE POLICY extra ON bills USING (true)'],
  ])('refuses %s', async (_case, change) => {
    await run();
    await databases.owner(databases.names.shard1).none(change);
    expect(await failure(run())).toMatch(
      /Shard 1 was not migrated.*Table bills must have no policy except/
    );
  });

  it.each([
    ['disabled', 'ALTER TABLE bills DISABLE TRIGGER record_event'],
    [
      'different',
      `CREATE OR REPLACE TRIGGER record_event AFTER INSERT ON bills
         FOR EACH ROW EXECUTE FUNCTION record_event()`,
    ],
    [
      'calling another function',
      `CREATE OR REPLACE TRIGGER record_event
         AFTER INSERT OR UPDATE OR DELETE ON bills
         FOR EACH ROW EXECUTE FUNCTION refuse_posted_change()`,
    ],
  ])('refuses a trigger that is %s', async (_case, change) => {
    await run();
    await databases.owner(databases.names.shard1).none(change);
    expect(await failure(run())).toMatch(
      /Shard 1 was not migrated.*Trigger record_event on table bills/
    );
  });

  it('refuses an edited table schema', async () => {
    await run();
    const edited = {
      ...billsSchema,
      columns: [...billsSchema.columns, { name: 'extra', type: 'text' }],
    };
    expect(
      await failure(run([sampleModule('tenant', [edited, billLinesSchema])]))
    ).toMatch(/Shard 1 was not migrated.*checksum mismatch/);
  });
});

describe('role checks', () => {
  const migrate = handle => migrateDatabase(handle, 'global');
  const platform = () => databases.owner(databases.names.platform);

  it('refuses another role', async () => {
    const handle = createHandle(
      databases.url('nap_app', databases.names.platform)
    );
    expect(await failure(migrate(handle))).toMatch(/must be as nap_owner/);
    await handle.close();
  });

  it('refuses a database that nap_owner does not own', async () => {
    await databases.server.none(
      'ALTER DATABASE $1:name OWNER TO CURRENT_USER',
      [databases.names.platform]
    );
    expect(await failure(migrate(platform()))).toMatch(/must own the database/);
  });

  // Roles are shared by the whole server, so each change is made and checked in
  // a transaction that rolls back. Other test files never see it.
  it.each([
    [
      'a missing nap_app',
      'ALTER ROLE nap_app RENAME TO nap_app_renamed',
      /does not exist/,
    ],
    ['a superuser', 'ALTER ROLE nap_app SUPERUSER', /not be a superuser/],
    ['BYPASSRLS', 'ALTER ROLE nap_app BYPASSRLS', /not have BYPASSRLS/],
    [
      'a member of nap_owner',
      'GRANT nap_owner TO nap_app',
      /not be a member of another role/,
    ],
    [
      'a member of a built-in role',
      'GRANT pg_write_all_data TO nap_app',
      /not be a member of another role/,
    ],
    ['CREATEDB', 'ALTER ROLE nap_app CREATEDB', /not have CREATEDB/],
    ['CREATEROLE', 'ALTER ROLE nap_app CREATEROLE', /not have CREATEROLE/],
    ['REPLICATION', 'ALTER ROLE nap_app REPLICATION', /not have REPLICATION/],
  ])('refuses %s', async (_case, change, message) => {
    const superuser = new URL(databases.serverUrl);
    superuser.pathname = `/${databases.names.platform}`;
    const handle = createHandle(superuser.href);
    try {
      const attempt = handle.tx(async tx => {
        await tx.none(change);
        await tx.none('SET LOCAL ROLE nap_owner');
        await migrateDatabase(
          { tx: work => tx.tx(work), pgp: handle.pgp },
          'global'
        );
      });
      expect(await failure(attempt)).toMatch(message);
    } finally {
      await handle.close();
    }
  });
});
