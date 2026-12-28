/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { createDb } from 'pg-schemata';
import { currentActor } from './context.js';
import { platformModule } from './models/index.js';

const DATE_TYPE = 1082;

let databases = null;

/**
 * Open one handle. It owns a connection pool, and its transactions carry the
 * given models.
 */
export function createHandle(url, models = {}) {
  const handle = createDb({
    connectionString: url,
    repositories: models,
    pool: { max: 10, connectionTimeoutMillis: 5000 },
    auditActorResolver: currentActor,
  });
  // A date stays the string YYYY-MM-DD, so a time zone cannot shift it.
  handle.pgp.pg.types.setTypeParser(DATE_TYPE, value => value);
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
