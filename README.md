# Twiggy Genie

**Conversational AI food commerce over MCP**

Twiggy Genie is an AI-powered food-commerce application that helps users discover restaurants and dishes, manage a cart, place orders, and track deliveries through a conversational interface and MCP-compatible tools.

## Features

- Restaurant discovery with cuisine, budget, rating, delivery-time, and availability filters.
- Menu browsing and dish search.
- Cart management and order previews.
- Explicit order confirmation using expiring, single-use confirmation tokens.
- Order placement, tracking, cancellation, and repeat-order support.
- Dietary and allergen-aware filtering.
- Budget checks that account for delivery fees and GST.
- High-value order approval checks.
- Prompt-injection protections for untrusted restaurant and catalog content.
- Remote MCP server exposing eight food-commerce tools.
- Deterministic local agent mode that does not require a paid AI API key.

## Technology stack

- Next.js 15 and React 19
- TypeScript
- PostgreSQL
- Prisma ORM
- Model Context Protocol (MCP) TypeScript SDK
- Vercel AI SDK
- Zod validation

## Getting started

### Prerequisites

- Node.js and npm
- PostgreSQL database
- Git

### Installation

```powershell
git clone https://github.com/nandinivetcha-hub/Twiggy-Genie.git
cd Twiggy-Genie
npm install
Copy-Item .env.example .env
```

### Environment configuration

Open `.env` and configure the database connection and authentication secret.

At minimum, set:

- `DATABASE_URL`: PostgreSQL connection string.
- `JWT_SECRET`: a strong random secret.
- `AI_PROVIDER`: use `local` to run the deterministic local agent without an external AI API key.

See `.env.example` for the complete list of configuration options, including delivery fees, GST, confirmation expiry, and simulator settings.

Never commit `.env` or production credentials.

### Database setup

Run the migrations and seed the database:

```powershell
npm run db:migrate
npm run db:seed
```

The seed script loads the restaurant and dish catalog and creates the demo account if it does not already exist.

### Run locally

```powershell
npm run dev
```

Open `http://localhost:3000`.

## Test login

The seed script creates this demo account if it does not already exist:

| Field | Value |
|---|---|
| Email | `demo@twiggygenie.in` |
| Password | `TwiggyDemo123!` |
| Demo profile | Aarav Sharma |
| City | Bengaluru |

**Note:** The account is available only after the database has been seeded. Do not use this demo password for a personal account.

## MCP tools

The remote MCP server registers these eight tools:

1. `search_restaurants`
2. `get_menu`
3. `add_to_cart`
4. `view_cart`
5. `preview_order`
6. `place_order`
7. `track_order`
8. `cancel_order`

The MCP endpoint is `/mcp`. The `/api/mcp` path is configured as a rewrite to `/mcp`.

## API routes

The application includes API route handlers for authentication, agent chat and conversations, restaurant and menu discovery, cart operations, order preview and management, order tracking, profile addresses, health checks, evaluation, and MCP access.

## Feature status

| Area | Status |
|---|---|
| Restaurant and menu discovery | Implemented |
| Cart operations | Implemented |
| Order preview and confirmation | Implemented |
| Order placement and tracking | Implemented |
| Authentication and profile addresses | Implemented |
| Dietary and allergen safeguards | Implemented |
| MCP server and eight tools | Registered in source |
| Local deterministic agent | Implemented |
| Evaluation and adversarial test suites | Available |
| Production deployment | See the live deployment link below |

## Tests and evaluations

The project includes the following test commands:

```powershell
npm test
npm run test:unit
npm run test:integration
npm run test:mcp
npm run test:e2e
npm run eval
npm run eval:adversarial
```

Previously recorded project results:

- 23 passing tests
- 13 adversarial tests passed
- 40/40 evaluation scenarios passed

These are previously recorded results; run the commands above to reproduce them against the current checkout and database.

## Architecture

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the system diagram, data model, module responsibilities, safety design, and order lifecycle.

## Live deployment

**Application:** https://twiggy-genie-two-tan.vercel.app/

## AI usage log

The project implementation was authored by the project developer.

AI assistance was used during the project preparation process for troubleshooting build and deployment configuration, reviewing documentation requirements, and preparing submission documentation. AI assistance did not replace the developer's responsibility for the implementation, design decisions, or understanding of the code.

## Repository

[https://github.com/nandinivetcha-hub/Twiggy-Genie](https://github.com/nandinivetcha-hub/Twiggy-Genie)
