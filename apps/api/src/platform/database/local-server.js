/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { createHandle } from './handles.js';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/** Refuse a URL for any host other than this machine. */
export function requireLocal(name, url) {
  const { hostname, searchParams } = new URL(url);
  // A host in the query string would replace the one checked here.
  if (!LOCAL_HOSTS.includes(hostname) || searchParams.has('host'))
    throw new Error(`${name} must point to this machine`);
}

/** The same server, as another role on another database. */
export function urlFor(serverUrl, role, database) {
  const url = new URL(serverUrl);
  url.username = role;
  url.password = role;
  url.pathname = `/${database}`;
  return url.href;
}

/**
 * Connect to a development or test server as its superuser. Production never
 * has this connection.
 * @throws If the server is on another machine or is not PostgreSQL 19.
 */
export async function openLocalServer(url) {
  requireLocal('NAP_TEST_DATABASE_URL', url);
  const handle = createHandle(url);
  try {
    const { version } = await handle.one(
      `SELECT current_setting('server_version_num')::int / 10000 AS version`
    );
    if (version !== 19)
      throw new Error(
        `NAP_TEST_DATABASE_URL points to PostgreSQL ${version}. NAP needs 19`
      );
  } catch (error) {
    await handle.close();
    throw error;
  }
  return handle;
}

/** Create the two roles, or reset their passwords to the role's name. */
export async function createRoles(server) {
  for (const role of ['nap_owner', 'nap_app']) {
    const exists = await server.oneOrNone(
      'SELECT 1 FROM pg_roles WHERE rolname = $1',
      [role]
    );
    await server.none(
      `${exists ? 'ALTER' : 'CREATE'} ROLE $1:name LOGIN PASSWORD $1`,
      [role]
    );
  }
}

export async function createDatabase(server, name, template = 'template1') {
  await server.none(
    'CREATE DATABASE $1:name OWNER nap_owner TEMPLATE $2:name',
    [name, template]
  );
}

export async function dropDatabase(server, name) {
  await server.none('DROP DATABASE IF EXISTS $1:name WITH (FORCE)', [name]);
}
