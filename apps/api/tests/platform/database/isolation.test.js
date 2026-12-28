/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { shardHandle } from '../../../src/platform/database/handles.js';
import {
  platformTransaction,
  shardTransaction,
} from '../../../src/platform/database/transactions.js';
import { useDatabases } from '../../helpers/databases.js';
import { sampleModules } from '../../helpers/sample-module.js';

useDatabases({ modules: sampleModules });
const A = randomUUID();
const B = randomUUID();
const as = (tenant_id, work, shard = 1) =>
  shardTransaction(shard, { tenant_id }, work);
const count = async (tx, table) =>
  (await tx.one('SELECT count(*)::int AS n FROM $1:name', [table])).n;

const addBill = tenant_id =>
  as(tenant_id, tx => tx.bills.insert({ tenant_id, memo: 'original' }));
const addStep = tenant_id =>
  as(tenant_id, tx =>
    tx.operationSteps.insert({
      tenant_id,
      operation_id: randomUUID(),
      step_name: 'step',
      status: 'COMPLETED',
      created_records: [],
    })
  );

describe('tenant isolation on a shard', () => {
  it("hides another tenant's rows, events, and steps", async () => {
    await addBill(B);
    await addStep(B);
    for (const table of ['bills', 'events', 'operation_steps']) {
      expect(await as(A, tx => count(tx, table))).toBe(0);
      expect(await as(B, tx => count(tx, table))).toBeGreaterThan(0);
    }
  });

  it("changes none of another tenant's rows", async () => {
    const bill = await addBill(B);
    const step = await addStep(B);
    await as(A, async tx => {
      for (const [table, id] of [
        ['bills', bill.id],
        ['operation_steps', step.id],
      ]) {
        const update = await tx.result(
          'UPDATE $1:name SET updated_at = now() WHERE id = $2',
          [table, id]
        );
        const remove = await tx.result('DELETE FROM $1:name WHERE id = $2', [
          table,
          id,
        ]);
        expect(update.rowCount + remove.rowCount).toBe(0);
      }
    });
    const after = await as(B, tx => tx.bills.findById(bill.id));
    expect(after.memo).toBe('original');
  });

  it.each([
    ['bills', "INSERT INTO bills (tenant_id) VALUES ('$1:value')"],
    [
      'events',
      `INSERT INTO events (tenant_id, action, table_name, record_id)
       VALUES ('$1:value', 'INSERT', 'bills', uuidv7())`,
    ],
    [
      'operation_steps',
      `INSERT INTO operation_steps
         (tenant_id, operation_id, step_name, status, created_records)
       VALUES ('$1:value', uuidv7(), 'step', 'COMPLETED', '[]')`,
    ],
  ])('cannot insert into %s for another tenant', async (_table, sql) => {
    await expect(as(A, tx => tx.none(sql, [B]))).rejects.toThrow(
      /row-level security/
    );
  });

  it('cannot move a row to another tenant', async () => {
    const bill = await addBill(A);
    await expect(
      as(A, tx =>
        tx.none('UPDATE bills SET tenant_id = $1 WHERE id = $2', [B, bill.id])
      )
    ).rejects.toThrow(/row-level security/);
  });

  it('keeps the shards apart', async () => {
    const tenant = randomUUID();
    await as(tenant, tx => tx.bills.insert({ tenant_id: tenant }), 2);
    expect(await as(tenant, tx => count(tx, 'bills'), 1)).toBe(0);
    expect(await as(tenant, tx => count(tx, 'bills'), 2)).toBe(1);
  });

  it('refuses a transaction without a tenant or on an unknown shard', async () => {
    const work = () => {
      throw new Error('The work ran');
    };
    await expect(shardTransaction(1, {}, work)).rejects.toThrow(/tenant_id/);
    await expect(shardTransaction(9, { tenant_id: A }, work)).rejects.toThrow(
      /no shard 9/
    );
  });
});

describe('a nap_app connection to a shard', () => {
  it('reads nothing and writes nothing without a tenant', async () => {
    await addBill(A);
    expect(await count(shardHandle(1), 'bills')).toBe(0);
    await expect(
      shardHandle(1).none('INSERT INTO bills (tenant_id) VALUES ($1)', [A])
    ).rejects.toThrow(/row-level security/);
  });

  it('does not carry a tenant into its next use', async () => {
    // Use every connection in the pool for a tenant, then use them all again.
    const all = work => Promise.all(Array.from({ length: 10 }, work));
    await addBill(A);
    await all(() =>
      as(A, async tx => {
        await tx.one('SELECT pg_sleep(0.1)::text');
        expect(await count(tx, 'bills')).toBeGreaterThan(0);
      })
    );
    await all(async () => {
      expect(await count(shardHandle(1), 'bills')).toBe(0);
    });
  });

  it.each([
    ['truncate a table', 'TRUNCATE bills', /permission denied/],
    ['alter a table', 'ALTER TABLE bills ADD extra text', /must be owner/],
    [
      'drop the policy',
      'DROP POLICY tenant_isolation ON bills',
      /must be owner/,
    ],
    [
      'change an event',
      "UPDATE events SET action = 'DELETE'",
      /permission denied/,
    ],
    ['delete an event', 'DELETE FROM events', /permission denied/],
    ['read migrations', 'SELECT * FROM schema_migrations', /permission denied/],
    ['create a table', 'CREATE TABLE extra (id int)', /permission denied/],
  ])('cannot %s', async (_action, sql, message) => {
    await expect(as(A, tx => tx.none(sql))).rejects.toThrow(message);
  });
});

describe('context', () => {
  it('gives each concurrent transaction its own actor', async () => {
    // More than the pool holds, so some wait for a connection.
    const actors = Array.from({ length: 25 }, () => randomUUID());
    const bills = await Promise.all(
      actors.map(actor_id =>
        shardTransaction(1, { tenant_id: A, actor_id }, async tx => {
          await tx.one('SELECT pg_sleep(0.01)::text');
          return tx.bills.insert({ tenant_id: A });
        })
      )
    );
    expect(bills.map(bill => bill.created_by)).toEqual(actors);
  });

  it('records the system as null', async () => {
    const bill = await platformTransaction({}, tx =>
      tx.bills.insert({ tenant_id: A })
    );
    expect(bill.created_by).toBeNull();
  });

  it('reads a date as a string', async () => {
    const bill = await as(A, tx =>
      tx.bills.insert({ tenant_id: A, bill_date: '2026-01-31' })
    );
    expect(bill.bill_date).toBe('2026-01-31');
    const { dates } = await as(A, tx =>
      tx.one("SELECT ARRAY['2026-01-31'::date, NULL] AS dates")
    );
    expect(dates).toEqual(['2026-01-31', null]);
  });
});
