# Ruchi Foodline – AI Commerce & Intelligence Platform
## System Architecture Document

> **Portfolio & Provenance Notice:** This is an independent portfolio project designed to demonstrate an integrated commerce, warehouse inventory, B2B distributor, and AI business intelligence platform for a food & grocery business. It is **not** Ruchi Foodline's internal production software. Any analytics derived from `K_class_sales_clean.csv` (`SAMPLE_SALES_DATASET`) or `Grocery_Inventory_and_Sales_Dataset.csv` (`SAMPLE_INVENTORY_DATASET`) represent external, unverified sample datasets and are explicitly isolated from live transactional demo data (`REAL_AUTHORIZED_DATA`).

---

## 1. High-Level Architecture Overview

The platform follows a **modular monorepo architecture** centered around a shared **PostgreSQL** source of truth, a **NestJS** modular monolithic REST API, a **Python FastAPI** AI/ML analytics engine, three **React/Next.js** web applications, and a **Flutter** customer mobile application.

```mermaid
flowchart TB
    subgraph Clients["Client Applications"]
        CW["Customer Web (Next.js 15)"]
        CM["Customer Mobile (Flutter / Riverpod)"]
        AD["Admin & Inventory Dashboard (React + Vite)"]
        DD["Distributor Portal (React + Vite)"]
    end

    subgraph Core["Backend & Intelligence Services"]
        API["NestJS Modular Monolith API (:4000)"]
        AI["FastAPI AI & ML Engine (:8000)"]
        PAY["Payment Gateway Abstraction (Mock / Cashfree Sandbox)"]
    end

    subgraph Data["Data & Infrastructure"]
        PG[("PostgreSQL 16 (Prisma ORM)")]
        RD[("Redis 7 (Cache / Queues)")]
        S3[("S3 / MinIO Object Storage")]
        FCM["Firebase Cloud Messaging"]
    end

    CW -->|REST + JWT| API
    CM -->|REST + JWT| API
    AD -->|REST + JWT| API
    DD -->|REST + JWT| API

    API -->|Prisma Client| PG
    API -->|Cache & Jobs| RD
    API -->|Presigned / Uploads| S3
    API -->|Push Alerts| FCM
    API -->|Payment Orders & Webhooks| PAY
    API -->|HTTP Internal Bridge| AI
    AI -->|Parameterized Read Queries| PG
    AI -->|Joblib Models| S3
```

---

## 2. Monorepo Layout

| Path | Purpose | Tech Stack |
|---|---|---|
| `apps/customer-web` | Consumer storefront (17 pages) | Next.js, TypeScript, Tailwind CSS, TanStack Query, RHF + Zod |
| `apps/admin-dashboard` | Admin BI & Inventory Manager workspaces | React, Vite, TypeScript, Tailwind CSS, Recharts, TanStack Query |
| `apps/distributor-dashboard` | B2B wholesale distributor portal | React, Vite, TypeScript, Tailwind CSS, Recharts, TanStack Query |
| `apps/customer-mobile` | Consumer iOS/Android mobile app | Flutter, Dart, Riverpod, Dio, FCM |
| `backend/nestjs-api` | Core transactional REST API + Swagger | NestJS, TypeScript, Prisma ORM, JWT, RBAC |
| `ai-engine` | ML training, inventory intelligence, RAG assistant, PDF/CSV reports | Python 3.11, FastAPI, Pandas, Scikit-learn, Joblib |
| `database` | Normalized PostgreSQL schema, SQL migrations, seeders | Prisma, PostgreSQL |
| `datasets` | Immutable raw CSVs, cleaned processed outputs, sample templates | CSV, JSON transformation logs |
| `infrastructure` | Dockerfiles, Nginx/deployment guides, CI/CD workflows | Docker, Docker Compose, GitHub Actions |
| `documentation` | Architecture, ER diagram, API docs, user guides | Markdown, Mermaid |

---

## 3. Core Backend Modules (`backend/nestjs-api`)

Designed as a **modular monolith** with strict module boundaries so any domain can be extracted to a standalone service later:

1. **Auth & RBAC Module**: JWT access + rotating refresh tokens, bcrypt password hashing, role + granular permission guards (`CUSTOMER`, `ADMIN`, `INVENTORY_MANAGER`, `DISTRIBUTOR`), address management.
2. **Catalog & Products Module**: Categories, products, variants, images, attributes, customer reviews, search/filter/sort/pagination.
3. **Inventory & Warehouse Module**: Multi-warehouse stock, batch-level tracking (`inventory_batches`), **FEFO (First Expired, First Out)** allocation, stock-in/out/adjustments/transfers, damaged stock, suppliers, purchase orders, goods receiving, automated 7-type alert engine (`LOW_STOCK`, `OUT_OF_STOCK`, `EXPIRING_SOON`, `EXPIRED`, `OVERSTOCK`, `SLOW_MOVING`, `HIGH_TURNOVER`), audit trail (`stock_movements`).
4. **E-Commerce & Orders Module**: Cart, wishlist, coupon validation, delivery fee calculation, **transactional checkout** (non-expired stock check + FEFO batch deduction + stock movement logging inside `prisma.$transaction`), order status lifecycle, shipment tracking, invoice generation.
5. **Payments Module**: Provider-agnostic `PaymentGatewayService` supporting `MOCK` (deterministic local test mode) and `CASHFREE_SANDBOX` (HMAC-SHA256 webhook signature verification, idempotency keys, duplicate-payment prevention). Order status moves to `CONFIRMED` only after verified `SUCCESS` payment.
6. **Distributor B2B Module**: Registration, admin verification/approval workflow, territory & warehouse assignment, distributor-specific wholesale pricing (`distributor_pricing`), MOQ enforcement, bulk orders, invoices, payments, outstanding balance tracking.
7. **Analytics & Datasets Module**: Data source registry (`SAMPLE_SALES_DATASET`, `SAMPLE_INVENTORY_DATASET`, `REAL_AUTHORIZED_DATA`), strict isolation between sample datasets and live commerce tables, admin CSV upload/validation proxy to AI Engine.
8. **AI Proxy & Notifications Module**: Authenticated bridge to FastAPI `ai-engine`, audit logging, in-app + FCM notification dispatch.

---

## 4. Data Isolation & Provenance Guarantees

- **Strict Dataset Separation**: `K_class_sales_clean.csv` (`imported_sales_records`) and `Grocery_Inventory_and_Sales_Dataset.csv` (`imported_inventory_records`) have incompatible schemas and keys. They are **never automatically joined**.
- **Source Tagging**: Every dataset record and analytics response carries `dataSourceType`:
  - `SAMPLE_SALES_DATASET`
  - `SAMPLE_INVENTORY_DATASET`
  - `REAL_AUTHORIZED_DATA`
- **No Fabricated Performance**: All dashboard KPI cards and charts display explicit source badges so sample numbers are never confused with real company revenue.

---

## 5. Security & Reliability Controls

- Backend-enforced RBAC on every sensitive endpoint (`@Roles()`, `@Permissions()`, ownership checks so customers only view their own orders/addresses/payments).
- Helmet security headers, strict CORS allowlists, global rate limiting (`@nestjs/throttler`), DTO validation (`ValidationPipe` with `whitelist: true, forbidNonWhitelisted: true`).
- Parameterized queries via Prisma ORM (and parameterized read-only query templates in FastAPI AI Assistant — **never** arbitrary LLM-generated SQL).
- Secrets stay strictly server-side; payment secrets and JWT secrets are never shipped to Next.js client bundles, Vite bundles, or Flutter.

---

## 6. Related Technical Diagrams

- [UML Diagrams (Component, Use Case, Class & Sequence)](./UML_DIAGRAMS.md)
- [Workflow Diagrams (FEFO Checkout, AI RAG, Geo-Temporal ML & CI/CD)](./WORKFLOW_DIAGRAMS.md)
- [Database ER Diagram](../database/ER_DIAGRAM.md)
- [REST API Reference](../api/API_REFERENCE.md)
