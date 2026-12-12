# Point-in-time trace universe

## Objective

Finify must be able to reconstruct the complete state and relationship universe
for a loan, application, customer, product version, bank, wallet transaction,
calculation, repayment, journal, collateral item, or operational action at a
specific business time.

## Source-of-truth design

PostgreSQL remains authoritative for financial state. Every service owns its
append-only histories and immutable snapshots and emits a versioned event after
the local transaction commits. The canonical event envelope carries event,
subject, correlation, causation, idempotency, country, bank, currency, business
date and producer-version identifiers.

A future Trace Universe Service consumes those events into a read-only temporal
model. It must never become the source of truth or directly change a loan,
wallet, journal, product, policy, collateral or calculation.

## Point-in-time reconstruction

The read model stores:

- nodes: business subjects and immutable versions;
- edges: typed relationships with valid-from and valid-to time;
- events: append-only facts ordered by business time and system time;
- snapshots: hashes and references to owning-service evidence;
- lineage: correlation and causation chains;
- access scope: organisation, country and financing bank.

Queries can then answer “what was known and effective at time T?” separately
from “what was recorded later about time T?”. This preserves both business-time
and system-time history.

## Database choice

Do not add MongoDB for financial truth or traceability. JSONB in PostgreSQL is
sufficient for immutable payloads and evolving event schemas.

Do not require a graph database for the MVP. Start with PostgreSQL temporal
tables and indexed relationship edges. If multi-hop portfolio investigations or
fraud-network traversal become slow or operationally important, add Neo4j (or an
equivalent graph engine) as a rebuildable, event-fed read model. Losing that
graph must never lose financial evidence because it can be rebuilt from the
service histories and event archive.
