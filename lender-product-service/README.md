# Finify Lender and Product Service

Independent service for the agreed country → financing bank → product → immutable
version hierarchy. It owns commercial product configuration and does not own
credit decisions, customer applications, loan balances, wallet balances, or
accounting journals.

## First implementation slice

- country-scoped financing banks;
- HPA and future product-family catalogue;
- bank/currency-specific products;
- immutable versioned calculation and policy composition;
- explicit binding to an immutable Calculation and Schedule formula version;
- maker-checker submit, approve, activate, and retire workflow;
- transition history and a transactional outbox;
- versioned REST API and Swagger documentation.

Apply migration `056_lender_product_catalogue.sql`, then run:

```bash
npm install
npm test
npm run start:dev
```

The service listens on port `5007` by default. Swagger is available at
`/docs` outside production. Administrative requests use `x-api-key` and every
mutation requires `x-actor-id`.

For the repository local stack, include the PostgreSQL and Loan Management
overlays explicitly:

```bash
docker compose -f compose.yaml -f compose.local.yaml \
  -f compose.loan-management.yaml up -d --build lender-product calculation-schedule
```

Product versions store references to immutable policies owned by their
respective services. The service never queries Credit Rule, Wallet, Accounting,
or other service tables directly.
