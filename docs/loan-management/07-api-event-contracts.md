# API and event contracts

## Contract rules

- External and cross-service APIs are versioned, for example `/v1/loan-accounts`.
- Event names include a version, for example `RepaymentAllocated.v1`.
- Compatible changes are additive; consumers ignore unknown fields.
- Breaking changes require a new version and a migration window.
- Money is transmitted as a decimal string plus ISO currency.
- Dates, business dates, and instants are distinct fields.
- Every command supports idempotency and returns a correlation ID.
- Every mutation uses optimistic revision or an equivalent concurrency guard.

## Canonical API groups

| Service | API groups |
| --- | --- |
| Lender and Product | banks, country products, versions, policies, simulation, activation |
| Origination | applications, evidence, bank candidates, decisions, offers, acceptance |
| Credit Rule | policy versions, simulations, evaluations, reason codes, decision traces |
| Calculation | schedules, repayment simulations, prepayment, settlement, restructure |
| Loan Account | accounts, balances, schedules, lifecycle, history, snapshots |
| Credit Facility | facilities, limits, reservations, drawdowns, borrowing base |
| Disbursement | instructions, attempts, retries, status, reversal, reconciliation |
| Collection | mandates, attempts, manual payment, allocation, retry, reconciliation |
| Delinquency | due processing, DPD history, queues, promises, strategy actions |
| Settlement | requests, quotes, approvals, completion, closure |
| Recovery | write-off recommendations, approvals, execution, recoveries |
| Collateral | security interests, valuations, perfection, coverage, release, enforcement |
| Asset | assets, ownership, insurance, inspections, repossession, sale |
| Treasury | liquidity, reservations, funding pools, forecasts, settlements |

## Event envelope

```json
{
  "eventId": "uuid",
  "eventType": "RepaymentAllocated.v1",
  "occurredAt": "RFC3339 instant",
  "businessDate": "YYYY-MM-DD",
  "producer": "loan-account-service",
  "producerVersion": "semantic version",
  "correlationId": "uuid",
  "causationId": "uuid",
  "idempotencyKey": "opaque string",
  "countryCode": "ISO-3166 code",
  "financingBankId": "uuid",
  "currency": "ISO-4217 code",
  "subjectType": "LOAN_ACCOUNT",
  "subjectId": "uuid",
  "schemaVersion": 1,
  "data": {}
}
```

The envelope contains no unnecessary PII. Consumers obtain authorised details
from the owning service when required.

## Initial event catalogue

### Product and origination

- `ProductVersionActivated.v1`
- `LoanApplicationSubmitted.v1`
- `CreditDecisionRequested.v1`
- `BankCandidatesEvaluated.v1`
- `CreditDecisionCompleted.v1`
- `CreditDecisionManualReviewRequired.v1`
- `LoanOfferIssued.v1`
- `LoanOfferAccepted.v1`

### Account and facility

- `LoanAccountCreated.v1`
- `LoanAccountActivated.v1`
- `ScheduleCommitted.v1`
- `CreditFacilityActivated.v1`
- `DrawdownCreated.v1`
- `LoanRestructured.v1`
- `LoanClosed.v1`

### Disbursement and treasury

- `FundsReservationRequested.v1`
- `FundsReserved.v1`
- `FundsReservationReleased.v1`
- `DisbursementRequested.v1`
- `DisbursementSucceeded.v1`
- `DisbursementFailed.v1`
- `DisbursementStatusUnknown.v1`
- `DisbursementReversed.v1`

### EMI, repayment, and delinquency

- `EmiBecameDue.v1`
- `CollectionAttemptCreated.v1`
- `CollectionSucceeded.v1`
- `CollectionPartiallySucceeded.v1`
- `CollectionFailed.v1`
- `CollectionStatusUnknown.v1`
- `RepaymentAllocated.v1`
- `RepaymentReversed.v1`
- `DpdChanged.v1`
- `LoanBecameDelinquent.v1`
- `LoanCured.v1`

### Settlement, collateral, and recovery

- `SettlementQuoteIssued.v1`
- `SettlementCompleted.v1`
- `CollateralPerfected.v1`
- `CollateralCoverageBreached.v1`
- `CollateralReleased.v1`
- `WriteOffRecommended.v1`
- `LoanWrittenOff.v1`
- `RecoveryReceived.v1`
- `AssetSold.v1`

### Accounting

- `AccountingInstructionCreated.v1`
- `JournalPosted.v1`
- `AccountingPostingFailed.v1`
- `ReconciliationExceptionRaised.v1`
- `ReconciliationExceptionResolved.v1`

## Command and event ownership

- A service emits facts only after committing its local transaction.
- Consumers cannot infer success from a request event.
- `STATUS_UNKNOWN` is a fact requiring reconciliation, not a failure eligible for blind retry.
- Commands may be rejected; rejection includes a stable reason code.
- At-least-once delivery is assumed, so duplicate processing must be harmless.

## Contract test gate

Each service release must pass:

- provider schema tests;
- active consumer contract tests;
- previous-supported-version compatibility tests;
- duplicate/idempotency tests;
- out-of-order and delayed-event tests where applicable;
- PII and bank-scope tests;
- failure and reconciliation tests.
