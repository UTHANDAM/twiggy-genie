# Twiggy Genie — architecture

```mermaid
flowchart TD
   A[React browser] -->|Same origin, HttpOnly session| B[FastAPI REST and SSE]
   B -->|Chat turn| C[Genie policy and context]
   C -->|Discovery tool schemas and user request only| L[Optional tool-calling LLM]
   C -->|Official MCP client: loopback HTTP + bearer| M[FastMCP /mcp]
   E[External MCP client] -->|Streamable HTTP + bearer| M
   M --> D[Commerce rules]
   B --> D
   D --> P[(PostgreSQL)]
   C --> P
   B -->|Order status stream| A
```

## Trust boundaries

The model and clients may suggest actions but cannot supply an owner ID, a price, an order state or a validated confirmation. The browser sends a same-origin cookie; MCP accepts bearer credentials only. A fresh eval user is scoped to its own profile. The SDK validates MCP hosts and origins. The app rejects unknown Host values and cross-site browser writes. Security response headers include `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, strict `CSP`, `X-Request-ID`, `Cache-Control: no-store` on `/api/` and `/mcp`, and `Strict-Transport-Security` when `SECURE_COOKIES=1`. Localhost and loopback are built in. Configure PUBLIC_HOSTS for any external domain. A reverse proxy should restrict allowed Host headers and handle HTTPS. Web sessions last 12 hours; demo and evaluation sessions last one hour. Session secrets are random, stored as SHA-256 digests. Passwords use Argon2id. The login/demo/eval/chat rate limits are per process and IP, not a distributed abuse-control system.

**Untrusted catalog:** raw JSON stays in data/. The importer projects out all restaurant descriptions, including eight adversarial strings, before storing the operational rows. Neither the model nor the external client receives these fields. The UI uses React text rendering. A user request may be sent to a configured model provider, with city, diet, budget, allergens and filters, but never server credentials, saved address or confirmation IDs. Don't type sensitive data into chat.

## Relational model

- restaurants 1:N dishes. Original IDs are primary keys. Restaurants have availability, coordinates, cuisine, rating, hours and price band. Dishes carry price, prep time, spice, diet and allergen tags.
- users: UUID, unique nullable email, password hash, typed JSON profile, revision and JSON conversation state. Demo/eval users have no password. The active chat stores the last options, constraints and pending approval. It is not a permanent transcript.
- sessions: digest, owner and expiry. carts: owner + dish composite primary key, quantity. Individual users can have multiple lines but only one restaurant per cart.
- previews: digest, owner, revision, snapshot, expiry, used flag and second-step flag. Internal chat state also stores the current pending ID until invalidation. Orders: UUID, owner, immutable snapshot, creation time, cancellation flag. Snapshot prices and addresses never depend on later catalog/profile changes.
- Schema and idempotent seed run at startup under an advisory lock. Expired test accounts and old previews are cleaned at startup. Use a fresh database for a different catalog version. No migration framework or scheduled retention job.


## Catalog and city changes

The public catalogue reads allowlisted fields from the same seeded PostgreSQL tables as commerce. It lists all restaurants in one supported city and displays the selected restaurant's complete menu. A signed-in browser may also receive a dish's eligibility label for its saved profile. The labels do not authorize checkout. MCP discovery applies saved dietary and allergen constraints, and all ordering paths run the same commerce rules.

New browser accounts store a separate setup flag. Legacy accounts and explicitly seeded demo and test profiles remain ready to order. The startup schema change adds the flag with a backward-compatible default. City changes lock the same user row as cart writes. A nonempty cart requires the revision from the confirmation response. Updating the city, clearing the old address, and invalidating cart, chat context, previews and invitations run in one transaction. Order snapshots and history survive a move.

## Ordering and authorization

1. A search intersects city, open flag, saved diet, allergy tags and request filters. Jain requires vegetarian and jain_friendly. Eggetarian permits eggs but excludes nonveg. Existing allergies cannot be overridden by a search. The result ranks by dish rating, ETA, price, ID. The restaurant rating is used for min_rating.
2. The backend derives totals in whole rupees. No extra fees. ETA is prep time plus the ceiling of Haversine distance at 25 km/h. The slowest dish sets the cart ETA. An optional coordinate pair overrides the city reference point, calculated from the mean of all seeded restaurant coordinates in that city. A text address is a label, not geocoded. The estimate is not a route prediction.
3. Cart changes validate the product and the resulting cart in a transaction. An explicit max_total is enforced on the cart. The saved budget caps the entire cart until the owner changes their profile. A stricter explicit cap survives edits. Search checks quantity against the profile budget. Menus may show more expensive dishes, but writes are rejected. An external client should pass explicit search constraints into add_to_cart. A profile change clears the cart and approval state.
4. preview_order locks the owner, increments revision and stores the exact cart snapshot. The confirmation expires after five minutes. A subsequent preview, any cart edit, checkout or profile update invalidates earlier IDs. place_order re-reads the authoritative cart, verifies owner, revision, unused ID, expiry and snapshot, then marks the ID used in the same transaction.
5. For totals strictly above ₹2,000 the first place_order consumes its ID and returns a new ID instead of creating an order. A second call using that new ID is required. The web agent waits for a separate affirmative turn. External clients MUST show the preview and ask first, and ask again for the second challenge. A bearer client that can call both tools is trusted to obtain consent; the protocol cannot prove a person clicked Yes.
6. Concurrent attempts serialize on one user row. At most one can consume a valid approval. The order simulator derives PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED from elapsed time, with 30 seconds per transition. Cancellation is allowed in the first two states. Status changes travel over SSE to the browser, which refreshes the cart separately.

## Agent policy

A fixed policy handles approvals, edits and history. Natural-language discovery uses the provider's native function-calling interface for read-only tools, plus local parsing of recognizable constraints. A deterministic fallback handles common requests when the provider is disabled or unavailable. Tool results determine the displayed facts. Genie can clarify, return options, prepare a preview or decline. A bare "yes" requires a pending preview bound to the same session digest. Chat streams tool events and reply fragments over SSE, not raw model reasoning. The reply fragments are generated from the final answer rather than live model token streaming.

## Recovery and invitations

Signup stores a name and a digest of a high-entropy recovery code. Recovery locks the matching account, changes the password hash, rotates the code and revokes sessions and previews in one transaction. A lost code cannot be retrieved. The login session and order preview are separate credentials.

An invitation is an explicit, add-only capability. It is scoped to a host, revision and ten-minute expiry. Only a digest goes into the invites table. The URL fragment stays out of HTTP access logs. A guest sends the code in JSON and receives filtered menu rows without the host profile, order history, cart or address. The server locks the host and rechecks the invitation before modifying a single line through the existing commerce rules. No guest checkout or deletion exists. Guests still need to check their own restrictions.

## Trade-offs

One FastAPI process serves the compiled UI and API, avoiding cross-origin credential issues and reducing deployment complexity. It uses one short database connection per operation, a per-user transaction lock, and a small catalog filtered in Python after a city query. For higher traffic, use a pool, SQL predicates/indexes, a shared rate limiter, and managed cleanup. For real food service, require verified ingredient and cross-contact information, actual delivery routing, stronger proof of user consent, audited payment and fulfillment services. This is a simulated competition application.
