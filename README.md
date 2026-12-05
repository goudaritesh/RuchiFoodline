# Ruchi Foodline – AI Commerce & Intelligence Platform

> **Portfolio & Provenance Disclaimer:** This is an independent, full-stack portfolio project demonstrating how a modern food, spices, and grocery business can unify consumer e-commerce, **FEFO (First Expired, First Out)** warehouse operations, **B2B distributor** wholesale ordering, **Geo-Temporal ML Inventory Intelligence**, and a **ChatGPT-style Culinary & Grocery AI Assistant**. It is **not** Ruchi Foodline's actual internal software. External sample datasets (`K_class_sales_clean.csv` as `SAMPLE_SALES_DATASET` and `Grocery_Inventory_and_Sales_Dataset.csv` as `SAMPLE_INVENTORY_DATASET`) are kept strictly isolated from live transactional demo records (`REAL_AUTHORIZED_DATA`).

---

## Live Production Deployments (Vercel • Neon • Firebase)

| Service | Live URL | Quick Links |
|---|---|---|
| **Customer Storefront (`apps/customer-web`)** | https://ruchi-foodline-web.vercel.app | [Catalog](https://ruchi-foodline-web.vercel.app/products) · [AI Assistant](https://ruchi-foodline-web.vercel.app/assistant) |
| **Admin BI & Inventory Console (`apps/admin-dashboard`)** | https://ruchi-foodline-admin.vercel.app | Executive BI, FEFO Alerts & Geo-Temporal ML |
| **Distributor B2B Portal (`apps/distributor-dashboard`)** | https://ruchi-foodline-distributor.vercel.app | Wholesale Catalog, MOQ Orders & Ledger |
| **NestJS Backend API (`backend/nestjs-api`)** | https://ruchi-foodline-api.vercel.app/api/health | [Swagger UI](https://ruchi-foodline-api.vercel.app/api/docs/) |
| **FastAPI AI & ML Engine (`ai-engine`)** | https://ruchi-foodline-ai.vercel.app/health | [Swagger UI](https://ruchi-foodline-ai.vercel.app/docs) |

> **Cloud Stack:** Hosted on **Vercel** (`ruchi-foodline-web`, `ruchi-foodline-admin`, `ruchi-foodline-distributor`, `ruchi-foodline-api`, `ruchi-foodline-ai`), **Neon Serverless PostgreSQL** (Prisma ORM), and **Firebase** Auth + Cloud Firestore (`ruchifoofline`).

---

## Live Application Screenshots

### 1. Consumer Storefront & Multi-Word Smart Search (`apps/customer-web` • `:3000`)
| Storefront Home | Multi-Word Catalog Search (`/search`) |
|---|---|
| ![Ruchi Customer Storefront](documentation/screenshots/01-customer-storefront.png) | ![Multi-Word Smart Search](documentation/screenshots/02-smart-search.png) |

### 2. ChatGPT-Style Culinary, Recipe & Product-Link AI Assistant (`/assistant`)
- Instant **Quick Product Links** sidebar + recent chat threads + inline clickable product pills + shop-from-chat cards + TheMealDB external dish lookup + kitchen troubleshooting.

| ChatGPT-Style Welcome & Quick Links Sidebar | Interactive Recipe with Inline Ruchi Product Links |
|---|---|
| ![AI Culinary Assistant Welcome](documentation/screenshots/03-ai-assistant-welcome.png) | ![AI Assistant Recipe & Product Links](documentation/screenshots/04-ai-assistant-chat.png) |

### 3. Admin Executive BI & Geo-Temporal ML Inventory Dashboard (`apps/admin-dashboard` • `:3001`)
- State- and city-wise historical demand by **date, day-of-week, and time-of-day**, stockout alerts, batch expiry FEFO tracking, and Scikit-learn demand prediction.

| Admin Executive Overview | State & City ML Inventory Dashboard (`/ml-inventory`) |
|---|---|
| ![Admin Executive Overview](documentation/screenshots/05-admin-executive-overview.png) | ![ML Inventory Dashboard](documentation/screenshots/06-admin-ml-inventory-dashboard.png) |

### 4. B2B Distributor Wholesale Portal (`:3002`) & Swagger REST API (`:4000/api/docs`)
| Distributor B2B Wholesale Catalog & MOQ Orders | Interactive OpenAPI / Swagger Documentation |
|---|---|
| ![Distributor B2B Portal](documentation/screenshots/07-distributor-b2b-portal.png) | ![Swagger API Docs](documentation/screenshots/08-swagger-api-docs.png) |

---

## Ecosystem Applications

| Application / Service | Live URL / Local Port | Tech Stack | Purpose |
|---|---|---|---|
| `apps/customer-web` | [ruchi-foodline-web.vercel.app](https://ruchi-foodline-web.vercel.app) (`:3000`) | Next.js 15, TypeScript, Tailwind CSS, TanStack Query | Consumer storefront, multi-word search, cart, coupons (`RUCHI10`), checkout, invoice PDF, ChatGPT-style Culinary AI |
| `apps/admin-dashboard` | [ruchi-foodline-admin.vercel.app](https://ruchi-foodline-admin.vercel.app) (`:3001`) | React, Vite, TypeScript, Recharts, TanStack Query | Executive BI, **State/City ML Inventory Dashboard**, FEFO warehouse alerts & expiry control |
| `apps/distributor-dashboard` | [ruchi-foodline-distributor.vercel.app](https://ruchi-foodline-distributor.vercel.app) (`:3002`) | React, Vite, TypeScript, TanStack Query | B2B wholesale registration, custom pricing, MOQ bulk ordering, PDF invoices, payment ledger |
| `apps/customer-mobile` | Mobile | Flutter, Dart, Riverpod, Dio, FCM | Native Android/iOS shopping app with cart, checkout & AI assistant |
| `backend/nestjs-api` | [ruchi-foodline-api.vercel.app](https://ruchi-foodline-api.vercel.app/api/docs/) (`:4000`) | NestJS, TypeScript, Prisma ORM, PDFKit, JWT, RBAC | Modular monolithic REST API (`/api/docs`), FEFO checkout transactions, branded PDF invoices, OTP MX verification |
| `ai-engine` | [ruchi-foodline-ai.vercel.app](https://ruchi-foodline-ai.vercel.app/docs) (`:8000`) | Python 3.12, FastAPI, Scikit-learn, Pandas, Joblib | Sales regression models, inventory/expiry intelligence, TF-IDF Culinary RAG + TheMealDB lookup, PDF/CSV reports |
| `database` | Neon Postgres (`:5432` local) | PostgreSQL + Prisma ORM (`40+` models, `PGlite` dev server) | Normalized multi-domain commerce schema + isolated sample dataset tables |

---

## Architecture & Engineering Diagrams

> Full multi-section Mermaid specs live in the [`documentation/`](documentation/) directory:
> - [System Architecture](documentation/architecture/SYSTEM_ARCHITECTURE.md)
> - [Database ER Diagram (All 6 Domains)](documentation/database/ER_DIAGRAM.md)
> - [UML Diagrams (Component, Use Case, Class & Sequence)](documentation/architecture/UML_DIAGRAM.md)
> - [Workflow Diagrams (FEFO, AI RAG, Geo-Temporal ML & CI/CD)](documentation/architecture/WORKFLOW_DIAGRAMS.md)
> - [REST API Reference](documentation/api/API_REFERENCE.md)
> - [Demo Walkthrough & Credentials](documentation/user-guides/DEMO_WALKTHROUGH.md)

### System & Component Architecture
```mermaid
flowchart TB
    subgraph Clients["Client Applications"]
        CW["Customer Web\nNext.js 15 (:3000)"]
        AD["Admin & FEFO BI Console\nReact + Vite (:3001)"]
        DD["Distributor Portal\nReact + Vite (:3002)"]
        CM["Customer Mobile\nFlutter + Riverpod"]
    end

    subgraph Services["Backend & ML Services"]
        API["NestJS Modular Monolith API (:4000)"]
        AI["FastAPI AI & ML Engine (:8000)"]
        PAY["Payment Gateway Abstraction\n(MOCK / Cashfree Sandbox HMAC)"]
        MDB["TheMealDB Open Recipe API"]
    end

    subgraph Data["Persistence & Cache"]
        PG[("PostgreSQL 16 / PGlite (:5432)\nPrisma ORM")]
        RD[("Redis / LRU Cache")]
        FS[("Uploads & Branded Invoice PDFs")]
    end

    CW & AD & DD & CM -->|"REST + JWT / RBAC"| API
    API -->|"Prisma Transactions"| PG
    API -->|"Caching"| RD
    API -->|"Images & PDFKit"| FS
    API -->|"Internal Bridge"| AI
    API -->|"HMAC Verification"| PAY
    AI -->|"Read-Only Analytics / Catalog"| PG
    AI -->|"Global Recipe Fallback"| MDB
```

### Core Entity-Relationship (ER) Diagram Preview
*(See [ER_DIAGRAM.md](documentation/database/ER_DIAGRAM.md) for all 6 schema domains including RBAC, Suppliers, Distributors, and Isolated Datasets.)*

```mermaid
erDiagram
    users ||--o{ orders : places
    users ||--o| distributor_profiles : extends
    categories ||--o{ products : contains
    products ||--o{ inventory : tracked_in
    warehouses ||--o{ inventory : stores
    inventory ||--o{ inventory_batches : split_into
    orders ||--o{ order_items : contains
    orders ||--o{ payments : settled_by
    orders ||--o| invoices : billed_as
    users ||--o{ ai_conversations : initiates
    ai_conversations ||--o{ ai_messages : logs

    products {
        uuid id PK
        string sku UK
        string name
        string slug UK
        decimal base_price
        boolean is_perishable
    }
    warehouses {
        uuid id PK
        string code UK
        string name
        string city
        string state
    }
    inventory_batches {
        uuid id PK
        uuid inventory_id FK
        string batch_number
        int quantity_remaining
        date expiry_date
        string status
    }
    orders {
        uuid id PK
        string order_number UK
        string status
        string payment_status
        decimal total_amount
        string data_source
    }
```

### UML Checkout, FEFO & Invoice Sequence Diagram
*(See [UML_DIAGRAMS.md](documentation/architecture/UML_DIAGRAMS.md) for Component, Use Case, Class & AI RAG Sequence diagrams.)*

```mermaid
sequenceDiagram
    autonumber
    actor Customer
    participant API as NestJS API (:4000)
    participant DB as PostgreSQL (Prisma $transaction)
    participant GW as Payment Provider

    Customer->>API: POST /api/orders (items, coupon RUCHI10)
    API->>DB: Verify non-expired FEFO batches & reserve order
    DB-->>API: Order (PAYMENT_PENDING)
    Customer->>API: POST /api/payments/verify (idempotencyKey)
    API->>GW: Verify MOCK / Cashfree signature
    API->>DB: Deduct batches ORDER BY expiryDate ASC & log StockMovement
    API->>DB: Set Order=CONFIRMED & issue Invoice record
    DB-->>API: Commit transaction
    Customer->>API: GET /api/orders/:id/invoice.pdf
    API-->>Customer: Branded Ruchi Foodline Invoice PDF
```

### End-to-End Business & AI RAG Workflows
*(See [WORKFLOW_DIAGRAMS.md](documentation/architecture/WORKFLOW_DIAGRAMS.md) for state machines, Geo-Temporal ML analytics & CI/CD workflows.)*

```mermaid
flowchart LR
    U["Customer Query / Recipe Request"] --> Split{"Channel"}
    Split -- "Catalog Search" --> Search["Multi-word AND Search\n(name, slug, SKU, description, category)"]
    Split -- "ChatGPT Assistant" --> Cat["NestJS loads all active Ruchi Products + Images"]
    Cat --> AI["FastAPI Culinary Brain"]
    AI --> Match{"Intent"}
    Match -- "Indian Recipe" --> Local["Curated Recipes + Ruchi Slugs"]
    Match -- "Global Dish" --> Ext["TheMealDB API + TF-IDF Ranking"]
    Match -- "Kitchen Fix" --> Tip["Practical Tips + Linked Spices"]
    Local & Ext & Tip --> Link["Auto-Linkify /products/slug + Quick-Add Cart Cards"]
```

---

## Demo Credentials (Seeded)

| Role | Email | Password | Portal |
|---|---|---|---|
| Customer | `customer@ruchifoodline.demo` | `Customer@1234` | [Customer Storefront](https://ruchi-foodline-web.vercel.app) (`:3000`) & Flutter App |
| Admin | `admin@ruchifoodline.demo` | `Admin@1234` | [Admin BI Console](https://ruchi-foodline-admin.vercel.app) (`:3001`) |
| Inventory Manager | `inventory@ruchifoodline.demo` | `Inventory@1234` | [Warehouse & FEFO Operations](https://ruchi-foodline-admin.vercel.app) (`:3001`) |
| Approved Distributor | `distributor@ruchifoodline.demo` | `Distributor@1234` | [Distributor B2B Portal](https://ruchi-foodline-distributor.vercel.app) (`:3002`) |

---

## Quick Start (Local Development)

### 1. Environment & Dependencies
```bash
cp .env.example .env
npm install
pip install -r ai-engine/requirements.txt
```

### 2. Start PostgreSQL & Seed Demo Data
Using Docker:
```bash
docker compose up -d postgres redis minio
```
Or without Docker using the included embedded PostgreSQL server:
```bash
npm run dev:pg-embedded
```
Generate Prisma client, apply migrations, and seed demo catalog, FEFO batches, warehouses & sample datasets:
```bash
npm run db:generate
npm run db:migrate
npm run db:seed
```

### 3. Run All Services Together
```bash
npm run dev:all
```
Or run services individually (`dev:ai`, `dev:api`, `dev:web`, `dev:admin`, `dev:distributor`).

---

## Automated Tests

```bash
# 1. Python AI/ML, Dataset Cleaning & Report Export Tests (5 suites)
python -m unittest discover -s ai-engine/tests -v

# 2. NestJS Backend Integration Tests (RBAC, FEFO, Payments, Webhooks, B2B MOQ, PDF Invoices, Search, AI Chat)
npm run test:api

# 3. Customer Web Unit Tests & Production Build
npm run test:web
npm run build

# 4. Flutter Mobile Widget Tests
cd apps/customer-mobile && flutter test
```

---

## Full Docker Compose Stack
```bash
docker compose up --build -d
```
