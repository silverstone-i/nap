/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readDatabaseUrl } from '../../src/platform/config.js';
import {
  createDatabase,
  createRoles,
  dropDatabase,
  openLocalServer,
  urlFor,
} from '../../src/platform/database/local-server.js';
import { createHandle } from '../../src/platform/database/handles.js';
import { migrateDatabase } from '../../src/platform/database/migrate.js';
import { allDatabaseNames, TEMPLATES } from './names.js';

const ENV_FILE = fileURLToPath(
  new URL('../../../../.env.migrate', import.meta.url)
);

async function createTemplate(server, url, name, scope) {
  await createDatabase(server, name);
  const handle = createHandle(urlFor(url, 'nap_owner', name));
  try {
    await migrateDatabase(handle, scope);
  } finally {
    await handle.close();
  }
}

/** Create the roles and the templates that each test file copies. */
export default async function setup(project) {
  if (!process.env.NAP_TEST_DATABASE_URL && existsSync(ENV_FILE))
    process.loadEnvFile(ENV_FILE);
  const url = readDatabaseUrl(process.env, 'NAP_TEST_DATABASE_URL');
  const server = await openLocalServer(url);

  // Database names repeat from run to run, so only one run at a time can use a
  // server. The lock lasts as long as this connection.
  const connection = await server.db.connect();
  const end = async () => {
    await connection.done();
    await server.close();
  };
  const dropTemplates = async () => {
    for (const name of Object.values(TEMPLATES))
      await dropDatabase(server, name);
  };

  try {
    const { locked } = await connection.one(
      `SELECT pg_try_advisory_lock(hashtext('nap_test')) AS locked`
    );
    if (!locked)
      throw new Error('Another test run is using this PostgreSQL server');

    await dropTemplates();
    const kept = new Set(allDatabaseNames());
    const existing = await server.any(
      `SELECT datname FROM pg_database WHERE starts_with(datname, 'nap_test_')`
    );
    for (const { datname } of existing)
      if (!kept.has(datname)) await dropDatabase(server, datname);

    await createRoles(server);
    await createTemplate(server, url, TEMPLATES.platform, 'global');
    await createTemplate(server, url, TEMPLATES.shard, 'tenant');
  } catch (error) {
    await end();
    throw error;
  }

  project.provide('testDatabaseUrl', url);
  return async () => {
    await dropTemplates();
    await end();
  };
}
