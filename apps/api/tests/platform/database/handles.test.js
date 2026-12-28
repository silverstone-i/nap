/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { expect, it } from 'vitest';
import { useDatabases } from '../../helpers/databases.js';

const databases = useDatabases({ empty: true });

it('closes every connection before close() returns', async () => {
  const handle = databases.owner(databases.names.platform);
  await Promise.all(
    Array.from({ length: 5 }, () => handle.one('SELECT pg_sleep(0.05)::text'))
  );
  const pool = handle.db.$pool;
  expect(pool.totalCount).toBe(5);
  let closed = 0;
  pool.on('remove', () => closed++);
  await handle.close();
  expect(closed).toBe(5);
});
