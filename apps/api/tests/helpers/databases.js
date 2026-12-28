/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { afterAll, beforeAll, inject } from 'vitest';
import {
  createHandle,
  closeDatabases,
  openDatabases,
} from '../../src/platform/database/handles.js';
import {
  createDatabase,
  dropDatabase,
  openLocalServer,
  urlFor,
} from '../../src/platform/database/local-server.js';
import { migrateDatabase } from '../../src/platform/database/migrate.js';
import { databaseNames, TEMPLATES } from './names.js';

const failed = task =>
  task.result?.state === 'fail' || Boolean(task.tasks?.some(failed));

/**
 * Give a test file its own platform database and two shards.
 *
 * They start with NAP's tables and no rows. They are dropped if the file
 * passes and kept for inspection if it fails.
 * @param options.modules Modules to migrate and whose models transactions carry.
 * @param options.empty Create the databases without tables and do not open them.
 * @returns An object filled in before the first test: `names`, `url(role, name)`,
 * the superuser handle `server`, and `owner`, a function that opens a
 * `nap_owner` handle that closes with the file.
 */
export function useDatabases({ modules = [], empty = false } = {}) {
  const context = {};
  const handles = [];
  let ready = false;

  // eslint-disable-next-line no-empty-pattern -- Vitest requires a pattern here.
  beforeAll(async ({}, suite) => {
    const serverUrl = inject('testDatabaseUrl');
    const names = databaseNames((suite.file ?? suite).filepath);
    const server = await openLocalServer(serverUrl);
    Object.assign(context, {
      names,
      server,
      serverUrl,
      url: (role, name) => urlFor(serverUrl, role, name),
      owner(name) {
        const handle = createHandle(urlFor(serverUrl, 'nap_owner', name));
        handles.push(handle);
        return handle;
      },
    });

    for (const [key, name] of Object.entries(names)) {
      const isPlatform = key === 'platform';
      const template = isPlatform ? TEMPLATES.platform : TEMPLATES.shard;
      await dropDatabase(server, name);
      await createDatabase(server, name, empty ? undefined : template);
      if (!empty && modules.length)
        await migrateDatabase(
          context.owner(name),
          isPlatform ? 'global' : 'tenant',
          modules
        );
    }
    if (!empty)
      openDatabases(
        {
          platform: context.url('nap_app', names.platform),
          shards: new Map([
            [1, context.url('nap_app', names.shard1)],
            [2, context.url('nap_app', names.shard2)],
          ]),
        },
        modules
      );
    ready = true;
  });

  // eslint-disable-next-line no-empty-pattern -- Vitest requires a pattern here.
  afterAll(async ({}, suite) => {
    await closeDatabases();
    for (const handle of handles) await handle.close();
    if (!context.server) return;
    const names = Object.values(context.names);
    if (ready && !failed(suite.file ?? suite))
      for (const name of names) await dropDatabase(context.server, name);
    else console.error(`Kept for inspection: ${names.join(', ')}`);
    await context.server.close();
  });

  return context;
}
