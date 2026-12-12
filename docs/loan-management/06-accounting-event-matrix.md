# Accounting event matrix

## Accounting boundary

Loan, Wallet, Treasury, Collateral, and Accounting keep separate records linked
by one correlation ID. Business services emit approved accounting instructions;
only Accounting owns journal templates and posts to the general ledger.

The entries below describe economic intent, not an approved chart of accounts.
Finance must map every component to country- and bank-specific debit/credit
accounts before activation.

## Required dimensions

Every accounting instruction includes:

- event and accounting-template version;
- country, financing bank, legal entity, currency, and business date;
- product version, loan/facility/drawdown, and customer references;
- wallet, transaction, collection/disbursement attempt, and correlation references;
- principal, interest, fee, commission, tax, penalty, recovery, and suspense components;
- source and destination parties;
- original instruction for reversal or correction;
- idempotency key and event timestamp.

## Event matrix

| Business event | Loan/subledger effect | Wallet/treasury effect | Required accounting treatment |
| --- | --- | --- | --- |
| Deposit confirmed | Reduces financed amount or records customer contribution | Customer/merchant funds confirmed | Deposit clearing and settlement template |
| Loan activated | Establishes contractual account; no cash by itself | None | Memo/commitment entry only if configured |
| Funds reserved | No loan balance | Reduces treasury availability, not ledger cash | Off-balance reservation/commitment if required |
| Disbursement succeeded | Increases principal receivable and financed components | Bank funding wallet to customer/supplier/dealer | Principal, clearing, fees, commission, tax, wallet settlement |
| Disbursement reversed | Reverses affected principal/components | Compensating wallet movement | Exact reversal linked to original journal |
| Interest accrued | Increases interest receivable | None | Interest receivable and income/accrual template |
| Fee/penalty assessed | Increases component receivable | None | Fee/penalty receivable, tax, and income/payable template |
| Repayment confirmed | Creates cash available for allocation | Customer wallet to bank collection/clearing wallet | Collection clearing instruction |
| Repayment allocated | Reduces principal/interest/fee components | No new movement if already collected | Clear collection against component balances |
| Repayment reversed/charged back | Restores affected loan components | Wallet reversal or recovery receivable | Reversal linked to original allocation and cash event |
| Prepayment | Reduces principal and recalculates future schedule | Collection wallet receives funds | Principal reduction, interest/rebate, fee, and clearing entries |
| Settlement completed | Clears all included components | Final funds received and settled | Clear receivables, rebates, waivers, fees, and residuals |
| Waiver approved | Reduces specified component | None | Approved contra-income/expense or allowance template |
| Restructure executed | Reclassifies or replaces balances/schedule | Usually none | Reclassification, capitalisation, modification treatment as approved |
| Impairment/provision posted | No contractual balance change | None | Allowance/provision template |
| Write-off executed | Removes specified accounting exposure; legal balance may remain | None | Use allowance and residual loss template |
| Post-write-off recovery | Reduces recovery balance | Funds received | Recovery income/allowance and clearing template |
| Asset sale recovery | Reduces secured/recovery exposure | Sale proceeds and costs | Proceeds, costs, tax, customer surplus, and residual shortfall |
| Collateral released | No loan balance when conditions met | None | Memo/security release entry if required |
| Treasury sweep/settlement | No contractual balance | Moves bank collection/funding position | Inter-wallet/bank settlement and clearing template |

## Posting controls

- Accounting consumes only versioned, idempotent instructions.
- A business event is not considered reconciled until its required journal is posted.
- Posted journals are immutable.
- Corrections use reversing and replacement journals.
- Suspense requires an owner, reason, ageing, and resolution SLA.
- Cross-currency entries require approved FX source, rate, date, and gain/loss treatment.
- Backdated events retain both business date and actual posting timestamp.
- Write-off, waiver, refund, and manual journal actions require maker-checker approval.

## Reconciliation controls

Daily reconciliation must compare:

- loan principal and interest subledgers to control accounts;
- customer, bank, supplier, and dealer wallets to wallet liabilities/clearing;
- disbursement and collection instructions to confirmed wallet transactions;
- treasury reservations to pending and completed disbursements;
- fees, commissions, and tax to receivable/payable/income accounts;
- written-off balances and recoveries to recovery control accounts;
- collateral-sale proceeds to enforcement cases and loan allocations.

Exceptions remain visible until resolved and must never be treated as successful
solely because an upstream API returned HTTP 200.

## Finance approval evidence

Before a product version can activate, Finance must approve:

- chart-of-account mapping by country, bank, currency, and product;
- journal template examples for every enabled event;
- accrual, non-accrual, impairment, write-off, and recovery treatment;
- fee, commission, and tax treatment;
- end-of-day cut-off and business-date policy;
- reconciliation ownership and escalation;
- regulatory and management report mappings.
