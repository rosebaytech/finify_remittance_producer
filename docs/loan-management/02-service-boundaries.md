# Service boundaries and data ownership

## Target architecture

```mermaid
flowchart TB
  Channels[Admin, customer, bank and partner channels] --> Gateway[API Gateway]
  AI[AI assistants] --> MCP[Finify AI MCP Gateway]
  MCP --> Gateway

  Gateway --> Product[Lender and Product]
  Gateway --> Origination[Loan Origination]
  Gateway --> Account[Loan Account]
  Gateway --> Collection[Repayment and Collection]

  Product --> Calculation[Calculation and Schedule]
  Origination --> Credit[Independent Credit Rule Service]
  Origination --> Account
  Account --> Disbursement[Disbursement]
  Account --> Delinquency[Delinquency]
  Account --> Settlement[Settlement]
  Account --> Recovery[Write-off and Recovery]

  Disbursement --> Treasury[Lending Treasury]
  Disbursement --> Wallet[Wallet]
  Collection --> Wallet
  Delinquency --> Collection
  Settlement --> Collection
  Recovery --> Collection

  Account --> Collateral[Collateral Management]
  Collateral --> Assets[Asset Management]
  Account --> Accounting[Accounting]
  Wallet --> Accounting
  Treasury --> Accounting

  Bus[(Kafka)] --- Product
  Bus --- Origination
  Bus --- Account
  Bus --- Collection
  Bus --- Accounting
```

## Bounded contexts

| Service | Owns | Does not own |
| --- | --- | --- |
| Lender and Product | Banks, country products, versions, policy bindings, routing rules | Customer loans or wallet balances |
| Origination | Applications, applicant snapshots, bank candidates, offers, acceptance | Serviced loan balances |
| Credit Rule | Versioned underwriting policies, approved data-source bindings, rule execution, decisions, reason codes, and decision traces | Applications, commercial product terms, offers, or loan servicing |
| Calculation and Schedule | Deterministic calculations, formula versions, schedule and quote results | Workflow or loan state |
| Loan Account | Contract, balances, schedule references, account status, lifecycle history | Wallet ledger or bank liquidity |
| Disbursement | Instructions, attempts, failures, retries, reversals, reconciliation | Funding availability or wallet ledger |
| Repayment and Collection | Collection attempts, auto-debit, manual payments, allocation instructions | Contract definition or general ledger |
| Delinquency | Due processing, DPD history, collection stages, promises, queues | Wallet transfers |
| Settlement | Settlement quotes, waivers, approvals, closure instruction | Payment execution |
| Write-off and Recovery | Eligibility, approvals, written-off balance, recoveries | Legal system of record |
| Credit Facility | Limits, availability, drawdowns, borrowing base references | Inventory or invoice evidence |
| Receivables Finance | Invoices, debtors, advance eligibility, recourse status | Generic loan balance |
| Inventory Finance | Stock eligibility, valuations, haircuts, borrowing base | Treasury cash position |
| Collateral Management | Security interests, valuation, perfection, coverage, enforcement | Physical asset operations |
| Asset Management | Asset identity, ownership, insurance, inspection, repossession, sale | Loan accounting |
| Lending Treasury | Liquidity, reservations, funding pools, forecasts, settlement positions | Contractual loan balance |
| Wallet | Monetary balances and wallet transactions | Loan allocation policy |
| Accounting | Journal templates, subledgers, GL posting, reconciliation | Business workflow approval |
| AI MCP Gateway | Governed AI tools, scope enforcement, approval binding, AI audit | Financial source-of-truth data |

## Credit Rule Service boundary

The repository already contains `credit-rule-service` as a separately deployable
NestJS service. Loan Management preserves and strengthens that boundary:

- Origination sends a versioned decision request to Credit Rule.
- Credit Rule returns outcome, eligible limit/options, reason codes, policy
  version, input snapshot reference, and ordered execution trace reference.
- Origination owns the application, manual-review workflow, bank candidates,
  and offer orchestration.
- Lender and Product owns commercial terms, rates, fees, wallet routing, and the
  bank product version. Credit Rule may reference a product code but does not
  mutate the product configuration.
- Loan Account stores an immutable reference/snapshot of the accepted decision;
  it does not re-run underwriting during ordinary servicing.
- Credit Rule owns its rule data and migrations. Other services must not query
  or update its PostgreSQL tables directly.
- A Credit Rule deployment is compatible through versioned APIs/events and
  consumer contract tests, so it can upgrade without a Loan Management release.

Credit eligibility, commercial product binding, and loan servicing therefore
remain three separate bounded contexts.

## Data ownership rules

- Every service owns its schema/database, database user, migrations, and ledger.
- A service never writes another service's tables.
- Cross-service reads use an API, event-fed read model, or governed reporting store.
- Shared PostgreSQL infrastructure is allowed initially; shared tables are not.
- Procedures are private implementation details of the owning service.
- External consumers call versioned service APIs, never stored procedures.
- All state-changing consumers are idempotent.

## Code and database responsibility

| Layer | Responsibility |
| --- | --- |
| Database constraint | Final protection for invariants, references, precision, and immutable rows |
| Deterministic function | Rate conversion, interest, schedule, DPD, allocation, settlement mathematics |
| Service-owned procedure | Atomic state transition, balances, history, local accounting instruction, outbox event |
| Service code | Authentication, permissions, policy selection, workflow, integrations, sagas, retries |
| Kafka/outbox | Durable cross-service propagation and replay |
| Reconciliation | Detect and resolve incomplete distributed workflows |

Important business actions must use explicit procedures. Hidden trigger logic is
limited to technical protections and must not implement product policy.

## Upgrade isolation

- Each service has a separate Docker image and semantic version.
- APIs and event schemas are versioned and backward-compatible for an agreed window.
- Database changes use expand, migrate, and contract releases.
- Consumer-driven contract tests gate deployments.
- Events are immutable; incompatible changes create a new event version.
- Feature flags isolate unfinished capabilities by country, bank, and product.
- Canary or blue-green deployment precedes broad activation.
- Correlation and causation identifiers trace every distributed workflow.
- Dead-letter queues and reconciliation queues are operationally visible.

## Distributed transaction pattern

Each service commits only local data. Cross-service workflows use sagas,
transactional outboxes, idempotent consumers, and compensating actions.

Example repayment:

1. Collection records an attempt and requests a wallet debit.
2. Wallet confirms, rejects, or reports an unknown state.
3. Unknown state is reconciled before any retry.
4. Collection emits a confirmed-payment event.
5. Loan Account atomically applies allocation and emits the result.
6. Accounting posts the corresponding journals.
7. Reconciliation proves that wallet, loan, collection, and accounting agree.

No distributed database transaction or cross-service table update is permitted.
