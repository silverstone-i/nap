/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { createHash } from 'node:crypto';
import { globSync } from 'node:fs';
import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const TESTS = fileURLToPath(new URL('../', import.meta.url));

export const TEMPLATES = {
  platform: 'nap_test_template_platform',
  shard: 'nap_test_template_shard',
};

// PostgreSQL cuts a name at 63 bytes. This leaves room for the prefix and the
// longest suffix.
const MAX_FILE = 45;

/** The databases of one test file, given its absolute path. */
export function databaseNames(file) {
  const path = relative(TESTS, file).replace(/\.test\.js$/, '');
  let slug = path.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  if (slug.length > MAX_FILE) {
    const hash = createHash('sha256').update(path).digest('hex').slice(0, 8);
    slug = `${slug.slice(0, MAX_FILE - 9)}_${hash}`;
  }
  return {
    platform: `nap_test_${slug}_platform`,
    shard1: `nap_test_${slug}_shard_1`,
    shard2: `nap_test_${slug}_shard_2`,
  };
}

/** The databases that any existing test file may have. */
export function allDatabaseNames() {
  return globSync('**/*.test.js', { cwd: TESTS }).flatMap(file =>
    Object.values(databaseNames(`${TESTS}${file}`))
  );
}
