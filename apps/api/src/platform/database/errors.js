/*
 * Copyright (c) 2026–present NapSoft, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/**
 * Describe an error with the database error behind it. pg-schemata replaces
 * the message PostgreSQL gave and keeps the original beside it.
 */
export function describeError(error) {
  const parts = [];
  for (let e = error; e; e = e.cause ?? e.original)
    // Node reports a refused connection to localhost without a message.
    parts.push(e.message || e.code || e.name);
  return [...new Set(parts)].join(': ');
}
