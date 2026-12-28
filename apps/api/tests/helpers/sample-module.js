/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { TableModel } from 'pg-schemata';
import { auditFields, id, tenantId } from '../../src/lib/columns.js';
import { createTablesMigration } from '../../src/platform/database/create-tables-migration.js';

export const billsSchema = {
  dbSchema: 'public',
  table: 'bills',
  hasAuditFields: auditFields,
  columns: [
    id,
    tenantId,
    { name: 'memo', type: 'text' },
    { name: 'bill_date', type: 'date' },
    { name: 'code_hash', type: 'text' },
    { name: 'posted_at', type: 'timestamptz' },
  ],
  constraints: { primaryKey: ['id'], unique: [['tenant_id', 'id']] },
};

export const billLinesSchema = {
  dbSchema: 'public',
  table: 'bill_lines',
  hasAuditFields: auditFields,
  columns: [
    id,
    tenantId,
    { name: 'bill_id', type: 'uuid', notNull: true, immutable: true },
    { name: 'memo', type: 'text' },
  ],
  constraints: {
    primaryKey: ['id'],
    unique: [['tenant_id', 'id']],
    foreignKeys: [
      {
        type: 'ForeignKey',
        columns: ['tenant_id', 'bill_id'],
        references: { table: 'bills', columns: ['tenant_id', 'id'] },
      },
    ],
  },
};

const modelOf = schema =>
  class extends TableModel {
    constructor(db, pgp, logger) {
      super(db, pgp, schema, logger);
    }
  };

/** A small module, since `platform/` has no business tables of its own. */
export function sampleModule(scope, schemas = [billsSchema, billLinesSchema]) {
  const [bills, billLines] = schemas;
  return {
    name: `sample-${scope}`,
    scope,
    models: {
      bills: modelOf(bills),
      ...(billLines && { billLines: modelOf(billLines) }),
    },
    migrations: [createTablesMigration('0001-create-tables', schemas)],
  };
}

export const sampleModules = [sampleModule('global'), sampleModule('tenant')];
