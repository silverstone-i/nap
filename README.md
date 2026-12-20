# NAP

NAP ("Not Another Program", or "Next-generation Accounting Platform") is a
project-native, multi-company enterprise resource planning (ERP) system for
construction businesses, home builders included. It carries a project from
estimate through sale, contract, schedule, cost, invoice, and payment to the
general ledger.

NAP is in early development. See the [requirements](docs/requirements.md).

## Development

Install the Node version in `.nvmrc`, then run `npm ci`.

Run these checks before opening a pull request. Continuous integration runs the
same ones.

```sh
npm run lint
npm run format:check
npm test
npm run licenses
```

Every commit needs a `Signed-off-by` line, which asserts the Developer
Certificate of Origin (DCO). Use `git commit -s`, or **Commit (Signed Off)** in
VS Code. A hook rejects a commit without one.

`.licenses-allowed.json` lists the licenses a production dependency may have.
Add to it in the pull request that brings in the dependency.

## License

Copyright (c) 2026-present NapSoft, LLC. Licensed under the GNU Affero General
Public License, version 3 or later. See [LICENSE](LICENSE).
