# Finify Calculation and Schedule Service

Independent deterministic calculation service. It does not own loan workflow,
product approval, wallet balances, or accounting journals.

The first formula version, `HPA_TERM_V1`, supports reducing balance, flat and
zero interest; equal instalment and equal principal; explicit daily, monthly or
annual rate quotation; daily through quarterly repayment frequency; balloon
residuals; configurable currency precision; explicit fixed-period day count;
and month-end preservation. Unsupported conventions fail rather than being
silently inferred.

Every authoritative calculation is idempotently persisted with its complete
request/result snapshot, product version, formula version, financing bank,
correlation and causation identifiers. `ScheduleCalculated.v1` is written to a
transactional outbox in the same database commit.

Apply migration `057_calculation_schedule_service.sql`, then run `npm test`.
The service listens on port `5008`; Swagger is available at `/docs` outside
production.
