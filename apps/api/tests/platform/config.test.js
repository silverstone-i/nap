/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import { readAppConfig, readOwnerConfig } from '../../src/platform/config.js';

const URL_1 = 'postgres://nap_app:hunter2@localhost:5432/nap_platform';
const URL_2 = 'postgres://nap_app:hunter2@localhost:5432/nap_shard_1';
const OWNER_1 = URL_1.replace('nap_app', 'nap_owner');
const OWNER_2 = URL_2.replace('nap_app', 'nap_owner');
const env = {
  NAP_PLATFORM_DATABASE_URL: URL_1,
  NAP_SHARD_1_DATABASE_URL: URL_2,
};

const messageFrom = read => {
  try {
    read();
  } catch (error) {
    return error.message;
  }
  throw new Error('Expected a failure');
};

describe('readAppConfig', () => {
  it('reads the platform database and the shards by number', () => {
    const config = readAppConfig({
      ...env,
      NAP_SHARD_10_DATABASE_URL: URL_2,
      NAP_SHARD_2_DATABASE_URL: URL_2,
    });
    expect(config.platform).toBe(URL_1);
    expect([...config.shards.keys()]).toEqual([1, 2, 10]);
  });

  it.each([
    ['the platform variable', { NAP_PLATFORM_DATABASE_URL: undefined }],
    ['every shard', { NAP_SHARD_1_DATABASE_URL: undefined }],
  ])('refuses an environment without %s', (_case, change) => {
    const [name] = Object.keys(change);
    const rest = Object.fromEntries(
      Object.entries(env).filter(([key]) => key !== name)
    );
    expect(messageFrom(() => readAppConfig(rest))).toBe(`${name} is missing`);
  });

  it('refuses a shard variable without a plain number', () => {
    expect(() =>
      readAppConfig({ ...env, NAP_SHARD_01_DATABASE_URL: URL_2 })
    ).toThrow(/NAP_SHARD_01_DATABASE_URL/);
  });

  it("refuses nap_owner's credentials", () => {
    const message = messageFrom(() =>
      readAppConfig({ ...env, NAP_SHARD_1_OWNER_DATABASE_URL: URL_2 })
    );
    expect(message).toMatch(/NAP_SHARD_1_OWNER_DATABASE_URL/);
    expect(message).not.toContain('hunter2');
  });

  it.each([
    ['nap_owner on the platform', 'NAP_PLATFORM_DATABASE_URL', OWNER_1],
    ['nap_owner on a shard', 'NAP_SHARD_1_DATABASE_URL', OWNER_2],
  ])('refuses %s under an API variable', (_case, name, value) => {
    expect(messageFrom(() => readAppConfig({ ...env, [name]: value }))).toBe(
      `${name} must log in as nap_app`
    );
  });

  it.each(['user=nap_owner', 'host=db.example.com', 'port=5999'])(
    'refuses %s in the query string',
    query => {
      const message = messageFrom(() =>
        readAppConfig({
          ...env,
          NAP_SHARD_1_DATABASE_URL: `${URL_2}?${query}`,
        })
      );
      expect(message).toBe(
        'NAP_SHARD_1_DATABASE_URL must not set user, host, or port in its query string'
      );
    }
  );

  it.each([
    'hunter2',
    'mysql://nap_app:hunter2@localhost/nap',
    'postgres://nap_app:hunter2@localhost',
  ])('names a malformed variable without its value', value => {
    const message = messageFrom(() =>
      readAppConfig({ ...env, NAP_SHARD_1_DATABASE_URL: value })
    );
    expect(message).toMatch(/^NAP_SHARD_1_DATABASE_URL /);
    expect(message).not.toContain('hunter2');
  });
});

describe('readOwnerConfig', () => {
  it('reads only the nap_owner variables', () => {
    const config = readOwnerConfig({
      ...env,
      NAP_PLATFORM_OWNER_DATABASE_URL: OWNER_1,
      NAP_SHARD_3_OWNER_DATABASE_URL: OWNER_2,
    });
    expect([...config.shards.keys()]).toEqual([3]);
  });

  it('refuses another login', () => {
    const message = messageFrom(() =>
      readOwnerConfig({
        NAP_PLATFORM_OWNER_DATABASE_URL: OWNER_1,
        NAP_SHARD_1_OWNER_DATABASE_URL: URL_2,
      })
    );
    expect(message).toBe(
      'NAP_SHARD_1_OWNER_DATABASE_URL must log in as nap_owner'
    );
  });
});
