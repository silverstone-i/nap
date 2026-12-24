# NAP

NAP ("Not Another Program", or "Next-generation Accounting Platform") is a
project-native, multi-company enterprise resource planning (ERP) system for
construction businesses, home builders included. It carries a project from
estimate through sale, contract, schedule, cost, invoice, and payment to the
general ledger.

NAP is in early development. See the [requirements](docs/requirements.md).

## Development

Install the Node version in `.nvmrc`, then run `npm ci`.

### PostgreSQL

NAP and its database tests need PostgreSQL 19. `compose.yaml` runs it in
Docker, so you don't install PostgreSQL yourself.

1. Install Docker: Docker Desktop on macOS or Windows (OrbStack or Colima also
   work on macOS), or Docker Engine with the Compose plugin on Linux.
2. From the repository root, start the server. The first run downloads the
   image.

   ```sh
   docker compose up -d
   docker compose ps    # wait until it shows "healthy"
   ```

3. Tests reach it through `NAP_TEST_DATABASE_URL`. Its port is the one the
   container publishes, 5432 unless you set `NAP_PG_PORT`:

   ```sh
   export NAP_TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres
   ```

If port 5432 is taken, start it with `NAP_PG_PORT=5433 docker compose up -d`
and use that port in the URL.

| Task                   | Command                  |
| ---------------------- | ------------------------ |
| Stop, keeping the data | `docker compose stop`    |
| Start again            | `docker compose start`   |
| Delete it and its data | `docker compose down -v` |

### Checks

Run the checks listed in [Repository](docs/conventions.md#repository) before
opening a pull request. Continuous integration runs the same ones.

Commit sign-off, allowed licenses, and the other repository rules are in
[Repository](docs/conventions.md#repository).

## License

Copyright (c) 2026-present NapSoft, LLC. Licensed under the GNU Affero General
Public License, version 3 or later. See [LICENSE](LICENSE).
