/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { createTablesMigration } from '../create-tables-migration.js';

export const createPlatformTables = schemas =>
  createTablesMigration('0001-create-tables', schemas);
