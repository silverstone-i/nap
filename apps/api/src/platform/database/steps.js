/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { currentContext } from './context.js';

const UNIQUE_VIOLATION = '23505';

/** The step's row already exists, so its transaction must end. */
class StepRecorded extends Error {}

async function insertStep(tx, step) {
  const { tenant_id } = currentContext();
  try {
    return await tx.operationSteps.insert({
      ...step,
      ...(tenant_id && { tenant_id }),
      status: 'COMPLETED',
      created_records: [],
    });
  } catch (error) {
    if (error.code === UNIQUE_VIOLATION) throw new StepRecorded();
    throw error;
  }
}

/**
 * Run one step of an operation once, however often it is retried.
 *
 * The step's row goes in before the work. Of two retries at once, the second
 * waits on the unique key until the first commits or rolls back.
 * @param transaction Takes `work` and runs it in a transaction on the step's
 * database, such as `work => shardTransaction(1, context, work)`.
 * @param {{ operation_id: string, step_name: string }} step
 * @param work Receives the transaction and returns the records it created, as
 * a list of `{ table, id }`, which is empty if it created none.
 * @returns The records the step created, now or on an earlier run.
 * @throws An error with the code `OPERATION_CANCELLED` if Cancel recorded the
 * step first.
 */
export async function runStep(transaction, { operation_id, step_name }, work) {
  try {
    return await transaction(async tx => {
      const { id } = await insertStep(tx, { operation_id, step_name });
      const created_records = await work(tx);
      // Without the list, a retry could not report what the step created.
      if (!Array.isArray(created_records))
        throw new Error(
          `Step ${step_name} must return a list of the records it created`
        );
      await tx.operationSteps.update(id, { created_records });
      return created_records;
    });
  } catch (error) {
    if (!(error instanceof StepRecorded)) throw error;
  }

  const recorded = await transaction(tx =>
    tx.operationSteps.findOneBy([{ operation_id, step_name }])
  );
  if (recorded.status === 'CANCELLED')
    throw Object.assign(
      new Error(`Step ${step_name} was cancelled, so it cannot run`),
      { code: 'OPERATION_CANCELLED' }
    );
  return recorded.created_records;
}
