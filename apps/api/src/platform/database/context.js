/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { AsyncLocalStorage } from 'node:async_hooks';

// pg-schemata asks for the actor through a function without arguments, so the
// running transaction's context is also held here.
const contexts = new AsyncLocalStorage();

export function runInContext(context, work) {
  return contexts.run(context, work);
}

/** The context of the running transaction, or undefined outside one. */
export function currentContext() {
  return contexts.getStore();
}

/** The login making the change. Null means the system did it. */
export function currentActor() {
  return currentContext()?.actor_id ?? null;
}
