/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { describe, expect, it, vi } from 'vitest';
import { runStep } from '../../../src/platform/database/steps.js';
import {
  platformTransaction,
  shardTransaction,
} from '../../../src/platform/database/transactions.js';
import { useDatabases } from '../../helpers/databases.js';
import { sampleModules } from '../../helpers/sample-module.js';

useDatabases({ modules: sampleModules });
const tenant_id = randomUUID();
const newStep = () => ({ operation_id: randomUUID(), step_name: 'step' });

describe.each([
  ['the platform', work => platformTransaction({}, work), {}],
  ['a shard', work => shardTransaction(1, { tenant_id }, work), { tenant_id }],
])('a step on %s', (_name, transaction, tenant) => {
  const createBill = memo => async tx => {
    const { id } = await tx.bills.insert({ tenant_id, memo });
    return [{ table: 'bills', id }];
  };
  const bills = memo => transaction(tx => tx.bills.findWhere([{ memo }]));

  it('runs once, and returns its records when retried', async () => {
    const step = newStep();
    const work = vi.fn(createBill(step.operation_id));
    const first = await runStep(transaction, step, work);
    // The caller did not get the first reply, so it tries again.
    const second = await runStep(transaction, step, work);
    expect(work).toHaveBeenCalledOnce();
    expect(second).toEqual(first);
    const [bill, ...others] = await bills(step.operation_id);
    expect(others).toEqual([]);
    expect(first).toEqual([{ table: 'bills', id: bill.id }]);
  });

  it('runs once when two retries run at once', async () => {
    const step = newStep();
    const work = vi.fn(async tx => {
      await sleep(200);
      return createBill(step.operation_id)(tx);
    });
    const [first, second] = await Promise.all([
      runStep(transaction, step, work),
      runStep(transaction, step, work),
    ]);
    expect(work).toHaveBeenCalledOnce();
    expect(second).toEqual(first);
    expect(await bills(step.operation_id)).toHaveLength(1);
  });

  it('lets the second of two retries run when the first fails', async () => {
    const step = newStep();
    const work = vi.fn(createBill(step.operation_id));
    work.mockImplementationOnce(async tx => {
      await createBill(step.operation_id)(tx);
      await sleep(200);
      throw new Error('The first retry failed');
    });
    const results = await Promise.allSettled([
      runStep(transaction, step, work),
      runStep(transaction, step, work),
    ]);
    expect(results.map(result => result.status).sort()).toEqual([
      'fulfilled',
      'rejected',
    ]);
    expect(await bills(step.operation_id)).toHaveLength(1);
  });

  it('does not run after Cancel recorded it', async () => {
    const step = newStep();
    await transaction(tx =>
      tx.operationSteps.insert({
        ...tenant,
        ...step,
        status: 'CANCELLED',
        created_records: [],
      })
    );
    const work = vi.fn();
    await expect(runStep(transaction, step, work)).rejects.toMatchObject({
      code: 'OPERATION_CANCELLED',
    });
    expect(work).not.toHaveBeenCalled();
  });

  it('rolls back work that does not return its records', async () => {
    const step = newStep();
    const work = async tx => {
      await createBill(step.operation_id)(tx);
    };
    await expect(runStep(transaction, step, work)).rejects.toThrow(
      /must return a list/
    );
    expect(await bills(step.operation_id)).toEqual([]);
  });

  it("reports the work's own unique violation", async () => {
    const step = newStep();
    const id = randomUUID();
    const work = async tx => {
      for (let i = 0; i < 2; i++)
        await tx.none('INSERT INTO bills (id, tenant_id) VALUES ($1, $2)', [
          id,
          tenant_id,
        ]);
    };
    await expect(runStep(transaction, step, work)).rejects.toMatchObject({
      code: '23505',
    });
  });
});
