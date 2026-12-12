# Finify Loan Origination Service

Independent orchestrator for applications, identity/attempt signals, Credit Rule
decisions, offers and immutable Loan Account hand-off evidence.

It stores HMAC identity fingerprints and masked values rather than raw NIN or
mobile numbers. On submission it records same-NIN/different-mobile,
same-mobile/different-NIN, daily attempt and rolling 30-day attempt facts. Credit
Rule remains the owner of the policy decision and receives those facts through
its versioned API.

Product and Calculation data are obtained through their APIs and snapshotted;
Origination never reads their database tables. Every lifecycle transition has
business time, system time, correlation, causation and actor evidence.

Apply migration `058_loan_origination.sql`, then run `npm test`. The service
listens on port `5009`; Swagger is available at `/docs` outside production.

## Command endpoints

- `POST /v1/applications`
- `POST /v1/applications/:id/submit`
- `POST /v1/applications/:id/credit-decision`
- `POST /v1/applications/:id/offers`
- `POST /v1/applications/:id/offers/:offerId/accept`
- `POST /v1/applications/:id/cancel`

Every command requires `idempotency-key` and `x-actor-id`. Lifecycle commands
also require an explicit `businessDate`; cancellation requires a reason.

Read endpoints are `GET /v1/applications/:id` and
`GET /v1/applications/:id/trace`.
