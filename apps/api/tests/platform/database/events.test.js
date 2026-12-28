/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  platformTransaction,
  shardTransaction,
} from '../../../src/platform/database/transactions.js';
import { useDatabases } from '../../helpers/databases.js';
import { sampleModules } from '../../helpers/sample-module.js';

const databases = useDatabases({ modules: sampleModules });
const context = {
  tenant_id: randomUUID(),
  actor_id: randomUUID(),
  request_id: randomUUID(),
  support_session_id: randomUUID(),
};
const { tenant_id } = context;

describe.each([
  ['the platform', work => platformTransaction(context, work), 'platform'],
  ['a shard', work => shardTransaction(1, context, work), 'shard1'],
])('on %s', (_name, run, database) => {
  const eventsFor = id =>
    run(tx =>
      tx.events.findWhere([{ record_id: id }], 'AND', { orderBy: 'id' })
    );

  it('records each change with its values and context', async () => {
    const { id } = await run(tx =>
      tx.bills.insert({ tenant_id, memo: 'old', code_hash: 'SENSITIVE' })
    );
    await run(tx => tx.bills.update(id, { memo: 'new' }));
    await run(tx => tx.bills.delete(id));

    const events = await eventsFor(id);
    expect(events.map(event => event.action)).toEqual([
      'INSERT',
      'UPDATE',
      'DELETE',
    ]);
    const [inserted, updated, deleted] = events;
    expect(inserted.before_values).toBeNull();
    expect(inserted.after_values).toMatchObject({ id, memo: 'old' });
    expect(updated.before_values.memo).toBe('old');
    expect(updated.after_values.memo).toBe('new');
    expect(deleted.before_values.memo).toBe('new');
    expect(deleted.after_values).toBeNull();
    for (const event of events)
      expect(event).toMatchObject({
        tenant_id,
        table_name: 'bills',
        created_by: context.actor_id,
        request_id: context.request_id,
        support_session_id: context.support_session_id,
      });
  });

  it('leaves out sensitive columns', async () => {
    const { id } = await run(tx =>
      tx.bills.insert({ tenant_id, code_hash: 'SENSITIVE' })
    );
    const [event] = await eventsFor(id);
    expect(event.after_values).not.toHaveProperty('code_hash');
    expect(JSON.stringify(event)).not.toContain('SENSITIVE');
  });

  it('does not record platform/ tables', async () => {
    await run(tx =>
      tx.operationSteps.insert({
        ...(database === 'shard1' && { tenant_id }),
        operation_id: randomUUID(),
        step_name: 'step',
        status: 'COMPLETED',
        created_records: [],
      })
    );
    const found = await run(tx =>
      tx.events.findWhere([{ table_name: 'operation_steps' }])
    );
    expect(found).toEqual([]);
  });

  it('refuses to change or delete a posted record, for either role', async () => {
    const { id } = await run(tx => tx.bills.insert({ tenant_id }));
    await run(tx => tx.bills.update(id, { posted_at: new Date() }));
    const owner = databases.owner(databases.names[database]);
    for (const sql of [
      "UPDATE bills SET memo = 'changed' WHERE id = $1",
      'UPDATE bills SET posted_at = NULL WHERE id = $1',
      'DELETE FROM bills WHERE id = $1',
    ]) {
      await expect(run(tx => tx.none(sql, [id]))).rejects.toThrow(/posted/);
      await expect(owner.none(sql, [id])).rejects.toThrow(/posted/);
    }
  });

  // Last, because it leaves a constraint behind.
  it('rolls back a change whose event cannot be written', async () => {
    const owner = databases.owner(databases.names[database]);
    await owner.none(
      `ALTER TABLE events ADD CHECK (after_values ->> 'memo' <> 'refused')`
    );
    await expect(
      run(tx => tx.bills.insert({ tenant_id, memo: 'refused' }))
    ).rejects.toThrow();
    expect(await run(tx => tx.bills.findWhere([{ memo: 'refused' }]))).toEqual(
      []
    );
  });
});
