# NAP

NAP is an accounting and project management system for businesses that track
costs by project across one or more companies. The first release focuses on
construction, including home building. Consulting firms and other businesses
that track project costs may follow.

The repository contains the design documents, development tools, and the code
that creates and connects to NAP's databases. The API does not start yet.

| Read                                 | For                              |
| ------------------------------------ | -------------------------------- |
| [Requirements](docs/requirements.md) | What NAP must do                 |
| [Architecture](docs/architecture.md) | How it is designed               |
| [Conventions](docs/conventions.md)   | The rules for writing its code   |
| [Workflows](docs/workflows/)         | How shared infrastructure works  |
| [Progress](docs/progress.md)         | What is done and what comes next |

## Development

Install the Node version in `.nvmrc`, then run `npm ci`.

### PostgreSQL

NAP needs a local PostgreSQL 19 server. Use Docker unless you already run
PostgreSQL on your machine. Then [create the databases](#create-the-databases).

#### With Docker (recommended)

1. Install Docker: Docker Desktop on macOS or Windows (OrbStack or Colima also
   work on macOS), or Docker Engine with the Compose plugin on Linux.
2. From the repository root, start the server. The first run downloads the
   image.

   ```sh
   docker compose up -d
   docker compose ps    # wait until it shows "healthy"
   ```

If port 5432 is taken, use `NAP_PG_PORT=5433 docker compose up -d`. The superuser
URL is `postgres://postgres:postgres@localhost:5432/postgres`, with your port if
you changed it.

| Task                   | Command                  |
| ---------------------- | ------------------------ |
| Stop, keeping the data | `docker compose stop`    |
| Start again            | `docker compose start`   |
| Delete it and its data | `docker compose down -v` |

#### With a server you already run

Homebrew, EDB, and other installs work if the server is version 19 and you have
a superuser login. NAP creates its own roles and databases there, all with names
starting with `nap_`.

Both `npm run db:reset` and `npm test` set the passwords of `nap_owner` and
`nap_app` to the role's name. `npm test` also drops any database starting with
`nap_test_` that does not belong to a current test file.

1. Find your superuser URL. Use your server's port, which may not be 5432 if you
   run more than one version.

   | Install  | Superuser URL                                            |
   | -------- | -------------------------------------------------------- |
   | Homebrew | `postgres://<your OS username>@localhost:5432/postgres`  |
   | EDB      | `postgres://postgres:<password>@localhost:5432/postgres` |

   The EDB password is the one you chose in the installer.

2. Check that the URL reaches version 19.

   ```sh
   psql "<superuser URL>" -c "SHOW server_version"
   ```

#### Create the databases

1. Copy the example files. Git ignores the copies.

   ```sh
   cp .env.example .env
   cp .env.migrate.example .env.migrate
   ```

2. If you do not use the Docker server on port 5432, change the port in every
   URL in both files. For a server you already run, also set
   `NAP_TEST_DATABASE_URL` to your superuser URL. Write the host the same way in
   every URL: `db:reset` refuses a mix of `localhost` and `127.0.0.1`.
3. Create NAP's [databases](docs/architecture.md#databases).

   ```sh
   npm run db:reset
   ```

| Task                                       | Command              |
| ------------------------------------------ | -------------------- |
| Apply new migrations, keeping the data     | `npm run db:migrate` |
| Delete all development data and start over | `npm run db:reset`   |
| Run the tests, in databases of their own   | `npm test`           |

### Checks

Run the checks listed in [Repository](docs/conventions.md#repository) before
opening a pull request.

## License

Copyright (c) 2026-present NapSoft, LLC. Licensed under the GNU Affero General
Public License, version 3 or later. See [LICENSE](LICENSE).
