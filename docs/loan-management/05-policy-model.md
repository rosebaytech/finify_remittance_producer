# Policy model

## Policy resolution

```text
Country mandatory controls
        ↓
Financing-bank policy
        ↓
Product-version policy
        ↓
Approved restructuring/loan override
        ↓
Transaction type and pre-transaction DPD band
```

The resolver records every candidate, selected rule, rejected rule, reason, and
policy version. A missing specialised rule falls back to the product default;
there must never be an implicit allocation or settlement rule.

## Repayment allocation policy

Configuration supports:

- ordered allocation components;
- oldest-due, current-due, or proportional allocation;
- fixed and percentage allocation;
- partial-debit permitted or prohibited;
- allocation to future dues;
- excess-payment treatment;
- principal prepayment and recalculation method;
- tax association with the underlying fee;
- suspense treatment;
- regulatory minimum principal allocation and fee caps.

Example ordered components:

```text
1. approved recovery costs
2. penalties
3. fees and associated tax
4. accrued/due interest
5. due principal
6. future principal
```

This example is not a global default. Country and bank approval are required.

## DPD-based policy selection

The system selects the policy using DPD immediately before the payment is
applied. It then applies the payment atomically and recalculates DPD afterward.

| Example band | Possible policy behaviour |
| --- | --- |
| 0 | Current due, then approved prepayment |
| 1-30 | Oldest overdue EMI first |
| 31-60 | Delinquency-specific allocation and retry cadence |
| 61-90 | Recovery costs/approval controls where permitted |
| 90+ | Recovery, restructure, settlement, or write-off workflow |

Backdated payments use the verified effective date under an approved backdating
policy and cause a traceable recalculation of affected DPD history.

## Settlement policy

An early/full settlement quote composes configured components:

```text
outstanding principal
+ accrued and due interest
+ unpaid fees, penalties, tax, recovery costs, and balloon
+ early-settlement fee
- unearned-interest rebate
- approved waivers
- confirmed unallocated customer funds
= settlement amount
```

The policy defines quote validity, calculation business date, allowed waivers,
approval thresholds, flat-interest rebate, rounding, and closure conditions.

## Delinquency and collection policy

Configuration includes:

- due-event time and country business calendar;
- grace period;
- DPD bands and de minimis amount;
- late-charge trigger and frequency;
- auto-debit timing;
- whether an available partial balance is collected;
- retry frequency, maximum attempts, and wallet-funding trigger;
- customer notifications;
- escalation, promise-to-pay, restructure, and legal-review thresholds;
- stop conditions for interest, charges, and collection activity.

An unknown wallet transaction is reconciled before any retry.

## Write-off and recovery policy

Eligibility may use DPD, balance, recent payment activity, collection attempts,
restructure history, legal status, fraud/deceased status, collateral coverage,
expected recovery, and cost of continued collection.

The policy supports full, partial, and component-level write-off of principal,
interest, fees, penalties, and recovery costs. Legal forgiveness, waiver,
settlement discount, and accounting write-off remain separate actions.

Post-write-off recoveries use a versioned recovery allocation policy and are
reported separately from ordinary EMI collections.

## Collateral policy

Country-bank-product configuration defines:

- permitted collateral types;
- minimum coverage and maximum LTV;
- valuation method, valuer eligibility, haircut, and expiry;
- perfection documents and authority references;
- insurance and inspection requirements;
- concentration, substitution, release, and enforcement rules;
- financed-asset ownership and security-agent responsibilities.

Collateral release requires settlement, reconciliation, bank approval, and
maker-checker completion.

## Treasury policy

Configuration defines:

- permitted funding pools and bank wallets;
- minimum liquidity buffer;
- reservation amount, expiry, and renewal;
- product/country/currency restrictions;
- just-in-time or prefunded model;
- settlement and sweep instructions;
- exposure, concentration, and daily disbursement limits.

Available liquidity is:

```text
ledger balance
- active reservations
- pending transfers
- minimum buffer
- restricted funds
= available funding capacity
```

## Approval and versioning

- Draft policies can be simulated but cannot affect production loans.
- Submission and approval require different actors.
- Activation is effective-dated and environment-scoped.
- Existing offers/accounts retain their accepted versions.
- Overrides are time-bounded, reason-coded, independently approved, and audited.
- A policy cannot activate without required country, bank, accounting, and test evidence.
