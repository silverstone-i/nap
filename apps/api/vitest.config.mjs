/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    name: 'api',
    environment: 'node',
    include: ['tests/**/*.test.js'],
    globalSetup: ['tests/helpers/global-setup.js'],
    testTimeout: 30000,
    hookTimeout: 60000,
  },
});
