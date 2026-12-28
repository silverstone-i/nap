# NAP requirements

The first release supports construction businesses, including home builders.
Track each project's costs from estimate through payment to the general ledger.
Napsoft hosts NAP. Each customer is a tenant.

## How to work

Keep the codebase small enough for one developer to understand and extend.
Choose the simpler design when both meet the requirements. Wait for a second
use before adding an abstraction.

Follow the [slice order](progress.md#slices). After the foundation, each slice
delivers one usable feature, from migration through screens and tests.
Omit unfinished modules, placeholder screens, stubs, and disabled menu items.

A slice is complete when its documentation matches the code, the
[repository checks](conventions.md#repository) pass, and its main user
journey has been run in the app where applicable.

## Words with one meaning

Use each word for one concept in code, database, API, screens, and docs.

| Word              | Meaning                                                                                                                                                         |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tenant            | A customer of Napsoft. Napsoft bills the tenant, never its companies. Napsoft is also a tenant, marked `is_napsoft`, with added capabilities to run the service |
| Login             | An email and password. One login can belong to several tenants                                                                                                  |
| Membership        | One login acting as one person in one tenant                                                                                                                    |
| Party             | Any directory record: employee, contact, vendor, client, vendor contact, client contact                                                                         |
| Organization      | A vendor or a client                                                                                                                                            |
| Vendor            | Who the tenant buys from: suppliers and subcontractors. A subcontractor is a vendor with a contract, not a separate kind of party                               |
| Client            | Who the tenant sells to. For a home builder, the unit being sold; its buyers are client contacts                                                                |
| Napsoft client    | The client record in Napsoft's own directory that stands for a customer tenant                                                                                  |
| Company           | A business entity within a tenant that keeps its own books and financial statements                                                                             |
| Shared profile    | A business's names, tax ID, and addresses shared with linked tenants                                                                                            |
| Profile manager   | A login at a vendor or client that is not a tenant, allowed to edit its shared profile and nothing else                                                         |
| Role              | A named set of capabilities                                                                                                                                     |
| Designation       | What a contact is for: Primary, Billing, or Notifications                                                                                                       |
| Capability        | A permission in the form `TENANT::module::router::action`                                                                                                       |
| Archive           | To hide a record without removing it                                                                                                                            |
| Platform database | The database shared by all tenants                                                                                                                              |
| Tenant directory  | The platform's list of tenants, their status, and their shard                                                                                                   |
| Shard             | A database that holds business data for one or more tenants                                                                                                     |
| Restore           | To bring back an archived record                                                                                                                                |

## Identity and access

### Sign-in and sessions

- Passwords must be 8 to 128 characters. An administrator may set a shorter
  temporary password, which the person must replace at first sign-in before
  reaching anything else.
- Changing your own password requires the current password and the new password.
- NAP never stores a password in plain text.
- Sessions are stored in the platform database. The browser stores a random
  session token in a cookie marked `HttpOnly`, `SameSite=Lax`, and, in
  production, `Secure`. The database stores only a hash of the token.
- A session expires after 30 minutes of inactivity or 12 hours after sign-in,
  whichever comes first.
- A login can have up to 10 active sessions. Signing in when 10 are already
  active ends the oldest one.
- NAP issues a new session token, and the old one stops working, when a person
  signs in, changes their password, or switches context.
- Throttle failed sign-ins over 15 minutes: lock the pair of email and network
  address at 5 failures, the account at 20, and the network address at 100, with
  short growing delays before the last two. A browser that signed in before is
  exempt from the account lock, so an attacker cannot lock someone out. Every
  rejection reads the same and takes the same time.
- State-changing requests must come from the application's own origin, checked
  by the `Origin` header, then `Referer`.
- When a session ends in one tab, every tab of that browser returns to sign-in
  and can resume where it was.

### Choosing what to act as

After sign-in, a login picks one context: a membership, or a shared profile it
manages.
With only one, skip the choice. The picker groups memberships by tenant and
shows the person or organization each stands for. A login may hold several
memberships in one tenant, for example as a contact of two clients. The session
uses the roles of the selected membership only.

Napsoft staff whose roles reach other tenants can also pick a customer's tenant.
They keep their Napsoft membership and its roles.

### Capabilities

- Each route that requires a capability declares one `module::router::action`. The server adds the target
  tenant's code to form the required capability. The API refuses to start if a
  protected route has no declared capability, or if `read` is used on a route
  that changes data.
- Roles hold patterns. Any part can be `*`. A tenant `*` never matches Napsoft;
  reaching Napsoft takes its code, `NAP`.
- The target tenant must be entitled to the module, whatever the pattern.
- Roles belong to the tenant and attach to memberships.
- Every route after sign-in requires a session. Only two groups of routes
  need no capability check. People can manage their own session, password,
  and member profile. Profile managers can manage their selected shared profile.
- No role or user bypasses the check, including `platform_admin`.
- If a lookup fails during the check, deny the request.
- A change to a role, membership, entitlement, or tenant's status applies to the
  next request.

| Seeded role      | Where        | Grants                                                                              |
| ---------------- | ------------ | ----------------------------------------------------------------------------------- |
| `platform_admin` | Napsoft      | `*::*::*::*`, `NAP::*::*::*`                                                        |
| `support`        | Napsoft      | `*::*::*::read`, `*::admin-tenancy::users::impersonate`, `NAP::support::tickets::*` |
| `tenant_admin`   | Every tenant | `<CODE>::*::*::*`                                                                   |

Seeded roles cannot be changed. Tenants add their own. People can grant only
what their own patterns cover. The last `tenant_admin` of a tenant and the last
`platform_admin` cannot be removed.

The operation decides the capability, not the database that stores the record.
Running the service, such as provisioning a tenant, assigning its shard, or
changing its entitlements, uses `NAP` capabilities. A tenant's own work uses the
tenant's code, even when the platform database stores the result, such as giving
an employee a membership or approving a vendor's profile change.

### Support

- Napsoft staff have no special mode; their roles decide what they can read.
- A `platform_admin` can write in a customer's tenant only under an open ticket.
- A `support` user can write there only by impersonating one of its users, with
  an open ticket and consent from that user or a `tenant_admin`. While
  impersonating, only that user's capabilities apply.
- Every such write appears in the customer's support log, whichever database it
  changed, with the staff member, the customer-facing ticket text, and the values
  before and after. The tenant's administrators can read it.
- Tickets belong to Napsoft's tenant. Consent and support sessions belong to the
  customer's tenant, and a session keeps its own copy of the ticket text.

## Running the service

Napsoft staff work from Tenants, Portal Users, and Sessions screens.

- **Bootstrap.** A command creates the Napsoft tenant, its shared profile, and
  its first login, which holds `platform_admin`. It runs the same code as the
  screens, and running it again finishes a setup that failed. That login is for
  setup and recovery and has no employee record.
- **Provisioning a tenant.** Enter the country and tax ID to find an existing
  shared profile. Select the match or enter the legal name, optional "doing
  business as" (DBA) name, and location address. Supply the tenant code and
  the first administrator's name, email, and phone. Set a temporary password
  if the email has no login.
  Provisioning assigns the tenant a shard and creates or links its shared
  profile. It creates the tenant, the Napsoft client, the seeded roles and labels, and the
  administrator as an employee who holds `tenant_admin` and all three
  designations. The address becomes the default location and bill-to. The
  tenant opens once all of that exists; see
  [Unfinished setup](#unfinished-setup). Napsoft clients are created only this
  way. The tenant's users take over the shared profile, and any previous
  profile managers lose access.
- **Entitlements.** Turn a module on or off for a tenant. Each tenant has only
  the modules its business needs; there are no tiers or plans. The business
  modules, from companies to accounts receivable, need an entitlement; the
  rest are always on. Each module names the modules it requires: turning one
  on needs those on, and one that another needs cannot be turned off. Turning
  a module off hides it and keeps its data. Pricing and billing tenants for
  modules are out of scope.
- **Portal Users.** See a login's memberships. Reset its password, unlock,
  disable, or enable it. Resetting or disabling ends its sessions.
- **Sessions.** List, filter, and revoke, one or many.

Archiving a tenant also archives its Napsoft client.

### Unfinished setup

Provisioning a tenant and turning on portal access each write to more than one
database, so either can stop partway.

- Until setup finishes, the tenant or membership is pending and grants no
  access. A pending setup never expires.
- Finished work is kept, and an administrator selects **Retry** or **Cancel**.
- Retry checks that the administrator is still allowed to do the work, then
  continues the same setup. It skips the steps that finished and never creates a
  record twice, even when two people retry at once.
- Retry asks for any missing detail that a remaining step needs.
- Cancel archives only the records created for that setup alone. Existing
  logins, existing shared profiles, and all audit records stay. A tenant code
  reserved for the setup is released. A cancelled setup cannot be retried.

## Shared profiles

Each business maintains one shared profile. Linked tenants use the details
they approve. Every tenant, including Napsoft, edits its own profile on the
Shared Profile screen. A vendor or business client can manage its profile
after accepting an invitation.

A profile holds the legal name, DBA name, tax ID, and addresses. US businesses
also supply their IRS Form W-9 tax classification. Record sole proprietor,
partnership, C corporation, S corporation, or limited liability company (LLC).
For an LLC, record how it is taxed.

A home buyer's unit stays private to the tenant. A tenant's
[companies](#companies) have no shared profiles.

Each tenant keeps its own private details about an organization: contacts,
organization emails and phones, designations, labels, and account owner.

### Joining

1. When adding a vendor or business client, enter its country and tax ID.
   NAP checks for an existing profile before sending an invitation.
2. If a profile exists, send its managers a link request. The tenant sees
   none of the profile until a manager confirms the link.
3. Otherwise, invite someone at the business with a temporary password.
   On acceptance, check for a match again. If another tenant has since
   registered the business, follow step 2.
4. If there is still no match, create the profile from the tenant's latest
   details and link it. The invitee supplies any missing US tax classification
   for the tenant to approve.

Until the link is confirmed, the tenant can edit its own details. Once linked,
attempts to edit shared details return `409 PROFILE_MANAGED`.

Only one active profile may use a given country and tax ID combination.
For a business that is itself a tenant, users who can edit its Shared Profile
screen handle link requests.

### Changes

| Change                                                             | Effect for each linked tenant       |
| ------------------------------------------------------------------ | ----------------------------------- |
| Legal name, DBA name, tax ID, tax classification, remit-to address | Waits until that tenant approves it |
| Any other address                                                  | Applies at once, with a notice      |
| Anything on Napsoft's own profile                                  | Applies at once                     |

- A tenant sees current and proposed values side by side, and approves or
  rejects with a reason. The business sees who has approved, who is waiting, and
  why anyone rejected.
- Approval covers the latest version. Approving an older one returns
  `409 CHANGE_SUPERSEDED`.
- Each tenant decides for itself. It keeps using the version it last approved,
  and pays to that version's remit-to address, even if another tenant has
  approved a newer one. After a rejection, the old values stay. The tenant can
  still approve that version later, unless the business has made a newer change,
  which then waits for approval instead.
- A new link starts with the names, tax ID, tax classification, and remit-to
  waiting for approval, so an impostor who joins first cannot redirect a
  payment. The tenant that sent the invitation approves only what was entered
  while accepting, because the rest started from its own details.
- Napsoft approves its customers' changes the same way, on the Napsoft client.

**Buyouts.** A profile manager marks the business as now part of another, identified
by country and tax ID, and a profile manager there confirms. Each tenant then approves
moving its organization to the new profile, keeping its contacts. A tenant
linked to both businesses archives one of its two organizations to approve. The
old profile stays active until every tenant has moved. A tenant's own profile
cannot become part of another. When a tenant is bought, by another tenant or by
a business that does not use NAP, merging the two is a migration the new owner
plans, and is out of scope.

**Profile managers.** A profile manager can invite others. A business that is not
a tenant always keeps at least one. If the only one has left, a Napsoft operator
names another and records the reason.

**Versions.** NAP keeps every version of the details that need approval and
never changes one. A tenant's approval names the version it approved, so no
tenant keeps its own copy of a shared profile. Until a tenant approves its first
version, it uses the details it typed.

## Business directory

- A party is an employee, contact, vendor, client, vendor contact, or client
  contact, and never changes kind. Each has emails, phones, and addresses, with
  at most one primary of each. An employee must have a primary email.
- Tenants define labels for emails, phones, and addresses, and tags for people.
  Labels never drive behavior.
- Phones are stored in E.164, the international format, and displayed in the
  tenant's local style.
- A tax ID has a tenant-defined format per country, such as `###-##-####`. It is
  stored encrypted, with a keyed hash for matching and its last four characters
  for display. Revealing one is recorded and needs its own capability, whose
  action is not `read`, so support's read access does not include it. A full
  value never reaches a log or event.
- Require a country and tax ID when creating a vendor or business client.
  Use both to detect duplicates and [match shared profiles](#shared-profiles).
- Each tenant keeps its own 1099 flag on a vendor, for the IRS form that reports
  payments to contractors. The tax classification sets the default: off for a C
  or S corporation, or an LLC taxed as one, and on for the rest. The tenant can
  override it.
- A home buyer's unit must name a client contact as its primary tax contact instead of a business tax ID.
  Vendor contacts have no tax ID. Within a tenant, two records of the same
  kind cannot share a tax ID in the same country, except client contacts.
- Saving an email, phone, or address that another record has warns and names the
  record, then allows it.

**Designations.** Vendor and client contacts may be Primary or Billing. A
customer tenant's employees may be Primary, Billing, or Notifications, and the
tenant always has at least one of each. Napsoft reads those employees on the
Napsoft client and keeps no contacts of its own there.

**Address purposes.** An organization's address can be a location, a bill-to,
or, for a vendor, a remit-to, with one default per purpose. A bill-to address
says how invoices arrive: email, mail, or portal.

**Who receives an invoice**

All modules use the same recipient rules.

1. Use the specified bill-to address. If omitted, try the default bill-to,
   default location, then primary address, in that order.
2. Use the Billing contacts assigned to that address. If there are none,
   try the organization's Billing contacts, then its Primary contacts.
3. Always copy contacts marked to receive every invoice. Exclude them from
   the main recipients.

A shared mailbox can be a Billing contact. Billing contacts need an email
address for email delivery or portal access for portal delivery.

**Account owner.** Each organization may name one of the tenant's employees as
responsible for it.

**Portal access.** A tenant turns access on for a person by choosing roles, which
apply when the person first signs in. A person without a login gets one, with a
temporary password. An existing login is reused with its password unchanged. A
person's primary email cannot change while access is on. Show whether access is
pending, invited, on, or off; pending means its
[setup is unfinished](#unfinished-setup).

Turning access off ends that person's sessions and keeps their roles for later.
For a returning employee, restore the existing employee record, and review the
roles on the existing membership before turning access back on. People cannot
remove their own access, and an administrator's role must be removed before
their access. Contacts on a Napsoft client never get access.

**Vendors and clients in the portal.** They use the same routes and screens as
everyone else, limited on the server to their own organization's records. Roles
decide the rest. A client can see its quotes, contracts, change orders, and
invoices, and make its buyer selections. A vendor can submit bids and invoices,
and see its orders and payments.

## Settings

- Tenant settings: default country, currency, time zone, and rows per page.
  Members may override time zone and rows per page for themselves. Define every
  setting once in `packages/shared`.
- A tenant connects its own S3-compatible bucket for files. Test the connection
  before saving, encrypt the secret, and serve files through short-lived links.
  Accept only an `https` endpoint, and refuse one that resolves to a loopback,
  private, or link-local address, when saving and at each use. Connect to the
  address that was checked, keeping the hostname for TLS, so a second lookup
  cannot return a different one. Check each redirect the same way.
  Without storage, the app still works and upload controls are hidden.
- Light and dark logos for the tenant, and a profile image for each member.
- Document numbering per company and document type. A posted document gets
  its number when it posts, so the sequence has no gaps.
- Payment terms, such as net 30 or 2/10 net 30.
- Approval rules by document type, amount, and project: who must approve, and in
  what order. Estimating, purchasing, change orders, invoices, and payments all
  use one approval service. Where a rule applies, no one approves their own
  request. Where none does, anyone with the document's approve capability may,
  its author included. Editing an approved document returns it for approval. One
  that is executed, issued, or posted cannot be edited, nor can an approved
  estimate version.

## Work and money

Every business document below has a number, a status with defined transitions, a
history, attachments, and an owner. Company, project, component, and cost
code are the four dimensions shared by costs, commitments, and ledger lines.
The component is optional: a cost can belong to the whole project.

### Companies

A tenant has one or more companies, each with a base currency and its own
books. A company may have a parent company, which wholly owns it; the chain
never loops. A builder might own one company per project.

- A company can have its own names, tax ID, and addresses. Any it lacks come
  from the tenant's shared profile.
- The tenant alone manages these details. They are never part of a shared
  profile, and changing them needs no approval from Napsoft or anyone outside.
- Every business document belongs to one company and shows its details.
- Companies in one tenant are never each other's vendors or clients. They deal
  through intercompany entries; see [Accounting](#accounting).

### Catalog

Products and materials with units of measure. Vendor SKUs map a
vendor's item to a material, with dated prices. Importing a vendor's price list
proposes matches for a person to confirm. An assembly is a list of materials and
quantities, such as one interior wall per linear foot, and may contain other
assemblies but never itself.

### Cost codes

Categories, such as labor, material, subcontract, equipment, and
overhead, and the activities under them. A code in use can be archived, not
removed.

### Projects

A project belongs to a company and breaks into components,
such as phases, buildings, lots, and units. A unit for sale ties to its client.
Members of a project have a responsibility on it. A person with project-limited
access sees only their projects. Set this limit on the membership.

Operational changes record what changed in the
work, who asked, and what it affects; a change to the price or scope of an
agreement becomes a change order.

### Estimating

Build an estimate from a template, catalog items, assemblies,
and cost codes, with quantity, unit cost, waste, markup, and contingency.
Collect and compare vendor bids, and select one per package. Versions are kept,
and an approved version cannot change. Releasing an approved estimate creates
the project, if there is none, and its cost baseline.

### Sales

Opportunities move through stages to won or lost. Quotes come from an
estimate or a unit price, with versions and an expiry. Buyer selections are
options and upgrades with prices, allowances, and cutoff dates. An accepted
quote becomes a draft contract.

### Contracts

Agreements with clients and with subcontractors. An executed
version cannot change; an amendment makes a new one. Executing means recording
the signature date and, when the tenant has file storage, attaching the signed
copy. Approved change orders adjust scope, price, and dates. Billing milestones or a schedule of values drive
billing. Retainage, the share held back until completion, is set here.

### Scheduling

Activities with durations, dependencies, working calendars, and
assignments. Show the critical path, and keep a baseline to compare with actual
dates. Reject circular dependencies. Completing a schedule milestone or
deliverable can make a billing milestone billable.

### Project costs

For each project, component, and cost code, show the original
budget, approved changes, current budget, committed cost, actual cost, forecast
to complete, and variance. Compute the figures from orders, contracts, and
posted entries; a person enters only the forecast. A cost one company pays for
another's project counts once. Labor cost comes from journals, since payroll is
out of scope.

### Accounts payable

- Track purchase orders, receipts, vendor invoices, credits, and payments.
- Match invoices to orders and receipts. Hold differences outside tolerance
  for review. Warn on duplicate vendor invoice numbers.
- Apply contract terms and retainage to subcontractor invoices.
- Apply a payment to one or more invoices and take earned discounts.
- Use the tenant's approved remit-to address. Show pending address changes
  before payment.
- Before posting, compare the reviewed payment details with the current
  approved values. If any payment detail changed, show the difference and
  require confirmation. Ignore unrelated profile changes.
- Export payments for check printing or record payments made at the bank.
  NAP moves no money and stores no vendor bank details.

### Accounts receivable

Invoices from billing milestones, a schedule of values,
or direct entry. Receipts apply to one or many invoices, or stay unapplied.
Credits, retainage billing, statements, and aging. Deliver invoices to the
recipients the directory returns, by the bill-to address's method, and record
each delivery. Email goes through one small adapter, used only for invoices and
statements.

### Loans

A loan belongs to one company, names its lender, and finances that
company's projects or units. Track its limit, interest rate, draws, payments,
and balance. Interest accrues on the drawn balance and is tracked apart from
principal. Each payment splits between interest and principal, and a payoff
includes the interest owed to that date. A draw is debt, never income.

### Closings

The sale of a unit posts from one closing form. It splits the sale
price into loan payoffs, closing costs, and a receivable for the rest, and moves
the unit's cost to cost of sales. Custom builds are invoiced from contract
milestones instead.

### Accounting

- Double-entry books per company, with a chart of accounts and fiscal periods
  that open and close.
- Every journal balances, in the database and in code. Payables and receivables
  reach the ledger only by posting through this module, in the same transaction
  as the document.
- A posted entry never changes. Corrections reverse it. Nothing posts to a
  closed period.
- Any two companies in a tenant can transact. One intercompany entry posts
  balanced entries in both books, through due-to and due-from accounts. One
  company can pay bills for another and charge them on at cost, with any fee as
  a separate line.
- Bank reconciliation, recurring and reversing journals, and year-end close.
  Opening balances are a journal.
- Invoice lines can carry a sales tax rate that the tenant maintains. Tax posts
  to its own account.
- A document in another currency keeps its rate, entered by hand, and records
  the realized gain or loss.

### Issued documents and PDFs

Quotes, contracts, orders, invoices, statements, and payments can be saved as
PDF. Every issued invoice, order, and payment keeps the names and addresses it
was made with. Later changes to a shared profile or a company never
alter it.

### Reporting

Trial balance, balance sheet, income statement, cash flow,
general ledger detail, payables and receivables aging, project cost,
profitability by project, commitments, and backlog. Filter by company, period,
and project. Figures drill down to their source documents, tie to the ledger,
and export to Excel. Home shows a short dashboard of what needs the member's
attention: approvals, pending shared profile changes, overdue invoices, and
projects over budget.

### Rollup

A financial statement can cover one company, a parent with the
companies under it, or any chosen set that shares a base currency. It removes
what those companies owe and charge each other, including fees still in the cost
of unsold units, and changes no company's books.

### Outside the first release

- Payroll
- Tax filing
- Inventory valuation
- Electronic signatures

## Interface

**Layout.** A full-width header holds the menu button, the tenant's logo and
name, and the account menu. Navigation on the left has at most two levels and
collapses to icons; on a phone it opens as a drawer. There are no breadcrumbs.
People see only what their capabilities allow: hide an unavailable action, and
show a value they cannot change as plain text.

**One pattern for lists**

- A standard grid, with the search, filters, and **New** button in the page
  header.
- Each row has a ⋮ menu. Checkboxes appear only where an action applies to
  several rows, and bulk actions appear in the header once rows are selected.
- Active and Archived are tabs, kept in the URL, for records that can be
  archived.
- Filters open in a popover, and active ones show as removable chips.

**One pattern for records**

- Selecting a name opens its detail, the only place it is edited. A pencil
  beside each section opens a small dialog for that section.
- **New** asks only for what the record cannot exist without, then opens its
  detail.
- Directory and settings records open in a dialog. Documents with lines, such as
  estimates and invoices, open as a page.
- Archiving, revoking, and disabling ask first, in one sentence. Restoring does
  not.
- Success is a brief notice. Errors stay until resolved and name what to fix.

**Line entry.** Estimates, budgets, journals, and price lists use one
spreadsheet-style editor with keyboard movement, copy and paste from Excel, and
errors shown in the cell.

**Words.** Screens do not explain themselves or repeat what is already visible.
Use one name per action everywhere: New, Edit, Archive, Restore, Disable,
Enable, Log out.

**Look.** Plain, dense, and quiet. Inter for text and JetBrains Mono for figures
and codes, 4px corners, light and dark themes. The wordmark is `nap.` at the
bottom of the navigation.

| Use                            | Light     | Dark      |
| ------------------------------ | --------- | --------- |
| Primary fill, under white text | `#2F3E52` | `#4F6B8C` |
| Primary text and icons         | `#2F3E52` | `#698BB8` |
| Page                           | `#FAFAF7` | `#0B0F14` |
| Card                           | `#FFFFFF` | `#131923` |
| Text                           | `#1A2332` | `#E8ECF2` |
| Secondary text                 | `#5A6475` | `#9AA4B4` |
| Border                         | `#898F9D` | `#636C7C` |
| Success                        | `#15803D` | `#22C55E` |
| Warning text                   | `#B45309` | `#F59E0B` |
| Error                          | `#B91C1C` | `#EF4444` |

Gold, `#F4B000`, appears in three places only: the dot in the wordmark, the
active navigation marker, and the rule above a report's totals. Meet WCAG 2.2
AA: keyboard access throughout, visible focus, and no meaning carried by color
alone.

## Audit and operations

- Each database keeps an append-only event log, written in the same transaction
  as the change, with actor, tenant, record, and before and after values. The
  runtime role cannot update or delete events. Denied writes are recorded too.
- Passwords, tokens, secrets, and full tax IDs never appear in logs, events, or
  error messages.
- Secrets come from the environment. The API refuses to start without them.
- `/health/live` reports the process, and `/health/ready` reports the
  application and the platform database.
- Shutting down finishes requests before closing connections.
- Continuous integration runs lint, format, tests, build, and a license check.
  Include a Render Blueprint and a guide to production setup.

## Tests

Test rules as plain functions, and test routes and isolation against a real
PostgreSQL server. Do not mock the databases. These must be proven:

- One tenant cannot read or write another's rows, through the API in either
  database or directly on a shard as the runtime role.
- Every route that requires a capability denies callers who lack it.
- A vendor's or client's login sees only its own organization's records.
- A person with project-limited access sees only their projects.
- A setup that stops partway follows the Retry and Cancel rules, including after
  a lost response, two retries at once, or a Retry and a Cancel at once.
- When an audit event cannot be written, the change it records rolls back.
- Recovering a database works, before the first production deployment.
- With two tenants linked to one vendor, a remit-to change reaches only the
  tenant that approved it, and payments follow.
- A payment stops for confirmation when its details changed after the person
  reviewed them, and not for any other profile change.
- Journals balance, closed periods refuse entries, and payables, receivables,
  and project costs agree with the ledger.
- A rollup removes what its companies owe and charge each other.
- A closing balances, pays down the right loan, and leaves the right receivable.
- One journey runs end to end in the browser: provision a tenant, add a client,
  estimate, quote, contract, order, invoice, pay, bill, receive, and read the
  resulting reports.

## Documentation

Write for an engineer joining the project. State what is true and why, once, in
the document that owns it. Use short sentences, define terms, and cut anything
the reader does not need.

| Current file                   | Contents                                                                                             |
| ------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `CLAUDE.md`                    | Session rules and slice approval                                                                     |
| `docs/requirements.md`         | Product scope, business rules, acceptance criteria, and dependencies                                 |
| `README.md`                    | What NAP is, how to run it, and where things are                                                     |
| `docs/architecture.md`         | The stack, databases, modules, tenant isolation, authorization, and deployment stages, with diagrams |
| `docs/conventions.md`          | Naming, API, database, interface, and testing rules, and how to add a module                         |
| `docs/progress.md`             | Slice order, status, check results, assumptions, and next task                                       |
| `docs/deferred-decisions.md`   | Open proposals to evaluate during slice design                                                       |
| `docs/workflows/<workflow>.md` | Shared infrastructure or cross-module work, steps, and failure handling                              |

| Planned file               | Contents                                                          |
| -------------------------- | ----------------------------------------------------------------- |
| `docs/modules/<module>.md` | Purpose, tables, rules, states, capabilities, routes, and screens |
| `docs/operations.md`       | Development setup, production setup, and recovery                 |

## Build dependencies

- Extend bootstrap as features become available. Add `platform_admin` with
  roles and Napsoft's profile with shared profiles.
- Include backups and recovery in the first production deployment. Follow
  the [deployment stages](architecture.md#deployment-stages).
- Connect features when both exist. Sales turns accepted quotes into draft
  contracts. Scheduling makes completed milestones available for billing.
- Until Support exists, Napsoft staff cannot write in a customer's tenant.
- Until Home exists, sign-in opens the first screen the person can use.
