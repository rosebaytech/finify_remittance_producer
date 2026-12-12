# MCP and AI operations

## Boundary

AI assistants access Finify only through the independently deployable Finify AI
MCP Gateway. The gateway calls versioned business-service APIs. It never queries
service databases or invokes stored procedures directly.

```text
AI assistant
  → Finify AI MCP Gateway
  → identity, bank scope, permissions, risk and approval checks
  → versioned business API
  → service-owned procedure/function where applicable
```

## Tool risk levels

| Level | Capability | Treatment |
| --- | --- | --- |
| 0 | Search/read | Allowed within verified scope and audited |
| 1 | Explain/simulate | Allowed within scope; assumptions and policy versions returned |
| 2 | Prepare draft/recommendation | Creates a draft or case; human review required |
| 3 | Execute approved action | Requires unexpired approval token bound to exact inputs |
| 4 | Irreversible/high-risk | Dual approval or prohibited for AI |

AI-only approval is prohibited for disbursement, write-off, legal forgiveness,
manual journal, wallet adjustment, customer refund, collateral release,
enforcement, and active-product migration.

MCP may explain a Credit Rule result or run an explicitly non-production
simulation. It cannot change, approve, activate, or bypass a credit policy, and
it cannot convert an AI recommendation into an underwriting decision.

## Initial read and simulation tools

- `loan_get_account_v1`
- `loan_get_schedule_v1`
- `loan_get_history_v1`
- `loan_explain_balance_v1`
- `credit_get_decision_trace_v1`
- `credit_explain_reason_codes_v1`
- `repayment_explain_allocation_v1`
- `collection_get_attempts_v1`
- `delinquency_get_dpd_history_v1`
- `disbursement_get_attempts_v1`
- `settlement_simulate_quote_v1`
- `repayment_simulate_allocation_v1`
- `loan_simulate_prepayment_v1`
- `portfolio_search_due_emi_v1`
- `portfolio_search_dpd_v1`
- `collateral_get_coverage_v1`
- `treasury_get_bank_liquidity_v1`
- `reconciliation_search_exceptions_v1`

## Draft and controlled-action tools

- `collection_prepare_retry_v1`
- `settlement_prepare_quote_v1`
- `restructure_prepare_proposal_v1`
- `write_off_prepare_recommendation_v1`
- `waiver_prepare_request_v1`
- `collateral_prepare_release_request_v1`
- `disbursement_prepare_retry_v1`

Any execution tool must require an approval token bound to:

- operation and tool version;
- exact argument hash;
- user, organisation, bank, country, and loan/facility;
- amount and currency;
- product and policy versions;
- approver identities and roles;
- expiry and single-use nonce.

Changing any approved input invalidates the token.

## Bank and data isolation

Verified context accompanies every tool call:

```text
user_id, organisation_id, allowed_bank_ids, country_codes,
roles, permissions, channel, correlation_id
```

The gateway and owning business service both enforce scope. The model cannot
expand access by supplying another bank's account identifier.

## Tool response requirements

```json
{
  "toolVersion": "v1",
  "correlationId": "uuid",
  "bankId": "uuid",
  "businessDate": "YYYY-MM-DD",
  "policyVersions": {},
  "data": {},
  "warnings": [],
  "approvalRequired": false
}
```

Simulations explicitly state that they are non-binding and list assumptions.

## AI audit

Audit records include:

- user, organisation, bank, country, assistant, and model/application identity;
- tool and schema version;
- input and output hashes;
- records accessed and fields redacted;
- recommendation or draft created;
- approval request and approvers;
- executed business action and final service result;
- correlation ID, business date, and timestamp.

Prompt content is minimised and retained only under approved country data policy.

## Security controls

- short-lived authentication and tool allowlists;
- role, permission, bank, country, and portfolio scope;
- rate, size, and concurrency limits;
- PII minimisation and masking;
- prompt-injection and untrusted-content isolation;
- no arbitrary SQL, URL, API, or code execution;
- idempotency for action tools;
- mandatory human approval for consequential operations;
- anomaly detection, alerting, and kill switch;
- per-tool contract, abuse, and data-leakage tests.

## Delivery order

1. Read-only loan, EMI, DPD, and history tools.
2. Calculation and settlement simulations.
3. Portfolio search and operational explanations.
4. Draft/recommendation tools.
5. Narrow approved-execution tools after maker-checker, idempotency, and reconciliation are proven.
