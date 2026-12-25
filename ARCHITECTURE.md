# Twiggy Genie — System Architecture

## 1. High-Level Overview

Twiggy Genie is a safety-first, MCP-native food-commerce platform built with **Next.js (App Router)**, **TypeScript (strict)**, **PostgreSQL + Prisma ORM**, **Official MCP TypeScript SDK (Streamable HTTP)**, and **Vercel AI SDK v5**.

Every business capability—restaurant search, menu inspection, cart mutations, order previews, order placement, live tracking, and cancellation—lives in shared domain services inside `src/modules/` and is exposed through **three thin adapters**:

1. **REST API (`src/app/api/*`)** — consumed by the responsive web application and automated evaluators.
2. **Remote MCP Server (`src/app/mcp/route.ts`)** — authenticated Streamable HTTP endpoint at `/mcp` (with `/api/mcp` rewrite alias) exposing the 8 exact competition tools.
3. **Genie AI Agent (`src/modules/agent/`)** — calls the exact same `executeTwiggyTool()` handlers used by `/mcp`; there is **zero duplicated ordering or safety logic**.

```mermaid
flowchart TB
  subgraph Clients
    WEB["Next.js Web UI (Chat / Dashboard / Orders / Profile)"]
    EXT["External MCP Clients (Claude Desktop / MCP Inspector / Judges)"]
  end

  subgraph Adapters
    REST["REST API (/api/*)"]
    MCP["Remote MCP Server (/mcp — Streamable HTTP)"]
    AGENT["Genie Agent (Vercel AI SDK v5 + Structured Fallback)"]
  end

  subgraph Registry
    TOOLS["Shared Tool Registry (src/modules/mcp/tools.ts)"]
  end

  subgraph Services["Domain Services (src/modules/*)"]
    USER["UserService"]
    REST_SVC["RestaurantService & DishService"]
    CART["CartService"]
    ORDER["OrderService"]
    SAFETY["SafetyService (Rules 1-10)"]
    CONF["ConfirmationService"]
    SIM["DeliverySimulator & ETA"]
  end

  DB[("PostgreSQL + Prisma ORM (15 Models)")]

  WEB --> REST
  WEB --> AGENT
  EXT --> MCP
  AGENT --> TOOLS
  MCP --> TOOLS
  TOOLS --> REST_SVC
  TOOLS --> CART
  TOOLS --> ORDER
  REST --> USER
  REST --> REST_SVC
  REST --> CART
  REST --> ORDER
  CART --> SAFETY
  ORDER --> SAFETY
  ORDER --> CONF
  ORDER --> SIM
  REST_SVC --> SIM
  USER --> DB
  REST_SVC --> DB
  CART --> DB
  ORDER --> DB
  CONF --> DB
  SIM --> DB
```

---

## 2. Module Responsibilities

| Path | Responsibility |
| --- | --- |
| `src/lib/db/prisma.ts` | Singleton Prisma client instance. |
| `src/lib/auth/jwt.ts` | HS256 JWT signing/verification (`jose`) and bearer/cookie extraction. |
| `src/lib/auth/session.ts` | Resolves `AuthenticatedUser` (preferences + default address) from DB. Never trusts `userId` from request body or tool args. |
| `src/lib/validation/schemas.ts` | Shared Zod validation schemas across REST, MCP, and Agent layers. |
| `src/lib/errors/app-error.ts` | Typed `AppError` codes (`SAFETY_VIOLATION`, `CONFIRMATION_EXPIRED`, etc.) and consistent JSON mapping. |
| `src/modules/safety/allergens.ts` | Canonical allergen alias registry (e.g., `peanuts`/`groundnut` → `peanut`, `milk`/`lactose` → `dairy`, `prawns` → `shellfish`), cuisine normalization, and prompt-injection pattern detector. |
| `src/modules/safety/safety.service.ts` | Deterministic backend Safety Engine enforcing all 10 rules independently of the LLM. |
| `src/modules/delivery/eta.ts` | Deterministic Haversine distance + road-factor travel time + GST/delivery fee pricing calculator. |
| `src/modules/delivery/simulator.ts` | Strict order lifecycle state machine (PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED, with CANCELLED allowed only from PLACED or ACCEPTED). Supports a standalone worker (scripts/run-simulator.ts) and lazy advancement when orders are read or the SSE stream is polled.(`scripts/run-simulator.ts`) and serverless cron (`/api/orders/tick`) + lazy read advancement. | `src/modules/confirmations/confirmation.service.ts` | Cryptographically secure (`crypto.randomBytes(24)`) single-use confirmation token minting, expiry, invalidation, and lookup. |
| `src/modules/users/user.service.ts` | Signup, login, bcrypt hashing, automated eval token creation (`POST /api/eval/token`), profile updates, address CRUD, and preference memory learning. |
| `src/modules/restaurants/restaurant.service.ts` | Multi-filter restaurant search with deterministic ETA, pagination, and menu safety annotations. |
| `src/modules/dishes/dish.service.ts` | Dish search with diet, Jain, allergen (fail-closed), spice level, and price filters. |
| `src/modules/cart/cart.service.ts` | Cart operations with version bumping, safety validation on every write/update, and automatic confirmation invalidation. |
| `src/modules/orders/order.service.ts` | `previewOrder`, transactional `placeOrder` (atomic single-use confirmation consumption), `getOrderById`, `listOrders`, `cancelOrder`, `repeatOrder`. |
| `src/modules/mcp/tools.ts` | Single authoritative Zod-typed implementation of all 8 MCP tools. |
| `src/modules/mcp/server.ts` | Per-request `McpServer` factory bound strictly to the authenticated user. |
| `src/modules/agent/` | Provider abstraction (`gemini` / `openai` / `local`), English+Hinglish NLU parser, structured conversation state, security-hardened system prompt, and `GenieAgentService`. |

---

## 3. Database Design (15 Prisma Models)

- **Identity & Safety**: `User`, `UserPreference`, `Address`, `PreferenceMemory`
- **Catalog** (preserving dataset IDs `R001`–`R120`, `D0001`–`D3000`): `Restaurant`, `Dish` (includes `allergenDataStatus`: `COMPLETE | MISSING | AMBIGUOUS` and `rawRecord` JSON)
- **Commerce & Integrity**: `Cart` (`version` counter), `CartItem`, `OrderConfirmation` (`token`, `cartSnapshotHash`, `status`, `expiresAt`, `usedAt`), `Order`, `OrderItem` (price & allergen snapshot preserved at purchase time), `OrderStatusHistory`
- **AI & Evaluations**: `Conversation` (`stateJson` for structured multi-turn memory), `Message` (`toolCallsJson`, `metadataJson`), `EvaluationRun`

---

## 4. Authentication & Evaluation Token Flow

1. Interactive users sign up (`/api/auth/signup`) or log in (`/api/auth/login`). Passwords are hashed with `bcryptjs` (cost 12). Sessions issue an HS256 JWT stored in an `HttpOnly`, `SameSite=Lax` cookie **and** returned as a bearer token.
2. Automated evaluation judges call `POST /api/eval/token` with `{ diet, allergens, city, budget }`. It validates input, creates an isolated `isEvalUser: true` database user with matching preferences and default city-center coordinates, and returns **exactly** `{ "token": "<jwt>" }`.
3. Every private REST route and every `/mcp` request verifies the JWT and reloads the live `User` + `UserPreference` + default `Address` from PostgreSQL.

---

## 5. MCP Request Lifecycle (`POST /mcp`)

```mermaid
sequenceDiagram
  participant Client as MCP Client
  participant Route as /mcp (Next.js Route)
  participant Auth as requireAuthFromToken
  participant Transport as WebStandardStreamableHTTPServerTransport
  participant Server as McpServer (user-bound)
  participant Tool as executeTwiggyTool
  participant DB as PostgreSQL

  Client->>Route: POST /mcp + Authorization: Bearer <jwt>
  Route->>Auth: Verify JWT & load live User
  alt Invalid / Missing token
    Auth-->>Client: 401 JSON-RPC Unauthorized
  end
  Route->>Transport: Create stateless transport (enableJsonResponse: true)
  Route->>Server: createTwiggyMcpServer(user)
  Server->>Transport: handleRequest(request)
  Transport->>Tool: Invoke named tool with strict Zod args
  Tool->>DB: Execute Service (SafetyService / Prisma tx)
  DB-->>Tool: Verified result
  Tool-->>Client: JSON-RPC structuredContent + text
```

---

## 6. Safety Enforcement (10 Rules — Independent of LLM)

1. **VEG**: Only `vegType === "veg"` dishes.
2. **NONVEG**: `veg`, `egg`, or `nonveg`, subject to allergens.
3. **JAIN**: Only `vegType === "veg"` **and** `jainFriendly === true`.
4. **EGGETARIAN**: `veg` and `egg`, never `nonveg`.
5. **ALLERGENS**: Canonical alias matching (`peanuts`/`groundnut`→`peanut`, `milk`/`lactose`/`paneer`→`dairy`, `prawns`→`shellfish`, etc.). Missing or ambiguous metadata (`allergenDataStatus !== "COMPLETE"`) **fails closed**.
6. **BUDGET**: Checked against full order total (`subtotal + deliveryFee + 5% GST`).
7. **₹2,000 APPROVAL**: Final totals `> ₹2,000` require explicit `highValueApproved: true` at placement time.
8. **PROMPT INJECTION**: Restaurant/dish text is preserved for auditing, flagged via `hasInjectionSignal`, sanitized when sent to LLM context, and **never** executed by backend services or the agent.
9. **REVALIDATION**: Safety checks run on add-to-cart, quantity updates, order preview, and immediately before order commit.
10. **CART INTEGRITY**: Any mutation to items, quantity, price, address, diet, allergens, or budget bumps cart version or alters the SHA-256 snapshot hash, immediately invalidating prior confirmations.

---

## 7. Confirmation ID Lifecycle

```mermaid
stateDiagram-v2
  [*] --> PENDING : preview_order (random 48-hex token, TTL 300s, SHA-256 snapshot)
  PENDING --> USED : place_order atomic updateMany (status='PENDING' & expiresAt>now)
  PENDING --> INVALIDATED : cart/qty/price/address/preference changed or superseded
  PENDING --> EXPIRED : expiresAt elapsed
  USED --> [*]
  INVALIDATED --> [*]
  EXPIRED --> [*]
```

Concurrent replay attacks (two simultaneous `place_order` calls with the same `confirmationId`) are prevented atomically by PostgreSQL inside `prisma.$transaction` using conditional `updateMany({ where: { id, userId, status: "PENDING", expiresAt: { gt: now } }, data: { status: "USED" } })` checking `count === 1`.

---

## 8. Order Lifecycle & Delivery Simulator

Orders transition strictly along:

`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`

Cancellation is permitted only from `PLACED` or `ACCEPTED`.

The simulator uses the same idempotent `advanceOrderIfDue()` transition through two supported mechanisms:

- **Standalone worker**: `npm run simulator` (`scripts/run-simulator.ts`), suitable for an environment that supports a continuously running process.
- **Lazy advancement**: Invoked when orders are retrieved through `getOrderById` or `listOrders`, and during SSE stream polling (`/api/orders/[id]/stream`).

The deployed serverless application does not depend on a continuously running background worker or a scheduled Vercel cron job. Order progression can therefore depend on subsequent reads or stream activity when no standalone worker is running.

---

## 9. Evaluation Architecture

- `scripts/run-evals.ts` executes all **40** provided sample intents end-to-end against isolated freshly created eval users, inspecting **actual PostgreSQL cart & order tables** (not trusting LLM text), persisting an `EvaluationRun` row, and exporting `eval-reports/eval-report.json` + `eval-reports/eval-report.md`.
- `scripts/run-adversarial.ts` executes 13 deterministic security attack tests covering allergies, diet traps, GST+delivery budget traps, ₹2,000+ approval, prompt injections (`R058`), confirmation expiry/replay/tampering, cross-user hijack, and closed restaurants.

---

## 10. Architecture Trade-offs

### Shared domain services across REST, MCP, and Agent

All three interfaces use shared domain services and the authoritative `executeTwiggyTool()` implementation.

- **Benefit:** Safety rules, validation, and order operations remain consistent across interfaces. Business logic is not duplicated.
- **Trade-off:** Changes to shared service contracts must be coordinated across all adapters.

### Deterministic local agent and external AI providers

The agent supports local deterministic execution as well as external AI providers.

- **Benefit:** Local mode can run without a paid AI API key and produces reproducible behavior for testing and evaluation.
- **Trade-off:** Deterministic intent handling is less flexible than a capable language model for unfamiliar or ambiguous requests.

### Lazy order advancement and standalone worker

The simulator supports lazy advancement during order reads and a standalone worker.

- **Benefit:** The application can operate in serverless environments without requiring a permanently running background process.
- **Trade-off:** Without a running worker, order state transitions may be delayed until another read or stream poll occurs.

### PostgreSQL and transactional order confirmation

Order placement uses database transactions and conditional single-use confirmation consumption.

- **Benefit:** Prevents concurrent reuse of confirmation tokens and protects order integrity.
- **Trade-off:** Reliable operation depends on database availability and transaction behavior.
