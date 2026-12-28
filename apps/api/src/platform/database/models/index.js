/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { createPlatformTables } from '../migrations/0001-create-tables.js';
import { Events, eventsSchema } from './events.js';
import {
  PlatformOperationSteps,
  platformOperationStepsSchema,
  ShardOperationSteps,
  shardOperationStepsSchema,
} from './operation-steps.js';

/** The tables `platform/` owns in every database. */
export const PLATFORM_TABLES = ['events', 'operation_steps'];

/**
 * Describe `platform/` as a module, so its tables migrate like any other's.
 * @param {'global' | 'tenant'} scope `global` for the platform database,
 * `tenant` for a shard.
 */
export function platformModule(scope) {
  const onShard = scope === 'tenant';
  return {
    name: 'platform',
    scope,
    models: {
      events: Events,
      operationSteps: onShard ? ShardOperationSteps : PlatformOperationSteps,
    },
    migrations: [
      createPlatformTables([
        eventsSchema,
        onShard ? shardOperationStepsSchema : platformOperationStepsSchema,
      ]),
    ],
  };
}
