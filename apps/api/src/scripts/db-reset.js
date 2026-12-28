/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describeError } from '../platform/database/errors.js';
import { resetDatabases } from '../platform/database/reset.js';

try {
  await resetDatabases(process.env, { log: console.log });
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
