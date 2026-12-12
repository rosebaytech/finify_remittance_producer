# Finify Admin and AI loan operations

## Final Admin experience

Loan Management is one role-based Finify Admin workspace backed by independent
services. The browser never implements financial rules and never reads service
databases directly.

| Admin area | Primary capabilities |
| --- | --- |
| Portfolio | country, bank, product, currency, exposure, arrears and DPD views |
| Applications | evidence, AML signals, credit decision trace, offers and cancellation |
| Disbursements | pending, succeeded, failed, unknown, reconciliation and approved retry |
| Accounts | balances, current and superseded schedules, charges, repayments and timeline |
| Collections | due EMI, auto-debit attempts, manual receipts, partial allocations and retries |
| Settlement | quote components, rebates, waivers, approval reference and completion |
| Recovery | delinquency, write-off workflow, legal-debt flag and post-write-off recovery |
| Reconciliation | Wallet, Loan and Accounting exceptions and closure readiness |
| Configuration | country-bank-product policies, fees, DPD bands and allocation order |
| Audit | actor, business time, system time, correlation, causation and immutable evidence |

## MCP-based AI assistant

The Finify Admin assistant uses governed MCP tools over versioned service APIs.
It has no database credentials and receives only the tenant, country, bank and
role scope of the signed-in operator.

Initial read tools:

- `search_loan_accounts`
- `get_loan_trace`
- `explain_credit_decision`
- `explain_repayment_allocation`
- `explain_dpd`
- `list_due_emi`
- `list_failed_disbursements`
- `list_reconciliation_exceptions`
- `preview_settlement_quote`
- `prepare_write_off_review`

Controlled action tools:

- `prepare_disbursement_retry`
- `prepare_manual_repayment`
- `prepare_charge_assessment`
- `prepare_term_reduction_prepayment`
- `prepare_settlement`
- `submit_write_off_recommendation`

Every action tool first returns a preview containing the exact account, bank,
currency, component amounts, policy versions, expected accounting instruction
and idempotency key. Execution requires explicit operator confirmation and the
normal Admin permission. Checker and executor actions cannot be performed by the
same identity as the maker. Unknown wallet status is never converted into a
retry by AI.

## AI audit record

Each MCP call records tool version, operator, prompt purpose, selected loan,
inputs, returned evidence references, proposed action, confirmation, service
response, correlation ID and outcome. Sensitive customer data is masked unless
the operator has a separately audited reveal permission.

AI output is advisory unless a controlled action tool is explicitly confirmed.
An explanation or generated report is never treated as proof that a transfer,
journal, write-off or settlement completed.
