/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { z } from 'zod';

const SHARD_VARIABLE = /^NAP_SHARD_([1-9]\d*)_(OWNER_)?DATABASE_URL$/;

const databaseUrl = z
  .string({ error: 'is missing' })
  .min(1, 'is missing')
  .refine(isDatabaseUrl, 'is not a PostgreSQL URL that names a database')
  .refine(
    value => !hasOverride(value),
    'must not set user, host, or port in its query string'
  );

function isDatabaseUrl(value) {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return (
    ['postgres:', 'postgresql:'].includes(url.protocol) &&
    url.hostname !== '' &&
    url.pathname.length > 1
  );
}

// pg would use these instead of the parts of the URL that NAP checks.
function hasOverride(value) {
  if (!URL.canParse(value)) return false;
  const { searchParams } = new URL(value);
  return ['user', 'host', 'port'].some(name => searchParams.has(name));
}

/**
 * Read one database URL. An error names the variable and never its value.
 */
export function readDatabaseUrl(env, name) {
  const result = databaseUrl.safeParse(env[name]);
  if (!result.success)
    throw new Error(`${name} ${result.error.issues[0].message}`);
  return result.data;
}

// nap_owner owns the tables, so PostgreSQL would not apply the tenant policy to
// an API that logged in as it.
function readRoleUrl(env, name, role) {
  const value = readDatabaseUrl(env, name);
  if (new URL(value).username !== role)
    throw new Error(`${name} must log in as ${role}`);
  return value;
}

function readDatabases(env, owner) {
  const infix = owner ? 'OWNER_' : '';
  const role = owner ? 'nap_owner' : 'nap_app';
  const shards = new Map();
  for (const name of Object.keys(env)) {
    if (!/^NAP_SHARD_.*DATABASE_URL$/.test(name)) continue;
    const match = SHARD_VARIABLE.exec(name);
    if (!match)
      throw new Error(
        `${name} is not a shard variable. Use NAP_SHARD_<number>_${infix}DATABASE_URL`
      );
    if (Boolean(match[2]) === owner)
      shards.set(Number(match[1]), readRoleUrl(env, name, role));
  }
  const platform = readRoleUrl(env, `NAP_PLATFORM_${infix}DATABASE_URL`, role);
  if (shards.size === 0)
    throw new Error(`NAP_SHARD_1_${infix}DATABASE_URL is missing`);
  return {
    platform,
    shards: new Map([...shards].sort(([a], [b]) => a - b)),
  };
}

/**
 * Read the API's connections, as `nap_app`. Refuses an environment that also
 * holds `nap_owner`'s credentials.
 * @returns {{ platform: string, shards: Map<number, string> }}
 */
export function readAppConfig(env) {
  const owner = Object.keys(env).find(name =>
    /^NAP_.*OWNER_DATABASE_URL$/.test(name)
  );
  if (owner)
    throw new Error(`${owner} must not be in the API's environment. Remove it`);
  return readDatabases(env, false);
}

/**
 * Read the migrate command's connections, as `nap_owner`.
 * @returns {{ platform: string, shards: Map<number, string> }}
 */
export function readOwnerConfig(env) {
  return readDatabases(env, true);
}
