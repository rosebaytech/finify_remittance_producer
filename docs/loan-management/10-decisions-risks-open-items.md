# Decision register, risks, and open items

Baseline date: **4 December 2026**

Statuses:

- `AGREED`: confirmed product/architecture direction.
- `PROPOSED`: recommended baseline awaiting formal approval.
- `OPEN`: required decision or evidence is missing.

## Decision register

| ID | Status | Decision | Owner role | Evidence/next action |
| --- | --- | --- | --- | --- |
| LM-001 | AGREED | Finify supports multiple countries and financing banks | Product/Architecture | Encode country and bank in every product and transaction boundary |
| LM-002 | AGREED | Country → bank → product → immutable version → offer → account hierarchy | Product | Approve schema and Admin workflow |
| LM-003 | AGREED | Products compose strategies; no service per named loan product | Architecture | Enforce in capability matrix |
| LM-004 | AGREED | HPA is the first product family | Product | Select activation country, bank, and commercial terms |
| LM-005 | AGREED | Wallet-to-wallet disbursement and collection | Wallet/Treasury | Approve routing and reconciliation contracts |
| LM-006 | AGREED | DPD can select allocation, settlement, and recovery policy | Risk/Collections | Approve bands, ordering, and legal restrictions |
| LM-007 | AGREED | Asset, Collateral, Treasury, Wallet, and Accounting are separate domains | Architecture | Approve service/data boundaries |
| LM-008 | AGREED | Microservices own their data and deploy independently | Architecture/Platform | Establish contract and migration gates |
| LM-009 | AGREED | DB functions calculate; procedures mutate atomically; code orchestrates | Architecture/Engineering | Approve database standards and test approach |
| LM-010 | AGREED | AI uses governed MCP tools, never direct database access | Security/Operations | Approve tool-risk and approval matrix |
| LM-011 | PROPOSED | One financing bank per MVP loan; future participation-ready model | Product/Finance | Formal approval required |
| LM-012 | PROPOSED | MVP includes HPA term loan, collection, DPD, settlement, write-off, asset, collateral, treasury, and accounting | Product/Programme | Confirm delivery boundary and sequencing |
| LM-013 | PROPOSED | Consequential MCP execution is deferred until core controls are proven | Security/Operations | Confirm staged MCP rollout |
| LM-014 | AGREED | Credit Rule remains an independently deployable service with its own data and versioned contracts | Risk/Architecture | Harden API/event ownership and remove any direct cross-service table dependency |

## Open decisions

| ID | OPEN item | Required owner | Blocking impact |
| --- | --- | --- | --- |
| OPEN-001 | MVP country, financing bank, currency, and legal entity | Executive/Product | Blocks production product configuration |
| OPEN-002 | Currency scale, intermediate precision, and rounding method | Finance/Product | Blocks authoritative calculations |
| OPEN-003 | Rate conversion, compounding, and allowed day-count conventions | Product/Risk | Blocks calculation versions |
| OPEN-004 | Holiday adjustment, business date, cut-off, and backdating policy | Operations/Finance | Blocks schedules, DPD, and accounting |
| OPEN-005 | Flat-interest early-settlement rebate method | Product/Legal | Blocks flat-interest settlement |
| OPEN-006 | Default partial-debit and payment-allocation rules by DPD | Collections/Legal | Blocks collection policy activation |
| OPEN-007 | Retry cadence, grace period, de minimis amount, and charge triggers | Collections/Risk | Blocks delinquency configuration |
| OPEN-008 | Chart of accounts and journal templates | Finance | Blocks accounting integration |
| OPEN-009 | Impairment, write-off, recovery, and non-accrual treatment | Finance/Risk | Blocks write-off activation |
| OPEN-010 | HPA legal ownership, perfection, insurance, and release evidence | Legal/Collateral | Blocks disbursement and closure |
| OPEN-011 | Treasury funding model, buffers, reservations, and settlement accounts | Treasury/Finance | Blocks disbursement |
| OPEN-012 | Data retention, residency, PII, and bank data-sharing rules | Legal/Security | Blocks production deployment and MCP |
| OPEN-013 | Availability, latency, throughput, RPO, RTO, and reconciliation SLAs | Platform/Operations | Blocks NFR acceptance |
| OPEN-014 | Named approval limits and maker-checker roles | Operations/Risk/Finance | Blocks privileged actions |
| OPEN-015 | Activation evidence and sign-off process for later consumer/SME products | Product/Programme | Blocks post-MVP products |

## Principal risks

| Risk | Consequence | Required mitigation | Owner role |
| --- | --- | --- | --- |
| Formula ambiguity | Customer harm and ledger mismatch | Signed formula specification and golden tests | Product/Finance |
| Product concepts mixed with calculation methods | Duplicated or invalid implementations | Enforce orthogonal product strategy model | Architecture |
| Shared database coupling | One deployment breaks other services | Service ownership, APIs/events, contract tests | Platform |
| Duplicate or unknown wallet transaction | Double debit/disbursement | Idempotency, status reconciliation, no blind retry | Wallet/Operations |
| Bank data/fund leakage | Severe financial and regulatory exposure | Bank scope at gateway and service; segregated wallets/treasury | Security/Treasury |
| Policy changes affect existing loans | Contract breach | Immutable snapshots and controlled restructuring | Product/Legal |
| Partial distributed workflow | Loan, wallet, and accounting disagree | Outbox, saga, compensations, reconciliation | Engineering/Finance |
| Charges consume all collections | Unfair or unlawful customer outcome | Country constraints, caps, minimum principal, simulation | Legal/Risk |
| Write-off treated as forgiveness | Lost legal recovery rights | Separate accounting, waiver, settlement, and legal states | Finance/Legal |
| Collateral not perfected or overvalued | Unsecured loss | Verification, valuation expiry, coverage and perfection gates | Collateral/Risk |
| Treasury reservation omitted | Overcommitment and failed disbursement | Reservation before wallet request; expiry/release controls | Treasury |
| AI exceeds authority | Unauthorised financial action or data leakage | MCP allowlists, dual enforcement, approvals, audit, kill switch | Security/Operations |
| MVP expands to every product | Delay and weak controls | HPA MVP; later product activation gates | Programme/Product |

## Repository readiness

The working tree contained pre-existing, uncommitted Credit Policy/Admin changes
when this pack was created. Those changes belong to the existing workstream.
Loan Management implementation must begin in a clean branch or worktree after
those changes are committed, stashed by their owner, or otherwise preserved.

## Approval record

| Area | Approver | Decision date | Status | Evidence |
| --- | --- | --- | --- | --- |
| Product scope | TBD | TBD | PENDING | This pack and capability matrix |
| Architecture | TBD | TBD | PENDING | Service/data ownership document |
| Calculation | TBD | TBD | PENDING | Formula specification and golden examples |
| Finance/accounting | TBD | TBD | PENDING | Journal matrix and reconciliation design |
| Risk/collections | TBD | TBD | PENDING | DPD, allocation, settlement, write-off policies |
| Legal/compliance | TBD | TBD | PENDING | Country and HPA evidence |
| Treasury | TBD | TBD | PENDING | Funding and reservation design |
| Security/MCP | TBD | TBD | PENDING | Threat model, tool matrix, scope tests |
| Operations | TBD | TBD | PENDING | Runbooks and approval roles |

No `PENDING` row may be interpreted as approval.
