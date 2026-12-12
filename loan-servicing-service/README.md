# Finify Loan Account and Servicing Service

Owns the contractual loan account, committed EMI schedule, disbursement attempts,
due history, repayment allocation, DPD history, dynamic charges, write-off and
recovery trace. Wallet and Accounting remain independent services connected by
versioned outbox instructions and callbacks.

No allocation default is inferred. Every account stores an explicit, versioned
DPD-band allocation policy. A write-off changes accounting classification but
does not forgive the legal debt.

Apply migration `059_loan_account_servicing.sql`; the service listens on port
`5010` and exposes Swagger at `/docs` outside production.

## Operational APIs

- account creation from an accepted Origination offer;
- wallet-to-wallet disbursement request, callback, status-unknown handling and manual retry;
- EMI due processing and append-only DPD history;
- manual, auto-debit and recovery receipts with atomic partial allocation;
- dynamic fee, penalty, tax and recovery-cost assessment;
- write-off recommendation, maker-checker approval, execution and recovery;
- complete account trace at `GET /v1/loan-accounts/:id/trace`.
- Calculation-backed principal prepayment with mandatory term reduction and schedule versioning;
- component-level settlement quotes and wallet-confirmed settlement completion.

Disbursement success, charge assessment, repayment allocation and write-off each
emit a separate `AccountingInstructionCreated.v1` envelope. Accounting owns the
country/bank/product journal template and the final immutable GL posting.

`STATUS_UNKNOWN` disbursements cannot be retried until reconciled to a confirmed
failure. Write-off does not set `legalDebtForgiven` and recoveries remain
collectable and separately reported.

Finify Admin and its MCP assistant consume the same versioned APIs. AI tools may
investigate, explain and prepare actions, but they never read service tables or
bypass RBAC, maker-checker controls, previews, idempotency or audit evidence.
