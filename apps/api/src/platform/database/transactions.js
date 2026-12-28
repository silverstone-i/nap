/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { runInContext } from './context.js';
import { platformHandle, shardHandle } from './handles.js';

// The third argument of set_config ends each setting with the transaction, so a
// pooled connection never carries one into the next.
const SET_CONTEXT = `
  SELECT set_config('nap.tenant_id', $<tenant_id>, true),
         set_config('nap.actor_id', $<actor_id>, true),
         set_config('nap.request_id', $<request_id>, true),
         set_config('nap.support_session_id', $<support_session_id>, true)`;

function transaction(handle, context, work) {
  return runInContext(context, () =>
    handle.tx(async tx => {
      await tx.one(SET_CONTEXT, {
        tenant_id: context.tenant_id ?? '',
        actor_id: context.actor_id ?? '',
        request_id: context.request_id ?? '',
        support_session_id: context.support_session_id ?? '',
      });
      return work(tx);
    })
  );
}

/**
 * Run work in one transaction on the platform database.
 * @param context `actor_id`, `request_id`, and `support_session_id`, each optional.
 * @param work Receives the transaction, which carries the modules' models.
 */
export async function platformTransaction(context, work) {
  const { actor_id, request_id, support_session_id } = context;
  return transaction(
    platformHandle(),
    { actor_id, request_id, support_session_id },
    work
  );
}

/**
 * Run work in one transaction on a shard, for one tenant.
 * @param {number} shard The shard's number.
 * @param context As for the platform, with a required `tenant_id`.
 * @param work Receives the transaction, which carries the modules' models.
 */
export async function shardTransaction(shard, context, work) {
  // The policy would hide every row anyway, but an error is easier to find.
  if (!context.tenant_id)
    throw new Error('A shard transaction needs a tenant_id');
  return transaction(shardHandle(shard), { ...context }, work);
}
