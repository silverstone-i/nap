/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/** The audit columns every table has. A null actor means the system. */
export const auditFields = {
  enabled: true,
  userFields: { type: 'uuid', nullable: true, default: null },
};

/** The `id` column every table has. */
export const id = {
  name: 'id',
  type: 'uuid',
  default: 'uuidv7()',
  notNull: true,
  immutable: true,
};

/** The `tenant_id` column every table with tenant data has. */
export const tenantId = {
  name: 'tenant_id',
  type: 'uuid',
  notNull: true,
  immutable: true,
};
