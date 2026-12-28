/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { MigrationManager } from 'pg-schemata';
import { createHandle } from './handles.js';
import { isolateTables } from './isolation.js';
import { platformModule } from './models/index.js';

const ROLES = `
  SELECT current_user = 'nap_owner' AS is_owner_role,
         (SELECT pg_get_userbyid(datdba) = 'nap_owner' FROM pg_database
          WHERE datname = current_database()) AS owns_database,
         app.rolname IS NOT NULL AS has_app,
         app.rolsuper AS app_is_superuser,
         app.rolbypassrls AS app_bypasses_rls,
         app.rolcreatedb AS app_creates_databases,
         app.rolcreaterole AS app_creates_roles,
         app.rolreplication AS app_replicates,
         EXISTS (SELECT 1 FROM pg_auth_members
                 WHERE member = app.oid) AS app_is_member
  FROM (SELECT) AS one
  LEFT JOIN pg_roles app ON app.rolname = 'nap_app'`;

async function checkRoles(tx) {
  const roles = await tx.one(ROLES);
  const problems = [
    [!roles.is_owner_role, 'The connection must be as nap_owner'],
    [!roles.owns_database, 'nap_owner must own the database'],
    [!roles.has_app, 'The role nap_app does not exist'],
    [roles.app_is_superuser, 'nap_app must not be a superuser'],
    [roles.app_bypasses_rls, 'nap_app must not have BYPASSRLS'],
    [roles.app_creates_databases, 'nap_app must not have CREATEDB'],
    [roles.app_creates_roles, 'nap_app must not have CREATEROLE'],
    [roles.app_replicates, 'nap_app must not have REPLICATION'],
    // It would hold that role's rights, which the isolation step cannot revoke.
    [roles.app_is_member, 'nap_app must not be a member of another role'],
  ];
  const problem = problems.find(([found]) => found);
  if (problem) throw new Error(problem[1]);
}

/**
 * Migrate and isolate one database in one transaction, so a table is never
 * committed without its policy, grants, and triggers.
 * @param handle A `nap_owner` handle.
 * @param {'global' | 'tenant'} scope `global` for the platform database,
 * `tenant` for a shard.
 * @param modules Modules to migrate besides `platform/`. Those of the other
 * scope are left out.
 * @returns {Promise<string[]>} The applied migrations, as `module/id`.
 */
export async function migrateDatabase(handle, scope, modules = []) {
  return handle.tx(async tx => {
    await checkRoles(tx);
    const manager = new MigrationManager({
      db: tx,
      pgp: handle.pgp,
      modules: [platformModule(scope), ...modules]
        .filter(module => module.scope === scope)
        .map(({ name, models, migrations }) => ({ name, models, migrations })),
    });
    const { applied } = await manager.applyAll();
    await isolateTables(tx, scope);
    return applied.map(({ module, id }) => `${module}/${id}`);
  });
}

/**
 * Migrate the platform database, then each shard by number. Stops at the first
 * failure. Databases already done stay done, and another run finishes the rest.
 * @param {{ platform: string, shards: Map<number, string> }} config URLs for
 * `nap_owner`.
 * @param options.modules Modules to migrate besides `platform/`.
 * @param options.log Receives one line for each database.
 */
export async function migrateDatabases(
  config,
  { modules = [], log = () => {} } = {}
) {
  const databases = [
    ['Platform', 'global', config.platform],
    ...[...config.shards].map(([n, url]) => [`Shard ${n}`, 'tenant', url]),
  ];
  for (const [name, scope, url] of databases) {
    const handle = createHandle(url);
    try {
      const applied = await migrateDatabase(handle, scope, modules);
      log(`${name}: ${applied.length ? applied.join(', ') : 'up to date'}`);
    } catch (error) {
      throw new Error(`${name} was not migrated`, { cause: error });
    } finally {
      await handle.close();
    }
  }
}
