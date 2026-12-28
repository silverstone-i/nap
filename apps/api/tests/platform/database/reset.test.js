/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import { openLocalServer } from '../../../src/platform/database/local-server.js';
import { resetDatabases } from '../../../src/platform/database/reset.js';

const LOCAL = 'postgres://nap_owner:hunter2@localhost:5432';
const env = {
  NAP_PLATFORM_OWNER_DATABASE_URL: `${LOCAL}/nap_platform`,
  NAP_SHARD_1_OWNER_DATABASE_URL: `${LOCAL}/nap_shard_1`,
  NAP_TEST_DATABASE_URL: `${LOCAL}/postgres`,
};

// Every case stops before connecting, so no database is dropped.
describe('resetDatabases', () => {
  it.each([
    [
      'a remote server',
      'NAP_TEST_DATABASE_URL',
      'postgres://u:hunter2@db.example.com/postgres',
    ],
    [
      'a host in the query string',
      'NAP_TEST_DATABASE_URL',
      `${LOCAL}/postgres?host=db.example.com`,
    ],
    [
      'a port in the query string',
      'NAP_TEST_DATABASE_URL',
      `${LOCAL}/postgres?port=5999`,
    ],
    [
      'a remote database',
      'NAP_SHARD_1_OWNER_DATABASE_URL',
      'postgres://nap_owner:hunter2@db.example.com/nap_shard_1',
    ],
    [
      'a second server',
      'NAP_SHARD_1_OWNER_DATABASE_URL',
      'postgres://nap_owner:hunter2@localhost:5999/nap_shard_1',
    ],
    [
      'another name for this machine',
      'NAP_SHARD_1_OWNER_DATABASE_URL',
      'postgres://nap_owner:hunter2@127.0.0.1:5432/nap_shard_1',
    ],
    [
      'a database named twice',
      'NAP_SHARD_1_OWNER_DATABASE_URL',
      `${LOCAL}/nap_platform`,
    ],
    [
      "another application's database",
      'NAP_SHARD_1_OWNER_DATABASE_URL',
      `${LOCAL}/postgres`,
    ],
    [
      'a test database',
      'NAP_SHARD_1_OWNER_DATABASE_URL',
      `${LOCAL}/nap_test_a_platform`,
    ],
    ['a missing variable', 'NAP_TEST_DATABASE_URL', ''],
  ])('refuses %s', async (_case, variable, value) => {
    const error = await resetDatabases({ ...env, [variable]: value }).catch(
      caught => caught
    );
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toContain(variable);
    expect(error.message).not.toContain('hunter2');
  });
});

describe('openLocalServer', () => {
  it('refuses a remote host', async () => {
    await expect(
      openLocalServer('postgres://u:hunter2@db.example.com/postgres')
    ).rejects.toThrow(/must point to this machine/);
  });
});
