/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { TableModel } from 'pg-schemata';
import { auditFields, id, tenantId } from '../../../lib/columns.js';

const columns = [
  { name: 'operation_id', type: 'uuid', notNull: true, immutable: true },
  { name: 'step_name', type: 'text', notNull: true, immutable: true },
  { name: 'status', type: 'text', notNull: true },
  {
    name: 'created_records',
    type: 'jsonb',
    notNull: true,
    colProps: { mod: ':json' },
  },
];

const checks = [
  { type: 'Check', expression: "status IN ('COMPLETED', 'CANCELLED')" },
];

/** One row for each finished or cancelled step of an operation. */
export const platformOperationStepsSchema = {
  dbSchema: 'public',
  table: 'operation_steps',
  hasAuditFields: auditFields,
  columns: [id, ...columns],
  constraints: {
    primaryKey: ['id'],
    unique: [['operation_id', 'step_name']],
    checks,
  },
};

/** On a shard, a step also belongs to the tenant whose data it writes. */
export const shardOperationStepsSchema = {
  ...platformOperationStepsSchema,
  columns: [id, tenantId, ...columns],
  constraints: {
    primaryKey: ['id'],
    unique: [
      ['tenant_id', 'id'],
      ['tenant_id', 'operation_id', 'step_name'],
    ],
    checks,
  },
};

export class PlatformOperationSteps extends TableModel {
  constructor(db, pgp, logger) {
    super(db, pgp, platformOperationStepsSchema, logger);
  }
}

export class ShardOperationSteps extends TableModel {
  constructor(db, pgp, logger) {
    super(db, pgp, shardOperationStepsSchema, logger);
  }
}
