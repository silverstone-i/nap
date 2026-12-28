/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { defineConfig } from 'vitest/config';

// Each workspace with tests has its own Vitest configuration.
export default defineConfig({
  test: {
    projects: [
      'apps/*/vitest.config.mjs',
      'packages/*/vitest.config.mjs',
      {
        test: {
          name: 'scripts',
          environment: 'node',
          include: ['scripts/tests/**/*.test.mjs'],
          testTimeout: 30000,
        },
      },
    ],
  },
});
