# Finify Calculation and Schedule Service

Independent deterministic calculation service. It does not own loan workflow,
product approval, wallet balances, or accounting journals.

`HPA_TERM_V1` preserves the original fixed-period HPA contract. The additive
`TERM_LOAN_V1` formula supports consumer cash, school-fee, LPG/purpose, SME term,
and HPA products with reducing-balance, exact-day simple, flat, and zero
interest; equal instalment, equal principal, interest-only, and bullet
structures; promotional interest-free instalments; balloon residuals; and
daily through annual repayment frequencies. Day-count options are fixed
periodic, Actual/365, Actual/360, Actual/Actual, and 30E/360. Exact-day requests
must provide an accrual start date; unsupported or ambiguous inputs fail rather
than being silently inferred.

Every authoritative calculation is idempotently persisted with its complete
request/result snapshot, product version, formula version, financing bank,
correlation and causation identifiers. `ScheduleCalculated.v1` is written to a
transactional outbox in the same database commit.

Apply migrations `057_calculation_schedule_service.sql` and
`064_universal_term_loan_configuration.sql`, then run `npm test`.
The service listens on port `5008`; Swagger is available at `/docs` outside
production.
