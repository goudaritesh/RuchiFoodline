# Ruchi Foodline – AI Commerce & Intelligence Platform
## Unified Modeling Language (UML) Diagrams

This document provides the **UML Component**, **Use Case**, **Domain & Service Class**, and **Interaction Sequence** diagrams matching the live codebase in `apps/*`, `backend/nestjs-api`, `ai-engine`, and `database/prisma/schema.prisma`.

---

## 1. UML Component & Deployment Architecture

```mermaid
flowchart TB
    subgraph ClientTier["Presentation Tier (Clients)"]
        CW["Customer Web\nNext.js 15 (:3000)"]
        AD["Admin & FEFO BI Console\nReact + Vite (:3001)"]
        DD["Distributor B2B Portal\nReact + Vite (:3002)"]
        CM["Customer Mobile\nFlutter + Riverpod"]
    end

    subgraph ApiTier["Application & API Tier"]
        NG["NestJS Modular Monolith (:4000)\nAuth, Catalog, Cart, Orders, Payments,\nInventory, Distributors, Analytics, AI Proxy"]
        PY["FastAPI AI & ML Engine (:8000)\nTfidf RAG Assistant, Scikit-learn Trainer,\nInventory Intelligence, PDF/CSV Reports"]
    end

    subgraph DataAndExt["Persistence & External Integrations"]
        PG[("PostgreSQL 16 / PGlite (:5432)\nPrisma ORM Schema")]
        RD[("Redis / LRU Cache")]
        FS[("Local / MinIO Uploads\nCatalog Images & Invoices")]
        MDB["TheMealDB Open Recipe API\n(Global Dish Fallback)"]
        GW["Payment Gateway Abstraction\n(MOCK / Cashfree Sandbox HMAC)"]
    end

    CW -->|"REST JSON + JWT"| NG
    AD -->|"REST JSON + RBAC JWT"| NG
    DD -->|"REST JSON + B2B JWT"| NG
    CM -->|"Dio HTTP + JWT"| NG

    NG -->|"Prisma Transactions"| PG
    NG -->|"TTL Caching & Metrics"| RD
    NG -->|"Multipart Media & PDF"| FS
    NG -->|"Internal HTTP Bridge"| PY
    NG -->|"HMAC Webhook / Verify"| GW
    PY -->|"Read-Only Analytics / Catalog"| PG
    PY -->|"HTTP Async Recipe Lookup"| MDB
```

---

## 2. UML Use Case Diagram (Actors & Capabilities)

```mermaid
flowchart LR
    Guest["Actor: Guest Shopper"]
    Cust["Actor: Authenticated Customer"]
    Admin["Actor: Platform Admin"]
    InvMgr["Actor: Inventory Manager"]
    Dist["Actor: Approved Distributor"]

    subgraph Storefront["Storefront & AI Culinary Experience"]
        UC1(["Browse & Multi-Word Search Catalog"])
        UC2(["Ask Guest AI Culinary & Recipe Chat"])
        UC3(["OTP Registration & Rotating JWT Auth"])
        UC4(["Cart, Wishlist, Coupons & Checkout"])
        UC5(["Pay Online & Download Ruchi PDF Invoice"])
    end

    subgraph WarehouseAndBI["Warehouse, FEFO & ML Intelligence"]
        UC6(["Manage Warehouses, Stock-In/Out & Transfers"])
        UC7(["Inspect 7-Type Alerts & Batch Expiry (FEFO)"])
        UC8(["Explore State/City Date-Day-Time ML Dashboard"])
        UC9(["Train Sales Models & Export PDF/CSV Reports"])
    end

    subgraph B2B["Distributor Wholesale Portal"]
        UC10(["View Territory Pricing & MOQ Catalog"])
        UC11(["Submit Bulk Orders & Track Credit Balance"])
    end

    Guest --> UC1
    Guest --> UC2
    Guest --> UC3

    Cust --> UC1
    Cust --> UC2
    Cust --> UC4
    Cust --> UC5

    InvMgr --> UC6
    InvMgr --> UC7
    InvMgr --> UC8

    Admin --> UC6
    Admin --> UC7
    Admin --> UC8
    Admin --> UC9

    Dist --> UC10
    Dist --> UC11
    Dist --> UC5
```

---

## 3. UML Class Diagram (Core Domain Models & Backend Services)

```mermaid
classDiagram
    class User {
        +UUID id
        +String email
        +String fullName
        +RoleName primaryRole
        +Boolean isActive
    }

    class Product {
        +UUID id
        +String sku
        +String slug
        +String name
        +String unitLabel
        +Decimal basePrice
        +Decimal mrp
        +Boolean isPerishable
    }

    class Warehouse {
        +UUID id
        +String code
        +String name
        +String city
        +String state
    }

    class Inventory {
        +UUID id
        +Int quantityOnHand
        +Int reservedQuantity
        +Int reorderLevel
    }

    class InventoryBatch {
        +UUID id
        +String batchNumber
        +Int quantityRemaining
        +Date expiryDate
        +BatchStatus status
    }

    class Order {
        +UUID id
        +String orderNumber
        +OrderStatus status
        +PaymentStatus paymentStatus
        +Decimal totalAmount
        +DataSourceLabel dataSource
    }

    class Payment {
        +UUID id
        +PaymentProvider provider
        +PaymentStatus status
        +Decimal amount
        +String idempotencyKey
    }

    class Invoice {
        +UUID id
        +String invoiceNumber
        +Decimal totalAmount
        +DateTime issuedAt
    }

    class DistributorProfile {
        +UUID id
        +String companyName
        +String gstNumber
        +DistributorApprovalStatus approvalStatus
        +Decimal creditLimit
        +Decimal outstandingBalance
    }

    class OrdersService {
        +createOrder(userId, dto)
        +getOrderInvoicePdf(orderId, user)
        +updateStatus(orderId, status)
    }

    class PaymentsService {
        +createPayment(userId, dto)
        +verifyPayment(userId, dto)
        +handleWebhook(rawBody, signature)
    }

    class AiProxyService {
        +chat(user, body)
        +getRecommendations(body)
        +getInventoryInsights(...)
    }

    User "1" --> "*" Order : places
    User "1" --> "0..1" DistributorProfile : owns
    Product "1" --> "*" Inventory : stocked_in
    Warehouse "1" --> "*" Inventory : houses
    Inventory "1" --> "*" InventoryBatch : tracks_batches
    Order "1" --> "*" Payment : settled_by
    Order "1" --> "0..1" Invoice : billed_as
    PaymentsService ..> OrdersService : confirms & deducts FEFO
    OrdersService ..> Invoice : renders branded PDFKit
    AiProxyService ..> Product : streams liveCatalog + imageUrl
```

---

## 4. UML Sequence Diagram A: Checkout, Payment Verification & FEFO Deduction

```mermaid
sequenceDiagram
    autonumber
    actor C as Customer (:3000)
    participant API as NestJS Orders & Payments (:4000)
    participant PG as PostgreSQL (Prisma Transaction)
    participant GW as Payment Provider (MOCK / Cashfree)

    C->>API: POST /api/orders (items, addressId, couponCode)
    API->>PG: Verify non-expired FEFO batches & compute totals
    PG-->>API: Order created (status=PAYMENT_PENDING, orderNumber)
    API-->>C: 201 Created { orderId, totalAmount }

    C->>API: POST /api/payments/create (orderId, provider, method)
    API->>GW: Create payment intent (with idempotencyKey)
    GW-->>API: providerOrderId
    API-->>C: Payment session details

    C->>API: POST /api/payments/verify (orderId, idempotencyKey)
    API->>PG: BEGIN $transaction
    API->>PG: Lock & allocate active InventoryBatch ORDER BY expiryDate ASC
    API->>PG: Decrement Inventory.quantityOnHand & insert StockMovement(ORDER_DEDUCTION)
    API->>PG: Update Order(status=CONFIRMED, paymentStatus=SUCCESS) & create Invoice
    PG-->>API: COMMIT
    API-->>C: Verified Payment + Confirmed Order

    C->>API: GET /api/orders/:id/invoice.pdf
    API-->>C: Stream Branded Ruchi Foodline Invoice PDF (application/pdf)
```

---

## 5. UML Sequence Diagram B: ChatGPT-Style Culinary AI & Direct Product-Link RAG

```mermaid
sequenceDiagram
    autonumber
    actor U as Guest or Signed-in User (:3000/assistant)
    participant API as NestJS AiProxyModule (:4000)
    participant PG as PostgreSQL Catalog
    participant PY as FastAPI Assistant (:8000)
    participant EXT as TheMealDB API (Optional Global Dish)

    U->>API: POST /api/ai/shopping-chat (or /api/ai/chat)
    API->>PG: Load all active Products + Category + Inventory + Primary Images
    PG-->>API: liveCatalog (slug, url, imageUrl, basePrice, availableStock)
    API->>PY: POST /assistant/chat { question, context_mode="CUSTOMER_SHOPPING", live_catalog }

    alt Local Indian Recipe Match
        PY->>PY: Match _LOCAL_RECIPES & mapped ruchi_slugs
    else Global Dish Recipe Query
        PY->>EXT: GET search.php?s=<dish_name>
        EXT-->>PY: Ingredients + Instructions
        PY->>PY: Rank catalog via TF-IDF + Hindi culinary synonyms (_rank_catalog)
    else Kitchen Troubleshooting / Direct Product Query
        PY->>PY: Match _match_kitchen_tip(q) & rank matching Ruchi products
    end

    PY->>PY: _linkify_products_in_text() converts mentions into /products/<slug> pills
    PY-->>API: { answer, data_sources, recommended_products, recipe }
    API->>API: Enrich recommended_products with liveCatalog imageUrl & store URLs
    API-->>U: Render Markdown + Inline Product Chips + Quick-Add Product Cards
```
