/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { readOwnerConfig } from '../platform/config.js';
import { describeError } from '../platform/database/errors.js';
import { migrateDatabases } from '../platform/database/migrate.js';

try {
  await migrateDatabases(readOwnerConfig(process.env), { log: console.log });
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
