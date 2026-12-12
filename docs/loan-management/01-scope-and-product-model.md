# Scope and product model

## Objective

Build an independently deployable Loan Management capability for Finify that
supports multiple countries, financing banks, product families, currencies,
wallets, accounting policies, and operational AI assistants.

## Product hierarchy

```text
Global product family
        ↓
Country
        ↓
Financing bank
        ↓
Bank product
        ↓
Effective-dated product version
        ↓
Customer offer snapshot
        ↓
Loan account or credit facility
```

Country controls are mandatory constraints. A bank may make a stricter product
configuration but cannot override a country prohibition or mandatory rule.

## Core concepts

| Concept | Meaning |
| --- | --- |
| Product family | Reusable business pattern such as HPA, purpose finance, or invoice finance |
| Product | Bank- and country-specific commercial offering |
| Product version | Immutable effective-dated collection of calculation and policy versions |
| Offer | Point-in-time terms presented to a customer |
| Loan account | Contractual term-loan balance and lifecycle |
| Credit facility | Approved reusable or non-reusable financing limit |
| Drawdown | Utilisation of a facility for a specific financing purpose |
| Financed item | School invoice, LPG order, asset, supplier order, invoice, or inventory lot |
| Security interest | Bank's enforceable claim over collateral or an asset |

## Product families in scope

| Family | Examples | Account structure | Typical disbursement |
| --- | --- | --- | --- |
| Consumer cash | Personal and emergency loans | Term loan | Customer wallet |
| Purpose finance | School fees, medical, LPG purchase | Term loan | Approved provider or merchant |
| Asset finance/HPA | Bike, laptop, vehicle, equipment | Term loan | Supplier/dealer wallet |
| SME term finance | Working capital or equipment | Term loan | SME or supplier wallet |
| Invoice finance | Invoice discounting or factoring | Facility plus financed invoice | SME wallet after invoice verification |
| Dealer finance | Dealer working-capital line | Facility and drawdowns | Supplier wallet |
| Stock finance | Inventory purchase and borrowing base | Facility and drawdowns | Supplier wallet |
| Revolving credit | SME line or overdraft | Reusable facility | Customer/business wallet |

## Multi-bank financing

The MVP uses one financing bank for each loan account or drawdown. The accepted
offer binds an immutable `financing_bank_id` and bank product version. The model
must be participation-ready so a future release can represent a lead bank,
funding participants, participation percentages, collection distribution, and
security-agent responsibilities without rewriting the loan core.

Bank selection may use product availability, country, currency, credit policy,
available liquidity, exposure limits, allocation weight, pricing, asset type,
and routing priority. The complete candidate set and selection reasons are
retained.

## Term loan and facility distinction

```text
Term loan
  approved amount → disbursement(s) → contractual schedule → settlement

Credit facility
  approved limit → drawdown(s) → utilisation interest → repayment → restored limit
```

Dealer, stock, revolving, and many invoice-finance products require a facility
and drawdown model. They must not be forced into a single amortising-loan table.

## Product version composition

Each product version references immutable versions of:

- eligibility and affordability policy;
- interest and rate-conversion policy;
- repayment and schedule policy;
- fee, charge, commission, and tax policy;
- disbursement and wallet-routing policy;
- repayment allocation policy;
- delinquency, DPD, retry, and collections policy;
- settlement and prepayment policy;
- restructuring policy;
- write-off and recovery policy;
- collateral and asset policy;
- treasury and funding policy;
- accounting mapping;
- disclosure and document policy.

An existing account does not silently inherit a later version. A controlled
restructure, novation, or lender transfer must record the previous terms, new
terms, approvals, effective date, and accounting impact.

## Current exclusions from the MVP

- multi-bank participation within one loan;
- cross-border lending within one contract;
- secondary loan trading and securitisation;
- automated legal enforcement or repossession;
- AI-authorised disbursement, write-off, collateral release, or journal posting;
- arbitrary user-authored financial formulas.

These are architectural extension points, not assumptions that the functions
will never be required.
