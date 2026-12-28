/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { TableModel } from 'pg-schemata';
import { auditFields, id, tenantId } from '../../../lib/columns.js';

/** One row for each inserted, updated, or deleted row. A trigger writes it. */
export const eventsSchema = {
  dbSchema: 'public',
  table: 'events',
  hasAuditFields: auditFields,
  columns: [
    id,
    tenantId,
    { name: 'action', type: 'text', notNull: true },
    { name: 'table_name', type: 'text', notNull: true },
    { name: 'record_id', type: 'uuid', notNull: true },
    { name: 'before_values', type: 'jsonb', colProps: { mod: ':json' } },
    { name: 'after_values', type: 'jsonb', colProps: { mod: ':json' } },
    { name: 'request_id', type: 'uuid' },
    { name: 'support_session_id', type: 'uuid' },
  ],
  constraints: {
    primaryKey: ['id'],
    unique: [['tenant_id', 'id']],
    checks: [
      {
        type: 'Check',
        expression: "action IN ('INSERT', 'UPDATE', 'DELETE')",
      },
    ],
  },
};

export class Events extends TableModel {
  constructor(db, pgp, logger) {
    super(db, pgp, eventsSchema, logger);
  }
}
