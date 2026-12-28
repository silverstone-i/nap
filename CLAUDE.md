# NAP

Read [Next](docs/progress.md#next) first. Follow the [requirements](docs/requirements.md),
[architecture](docs/architecture.md), and [conventions](docs/conventions.md).

## Every session

- Plan only the work in Next. A slice may span several sessions and
  pull requests. Follow the [branch rules](docs/conventions.md#repository)
  for each pull request.
- Ask before making an unresolved architectural decision or any other choice
  that would be expensive to reverse. For routine choices, use the simplest
  option that meets the requirements and record the assumption.
- Do not start, upgrade, or sign up for a paid service. Use a free local
  alternative or ask the maintainer.
- Before stopping, follow the [repository rules](docs/conventions.md#repository)
  for checks and the changelog. Update [progress](docs/progress.md) with the
  work completed, check results, assumptions, and next task.
- Report what works, test results, assumptions needing review, and remaining
  work. Leave changes uncommitted for review. Do not commit, push, open a pull
  request, merge, or deploy.

## Databases

Before designing a table or a write, read [Databases](docs/architecture.md#databases),
[Work across databases](docs/architecture.md#work-across-databases), and the
[database conventions](docs/conventions.md#database).

- Do not add a service, message broker, outbox, distributed transaction, other
  infrastructure, or new architectural layer without the maintainer's approval.

## Every slice

1. Plan the page for the slice. Use `docs/modules/<module>.md` for a module
   or `docs/workflows/<workflow>.md` for shared infrastructure or work across
   modules. Follow the [documentation rules](docs/requirements.md#documentation).
2. Evaluate the slice's [deferred decisions](docs/deferred-decisions.md).
   Explain which proposals to keep, revise, or drop and flag open questions.
3. Write or update the page. Include database placement, tests, and proposed
   decisions. Stop for the maintainer's approval before writing code.
4. After approval, remove resolved entries from `docs/deferred-decisions.md`.
   Keep proposals that still apply to later slices. Plan and implement the
   approved work.
5. Check the page against the code and correct any differences. Meet the
   [completion criteria](docs/requirements.md#how-to-work) before starting
   another slice.
6. `/nap-ship pr done` means the slice is finished. Before committing, mark it
   Done in `docs/progress.md` and set Next to the following slice. Without
   `done`, leave the slice's status alone and set Next to its remaining work.
