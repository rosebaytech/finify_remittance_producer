# Product and calculation capability matrix

## Separation of concepts

Product family, calculation method, repayment structure, security type, and
disbursement pattern are independent dimensions.

Incorrect:

```text
interest_method = HPA
```

Correct:

```text
product_family       = HPA
calculation_method   = REDUCING_BALANCE
repayment_structure = EQUAL_INSTALMENT
security_type        = FINANCED_ASSET
```

## Product capability matrix

| Product family | Account model | Calculation options | Repayment options | Security/financed item |
| --- | --- | --- | --- | --- |
| Consumer cash | Term loan | Flat, reducing, simple, zero | Equal instalment/principal, bullet | Unsecured, guarantee, cash |
| School fees | Term loan, optional tranches | Flat, reducing, zero/subsidised | Monthly, termly, custom dates | School invoice and direct payee |
| LPG/purpose purchase | Term loan/BNPL | Flat, reducing, zero/promotional | Fixed instalments | Merchant order, optional financed asset |
| HPA/asset finance | Term loan | Reducing, flat, zero/promotional | Equal instalment/principal, balloon | Asset ownership/security |
| SME term loan | Term loan/tranches | Reducing, flat, simple | Equal principal/instalment, seasonal | Guarantee, property, equipment, cash |
| Invoice finance | Facility and financed invoice | Upfront discount, daily simple, fixed fee | Debtor maturity or collection sweep | Assigned receivable |
| Dealer finance | Revolving/non-revolving facility | Daily utilised balance, fixed drawdown fee | Drawdown maturity or sales sweep | Inventory, receivables, guarantee |
| Stock finance | Facility and drawdowns | Daily utilised balance | Sales-linked or periodic | Inventory borrowing base |
| Revolving credit | Reusable facility | Daily utilised balance, tiered/floating | Minimum due, sweep, on-demand | Configurable |

## Calculation strategies

The engine must have explicit formula versions for:

- reducing balance with equal instalments;
- reducing balance with equal principal;
- flat/add-on interest;
- simple interest by exact elapsed days or fixed periods;
- compound interest where legally and commercially permitted;
- interest-only with principal bullet;
- full bullet;
- balloon residual;
- zero interest;
- promotional zero-interest periods;
- daily utilised-balance interest;
- fixed and floating/index-linked rates;
- tiered, step-up, and step-down rates;
- arrears and advance collection;
- overdue/penalty interest on a configured base;
- moratorium with waived, accrued, or capitalised interest.

## Required calculation inputs

Every authoritative calculation request includes:

- calculation and formula version;
- country, currency, and currency precision;
- principal/financed amount and deposit;
- nominal or effective quoted rate;
- rate quotation period: daily, weekly, monthly, or annual;
- compounding convention;
- day-count convention;
- repayment structure and frequency;
- term or maturity date;
- disbursement dates and tranche amounts;
- business calendar and due-date adjustment rule;
- fees financed or collected separately;
- balloon amount or percentage;
- moratorium and promotional periods;
- intermediate precision and rounding mode;
- final-instalment residual treatment.

## Supported day-count and calendar policies

- Actual/365;
- Actual/360;
- Actual/Actual;
- 30/360;
- fixed periodic calculation;
- calendar-day or business-day accrual;
- following, modified-following, preceding, or no holiday adjustment;
- end-of-month preservation.

The allowed set is constrained by country and bank policy. No convention may be
inferred from a rate alone.

## Repayment structures

- equal instalment;
- equal principal;
- interest-only with principal at maturity;
- principal and interest bullet;
- balloon;
- daily, weekly, fortnightly, monthly, quarterly, termly, seasonal, or custom dates;
- minimum-due revolving payment;
- sales or cash-flow sweep;
- multi-tranche schedule;
- irregular schedule approved at offer time.

## Prepayment and settlement recalculation

A product version chooses among:

- reduce remaining term;
- reduce future instalment;
- retain schedule and advance due dates;
- settle selected future instalments;
- apply an approved flat-interest rebate method;
- charge a fixed/percentage settlement fee;
- prohibit prepayment only where lawful and explicitly approved.

HPA defaults to term reduction, but the country-bank-product version remains the
authority.

## Authoritative example tests required before implementation

Product, Finance, and Risk must approve at least one exact input/output example
for every enabled combination. Tests must include:

- first and final instalments;
- leap year and month-end dates;
- short and long first periods;
- zero-rate and promotional transitions;
- deposit and balloon;
- partial disbursement and multi-tranche accrual;
- partial payment and backdated payment;
- prepayment under each enabled recalculation option;
- settlement and rebate;
- rounding residual;
- floating-rate reset;
- moratorium and capitalisation;
- revolving drawdown, repayment, and redraw;
- invoice discount and residual release;
- inventory borrowing-base change.

No formula becomes `ACTIVE` without signed-off known-answer examples.

## Precision requirements

- PostgreSQL `numeric` is authoritative for persisted money and rates.
- TypeScript uses a decimal library; native floating-point is prohibited for money.
- Currency scale and calculation scale are separate.
- Rounding method and rounding points are part of the formula version.
- Schedule components reconcile to contractual totals.
- Any permitted final-instalment residual adjustment is explicit and traceable.
