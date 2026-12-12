# MVP scope and acceptance criteria

## MVP objective

Deliver the first production-capable, multi-bank-ready HPA term-loan journey on
Finify while establishing reusable product, calculation, account, wallet,
accounting, and operational controls for later consumer and SME products.

The activation country, financing bank, currency, and approved commercial terms
remain `TBD` and are release blockers.

## MVP service sequence

1. Contract, identity, bank-scope, outbox, and observability foundation.
2. Independent Credit Rule contract and data-ownership hardening.
3. Lender and Product Service.
4. Calculation and Schedule Service.
5. Loan Origination Service.
6. Loan Account Service.
7. Lending Treasury reservation integration.
8. Disbursement Service and Wallet integration.
9. Repayment and Collection Service.
10. Delinquency and DPD Service.
11. Settlement and closure.
12. Accounting and reconciliation integration.
13. HPA Asset and Collateral integration.
14. Write-off and Recovery workflow.
15. Read-only and simulation MCP tools.

## MVP functional scope

### Product and bank configuration

- Country → bank → product → immutable version.
- Reducing balance, equal instalment, and equal principal.
- Flat and zero-interest configuration where approved.
- Daily, monthly, and annual quoted rates with explicit conversion.
- Deposit, optional balloon, term, frequency, holidays, rounding, and fees.
- Maker-checker simulation, submission, approval, activation, and retirement.

### Origination and account

- Application, evidence, AML/identity controls, bank candidate evaluation, and decision.
- Offer issuance, expiry, acceptance, and immutable snapshot.
- Loan account, schedule, balances by component, lifecycle, and history.
- One financing bank per MVP loan.

### HPA asset and collateral

- Supplier, invoice, asset identity, valuation, insurance, and ownership.
- Deposit confirmation and configured perfection conditions before disbursement.
- Lender ownership/security retained until approved settlement and release.
- Coverage, insurance, and valuation alerts.

### Treasury and disbursement

- Bank/currency-specific liquidity and reservation.
- Bank funding wallet to supplier/dealer wallet.
- Charges, commission, tax, and accounting instruction.
- Failed/unknown attempt history, reconciliation, controlled retry, reversal, and cancellation.

### EMI and collection

- Due processing by country business date.
- Auto-debit and customer-initiated wallet repayment.
- Full and configurable partial payment.
- Versioned DPD-based allocation policy.
- Oldest-unpaid effective due date and historical DPD.
- Retry, manual-payment overlap protection, receipt, reversal, and reconciliation.

### Settlement, write-off, and recovery

- Prepayment with configured term/instalment treatment.
- Versioned settlement quote and validity.
- Waiver and approval limits.
- Settlement, reconciliation, collateral release, and closure.
- Write-off recommendation, approval, execution, recovery balance, and post-write-off recovery.

### Operations and reporting

- Loan timeline from application through closure.
- EMI due, partial, overdue, and paid report.
- DPD ageing by country, bank, product, currency, and segment.
- Failed/unknown disbursement and collection reports.
- Settlement, write-off, recovery, collateral, and treasury reports.
- Daily loan-wallet-accounting reconciliation exceptions.

## Functional acceptance criteria

The MVP is acceptable only when:

1. Two bank configurations can coexist without data, wallet, or accounting leakage.
2. Credit Rule can be deployed independently and Loan Origination continues to
   consume the supported contract without direct database access.
3. A product version cannot activate without required approvals and evidence.
4. Approved known-answer schedules match exactly, including final rounding.
5. An accepted offer cannot be changed by a later product activation.
6. Duplicate application, disbursement, and repayment commands are idempotent.
7. An unknown wallet result cannot be blindly retried.
8. Partial payment preserves the remaining due amount and correct DPD.
9. Manual payment cancels/reduces a pending auto-debit before duplicate collection.
10. Every payment records pre-DPD, policy version, component allocations, post-DPD, and references.
11. Settlement clears only approved components and requires reconciliation before closure.
12. Accounting write-off preserves legal/recovery history and supports later recovery.
13. Collateral cannot be released without approved settlement and reconciliation.
14. Treasury cannot use one bank's restricted funds for another bank's loan.
15. Every financial action is traceable across loan, wallet, treasury, and accounting.
16. Bank users cannot access another bank through APIs, reports, events, or MCP.

## Non-functional acceptance criteria

- Independent service build, migration, health check, deployment, and rollback.
- Backward-compatible API/event release demonstrated with the previous version.
- Consumer contract, idempotency, concurrency, and replay tests pass.
- No shared table writes or direct cross-service stored-procedure calls.
- Financial procedures are atomic and create an outbox event in the same commit.
- Reconciliation detects deliberately injected partial workflow failures.
- Correlation tracing spans gateway, services, Kafka, Wallet, and Accounting.
- Secrets, PII, and bank scopes pass security review.
- Backup/restore and disaster-recovery evidence meets approved targets.
- Operational runbooks exist for unknown status, replay, reconciliation, and rollback.
- Load and latency targets are approved and demonstrated before production activation.

## Test evidence

Required evidence includes:

- signed calculation examples and automated golden tests;
- migration apply-twice and compatibility tests;
- API and event contract reports;
- bank-isolation and permission tests;
- concurrency tests for duplicate collections and account locking;
- wallet/accounting failure-injection and recovery tests;
- complete authenticated browser journey for Admin and operations;
- reconciliation results proving wallet, loan, treasury, and accounting totals;
- MCP scope, approval, prompt-injection, and audit tests.

HTTP success alone is not release evidence.

## Deferred product enablement

The architecture supports but the MVP does not activate:

- consumer cash and school-fee products;
- LPG/merchant purpose finance;
- invoice, dealer, stock, and revolving facilities;
- multi-bank participation in one loan;
- automated collateral enforcement;
- consequential MCP execution.

Each later product activation requires its own approved capability matrix,
known-answer calculations, accounting templates, operational runbook, and country
legal/compliance evidence.
