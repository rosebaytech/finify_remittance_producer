# Lifecycle state machines

Every transition records actor, source, reason, previous state, new state,
business date, system time, correlation ID, and the applicable policy versions.
Invalid transitions fail without partial state change.

## Application and offer

```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> SUBMITTED
  SUBMITTED --> UNDER_REVIEW
  UNDER_REVIEW --> MORE_INFORMATION_REQUIRED
  MORE_INFORMATION_REQUIRED --> UNDER_REVIEW
  UNDER_REVIEW --> APPROVED
  UNDER_REVIEW --> REJECTED
  UNDER_REVIEW --> CANCELLED
  APPROVED --> OFFERED
  OFFERED --> ACCEPTED
  OFFERED --> DECLINED
  OFFERED --> EXPIRED
  ACCEPTED --> ACCOUNT_CREATION_PENDING
  ACCOUNT_CREATION_PENDING --> COMPLETED
```

The accepted offer fixes the bank, country product version, calculation inputs,
policy versions, wallet routing, and required collateral conditions.

## Loan account

```mermaid
stateDiagram-v2
  [*] --> PENDING_ACTIVATION
  PENDING_ACTIVATION --> ACTIVE
  ACTIVE --> DELINQUENT
  DELINQUENT --> ACTIVE: cured
  ACTIVE --> RESTRUCTURING_PENDING
  DELINQUENT --> RESTRUCTURING_PENDING
  RESTRUCTURING_PENDING --> ACTIVE: approved replacement terms
  ACTIVE --> SETTLEMENT_PENDING
  DELINQUENT --> SETTLEMENT_PENDING
  SETTLEMENT_PENDING --> SETTLED
  DELINQUENT --> DEFAULTED
  DEFAULTED --> WRITE_OFF_PENDING
  WRITE_OFF_PENDING --> WRITTEN_OFF
  WRITTEN_OFF --> RECOVERY_IN_PROGRESS
  RECOVERY_IN_PROGRESS --> RECOVERED
  ACTIVE --> CANCELLED: before irreversible disbursement only
  SETTLED --> CLOSED
  RECOVERED --> CLOSED
```

Loan closure additionally requires wallet, loan, and accounting reconciliation.

## Disbursement

```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> CONDITIONS_PENDING
  CONDITIONS_PENDING --> READY
  READY --> FUNDS_RESERVED
  FUNDS_RESERVED --> SUBMITTED
  SUBMITTED --> PROCESSING
  PROCESSING --> SUCCEEDED
  PROCESSING --> FAILED
  PROCESSING --> STATUS_UNKNOWN
  STATUS_UNKNOWN --> SUCCEEDED: reconciled
  STATUS_UNKNOWN --> FAILED: reconciled
  FAILED --> RETRY_APPROVED
  RETRY_APPROVED --> SUBMITTED: new attempt
  FUNDS_RESERVED --> CANCELLED
  SUCCEEDED --> REVERSAL_PENDING
  REVERSAL_PENDING --> REVERSED
```

Unknown status is reconciled before retry. A retry is a new attempt with a new
transaction reference and a link to the original instruction.

## EMI and repayment

```mermaid
stateDiagram-v2
  [*] --> SCHEDULED
  SCHEDULED --> DUE
  DUE --> PARTIALLY_PAID
  PARTIALLY_PAID --> PARTIALLY_PAID
  DUE --> PAID
  PARTIALLY_PAID --> PAID
  DUE --> OVERDUE
  PARTIALLY_PAID --> OVERDUE
  OVERDUE --> PARTIALLY_PAID
  OVERDUE --> PAID
  OVERDUE --> RESTRUCTURED
  DUE --> WAIVED: approved component waiver
```

DPD uses the oldest unpaid effective due date above the configured de minimis
amount. A partial payment does not automatically reset DPD.

## Collection attempt

```mermaid
stateDiagram-v2
  [*] --> CREATED
  CREATED --> SUBMITTED
  SUBMITTED --> PROCESSING
  PROCESSING --> SUCCEEDED
  PROCESSING --> PARTIAL
  PROCESSING --> FAILED
  PROCESSING --> STATUS_UNKNOWN
  STATUS_UNKNOWN --> SUCCEEDED: reconciled
  STATUS_UNKNOWN --> PARTIAL: reconciled
  STATUS_UNKNOWN --> FAILED: reconciled
  FAILED --> RETRY_SCHEDULED
  RETRY_SCHEDULED --> CREATED: new attempt
  CREATED --> CANCELLED
```

A manual repayment locks the loan and cancels or reduces any pending auto-debit
before it can create a duplicate collection.

## Collateral

```mermaid
stateDiagram-v2
  [*] --> PROPOSED
  PROPOSED --> PENDING_VERIFICATION
  PENDING_VERIFICATION --> VERIFIED
  VERIFIED --> VALUED
  VALUED --> PENDING_PERFECTION
  PENDING_PERFECTION --> PERFECTED
  PERFECTED --> ACTIVE
  ACTIVE --> VALUATION_EXPIRED
  ACTIVE --> COVERAGE_BREACHED
  ACTIVE --> RELEASE_PENDING
  RELEASE_PENDING --> RELEASED
  ACTIVE --> ENFORCEMENT_STARTED
  ENFORCEMENT_STARTED --> REPOSSESSED
  REPOSSESSED --> SOLD
```

## Treasury reservation

```mermaid
stateDiagram-v2
  [*] --> REQUESTED
  REQUESTED --> RESERVED
  RESERVED --> CONSUMED
  RESERVED --> RELEASED
  RESERVED --> EXPIRED
  REQUESTED --> REJECTED
```

Disbursement requires a valid reservation plus all configured collateral and
document conditions. Reservation expiry never changes the approved loan terms.

## Write-off and recovery

```mermaid
stateDiagram-v2
  [*] --> RECOMMENDED
  RECOMMENDED --> PENDING_APPROVAL
  PENDING_APPROVAL --> APPROVED
  PENDING_APPROVAL --> REJECTED
  APPROVED --> PARTIALLY_WRITTEN_OFF
  APPROVED --> WRITTEN_OFF
  PARTIALLY_WRITTEN_OFF --> RECOVERY_IN_PROGRESS
  WRITTEN_OFF --> RECOVERY_IN_PROGRESS
  RECOVERY_IN_PROGRESS --> RECOVERED
  WRITTEN_OFF --> LEGALLY_FORGIVEN: separate approval
```

Accounting write-off does not by itself forgive the legal debt.
