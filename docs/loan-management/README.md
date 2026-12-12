# Finify Loan Management design-freeze pack

Status: **Phase 1 implementation in progress**
Baseline date: **4 December 2026**
Implementation status: **Lender/Product, Calculation/Schedule, and Loan Origination service foundations are implemented locally**

This pack defines the product and architecture baseline for a multi-country,
multi-bank lending platform. It is the approval gate before Loan Management
microservices, database migrations, or production integrations are implemented.

## Design principles

- Finify is a platform and servicer; the financing bank is the creditor.
- Country law and regulation constrain every bank and product configuration.
- Credit Rule is an independent service; Loan Management consumes versioned
  decisions and never embeds, updates, or directly queries credit rules.
- Products are composed from reusable strategies instead of duplicated services.
- One service owns each business capability and its data.
- Database functions own deterministic financial mathematics.
- Service-owned procedures own atomic financial state changes.
- Service code owns workflow, authorisation, integrations, and long-running sagas.
- Wallet moves funds; Treasury controls liquidity; Accounting records the effect.
- AI uses governed MCP tools and never accesses databases or procedures directly.
- Accepted product and policy versions remain immutable for the life of a loan,
  unless a controlled restructuring or transfer creates a new agreement version.

## Documents

1. [Scope and product model](01-scope-and-product-model.md)
2. [Service boundaries and data ownership](02-service-boundaries.md)
3. [Product and calculation capability matrix](03-product-calculation-matrix.md)
4. [Lifecycle state machines](04-lifecycle-state-machines.md)
5. [Policy model](05-policy-model.md)
6. [Accounting event matrix](06-accounting-event-matrix.md)
7. [API and event contracts](07-api-event-contracts.md)
8. [MCP and AI operations](08-mcp-ai-operations.md)
9. [MVP scope and acceptance criteria](09-mvp-and-acceptance.md)
10. [Decision register, risks, and open items](10-decisions-risks-open-items.md)
11. [Trace universe and future graph read model](11-trace-universe.md)
12. [Finify Admin and AI operations](12-admin-ai-operations.md)

## Implemented service foundations

- `lender-product-service` with migration 056
- `calculation-schedule-service` with migration 057
- `loan-origination-service` with migration 058
- `loan-servicing-service` with migration 059
- independent `credit-rule-service` extended with privacy-safe identity and attempt facts
- `compose.loan-management.yaml` for the three new service boundaries

These are engineering foundations, not production activation. Database migration
058 still requires execution against PostgreSQL because Docker Desktop was not
running during its initial implementation.

## Approval gate

Implementation may begin when:

- every item marked `OPEN` in the decision register has an owner and disposition;
- authoritative calculation examples have been approved by Product, Finance, and Risk;
- Accounting has approved the event-to-journal templates;
- Security has approved bank isolation and privileged-operation controls;
- the MVP product, country, currency, and financing bank have been selected;
- existing uncommitted repository work is protected in a commit or separate worktree.

Approval of this pack and local implementation do not activate a financial
product or approve commercial terms.
