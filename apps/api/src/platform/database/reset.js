/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { readDatabaseUrl, readOwnerConfig } from '../config.js';
import {
  createDatabase,
  createRoles,
  dropDatabase,
  openLocalServer,
  requireLocal,
} from './local-server.js';
import { migrateDatabases } from './migrate.js';

const serverOf = url => {
  const { hostname, port } = new URL(url);
  return `${hostname}:${port || '5432'}`;
};

/**
 * Drop the development databases, if they exist, then create and migrate them.
 * Every check runs before the first drop.
 * @param env Holds the `nap_owner` variables and `NAP_TEST_DATABASE_URL`.
 * @param options As for `migrateDatabases`.
 */
export async function resetDatabases(env, options) {
  const serverUrl = readDatabaseUrl(env, 'NAP_TEST_DATABASE_URL');
  const config = readOwnerConfig(env);
  const urls = [
    ['NAP_PLATFORM_OWNER_DATABASE_URL', config.platform],
    ...[...config.shards].map(([number, url]) => [
      `NAP_SHARD_${number}_OWNER_DATABASE_URL`,
      url,
    ]),
  ];
  const names = urls.map(([variable, url]) => {
    requireLocal(variable, url);
    if (serverOf(url) !== serverOf(serverUrl))
      throw new Error(
        `${variable} and NAP_TEST_DATABASE_URL must use the same host and port`
      );
    const name = decodeURIComponent(new URL(url).pathname.slice(1));
    if (!/^nap_(?!test_)/.test(name))
      throw new Error(
        `${variable} must name a database that starts with nap_, but not nap_test_`
      );
    return name;
  });
  const repeated = names.findIndex((name, i) => names.indexOf(name) !== i);
  if (repeated !== -1)
    throw new Error(
      `${urls[repeated][0]} names the same database as another variable`
    );

  const server = await openLocalServer(serverUrl);
  try {
    await createRoles(server);
    for (const name of names) await dropDatabase(server, name);
    for (const name of names) await createDatabase(server, name);
  } finally {
    await server.close();
  }
  await migrateDatabases(config, options);
}
