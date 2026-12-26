# NAP

NAP is an accounting and project management system for businesses that track
costs by project across one or more companies. The first release focuses on
construction, including home building. Consulting firms and other businesses
that track project costs may follow.

The repository contains the design documents, development tools, and Docker
configuration for PostgreSQL. The application is not built yet.

| Read                                 | For                              |
| ------------------------------------ | -------------------------------- |
| [Requirements](docs/requirements.md) | What NAP must do                 |
| [Architecture](docs/architecture.md) | How it is designed               |
| [Conventions](docs/conventions.md)   | The rules for writing its code   |
| [Progress](docs/progress.md)         | What is done and what comes next |

## Development

Install the Node version in `.nvmrc`, then run `npm ci`.

### PostgreSQL

Docker Compose starts PostgreSQL 19 locally. The commands to create NAP's
[databases](docs/architecture.md#databases) are planned for slice 1.

1. Install Docker: Docker Desktop on macOS or Windows (OrbStack or Colima also
   work on macOS), or Docker Engine with the Compose plugin on Linux.
2. From the repository root, start the server. The first run downloads the
   image.

   ```sh
   docker compose up -d
   docker compose ps    # wait until it shows "healthy"
   ```

If port 5432 is taken, use `NAP_PG_PORT=5433 docker compose up -d`.

| Task                   | Command                  |
| ---------------------- | ------------------------ |
| Stop, keeping the data | `docker compose stop`    |
| Start again            | `docker compose start`   |
| Delete it and its data | `docker compose down -v` |

### Checks

Run the checks listed in [Repository](docs/conventions.md#repository) before
opening a pull request.

## License

Copyright (c) 2026-present NapSoft, LLC. Licensed under the GNU Affero General
Public License, version 3 or later. See [LICENSE](LICENSE).
