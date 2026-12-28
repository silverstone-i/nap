/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { createHash } from 'node:crypto';
import { defineMigration, TableModel } from 'pg-schemata';

/**
 * Define a migration that creates tables from their schema objects.
 *
 * pg-schemata's checksum covers the description and the text of `up()`, which
 * stay the same when a schema object is edited. The hash in the description
 * makes that edit stop `db:migrate`.
 * @param {string} id
 * @param {object[]} schemas Tables in the order to create them, so a table
 * comes after those its foreign keys name.
 */
export function createTablesMigration(id, schemas) {
  const hash = createHash('sha256')
    .update(JSON.stringify(schemas))
    .digest('hex');
  return defineMigration({
    id,
    description: `Create tables, schema ${hash}`,
    up: async ({ db, pgp, logger }) => {
      for (const schema of schemas)
        await new TableModel(db, pgp, schema, logger).createTable();
    },
  });
}
