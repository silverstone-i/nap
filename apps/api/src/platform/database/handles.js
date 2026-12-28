/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { createDb } from 'pg-schemata';
import { currentActor } from './context.js';
import { platformModule } from './models/index.js';

const DATE_TYPE = 1082;
const DATE_ARRAY_TYPE = 1182;
const TEXT_ARRAY_TYPE = 1009;

let databases = null;

// pg's pool reports that it has ended while its connections are still closing.
// Dropping the database then would kill them, which raises an uncaught error.
function waitForConnections(handle) {
  const pool = handle.db.$pool;
  const open = new Set();
  pool.on('connect', client => open.add(client));
  pool.on('remove', client => open.delete(client));
  const close = handle.close.bind(handle);
  handle.close = async () => {
    await close();
    while (open.size) await new Promise(done => pool.once('remove', done));
  };
}

/**
 * Open one handle. It owns a connection pool, and its transactions carry the
 * given models. `close()` returns once every connection has closed.
 */
export function createHandle(url, models = {}) {
  const handle = createDb({
    connectionString: url,
    repositories: models,
    pool: { max: 10, connectionTimeoutMillis: 5000 },
    auditActorResolver: currentActor,
  });
  // A date stays the string YYYY-MM-DD, so a time zone cannot shift it.
  const { types } = handle.pgp.pg;
  types.setTypeParser(DATE_TYPE, value => value);
  types.setTypeParser(DATE_ARRAY_TYPE, types.getTypeParser(TEXT_ARRAY_TYPE));
  waitForConnections(handle);
  return handle;
}

function modelsOf(modules, scope) {
  return Object.assign(
    {},
    ...[platformModule(scope), ...modules]
      .filter(module => module.scope === scope)
      .map(module => module.models)
  );
}

/**
 * Open the API's handles: one for the platform database and one per shard.
 * @param {{ platform: string, shards: Map<number, string> }} config
 * @param modules Modules whose models the transactions carry.
 */
export function openDatabases(config, modules = []) {
  if (databases) throw new Error('The databases are already open');
  const shardModels = modelsOf(modules, 'tenant');
  databases = {
    platform: createHandle(config.platform, modelsOf(modules, 'global')),
    shards: new Map(
      [...config.shards].map(([number, url]) => [
        number,
        createHandle(url, shardModels),
      ])
    ),
  };
}

export async function closeDatabases() {
  if (!databases) return;
  const handles = [databases.platform, ...databases.shards.values()];
  databases = null;
  await Promise.all(handles.map(handle => handle.close()));
}

export function platformHandle() {
  if (!databases) throw new Error('The databases are not open');
  return databases.platform;
}

export function shardHandle(number) {
  if (!databases) throw new Error('The databases are not open');
  const handle = databases.shards.get(number);
  if (!handle) throw new Error(`There is no shard ${number}`);
  return handle;
}
