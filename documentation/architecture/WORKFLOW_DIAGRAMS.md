# Ruchi Foodline – AI Commerce & Intelligence Platform
## System & Business Workflow Diagrams

This document details the operational, algorithmic, and CI/CD workflows implemented across the Ruchi Foodline ecosystem.

---

## 1. End-to-End Customer Order, FEFO Allocation & Invoice Workflow

```mermaid
flowchart TD
    A["Shopper searches catalog or asks AI Chef"] --> B["Multi-word search OR direct AI /products/slug link"]
    B --> C["Add product to Cart & validate Coupon (RUCHI10 / WELCOME50)"]
    C --> D["POST /api/orders"]
    D --> E{"Non-expired FEFO stock sufficient?"}
    E -- "No" --> F["Reject checkout cleanly (409 / Insufficient Stock)"]
    E -- "Yes" --> G["Create Order (PAYMENT_PENDING) & create Payment Intent"]
    G --> H{"Payment Verified? (verify / HMAC webhook)"}
    H -- "Failed" --> I["Order stays PAYMENT_PENDING / retry allowed"]
    H -- "Success" --> J["Prisma Transaction: Allocate batches ORDER BY expiryDate ASC"]
    J --> K["Deduct InventoryBatch + Log StockMovement + Recompute 7 Alerts"]
    K --> L["Mark Order CONFIRMED & Issue Invoice"]
    L --> M["Generate Branded Ruchi Foodline Invoice PDF (/invoice.pdf)"]
```

---

## 2. Order Lifecycle & FEFO Batch State Machines

### Retail Order Lifecycle (`OrderStatus`)
```mermaid
stateDiagram-v2
    [*] --> PAYMENT_PENDING : Checkout submitted
    PAYMENT_PENDING --> CONFIRMED : Payment verified (MOCK or Webhook)
    PAYMENT_PENDING --> CANCELLED : Timeout or user cancellation
    CONFIRMED --> PACKED : Warehouse picks earliest-expiring FEFO batch
    PACKED --> SHIPPED : Tracking number & carrier assigned
    SHIPPED --> DELIVERED : Delivered to customer address
    DELIVERED --> [*]
```

### Inventory Batch Freshness State Machine (`BatchStatus`)
```mermaid
stateDiagram-v2
    [*] --> ACTIVE : Stock-In / Purchase Order Received
    ACTIVE --> EXPIRING_SOON : expiryDate within 30 days
    ACTIVE --> DEPLETED : quantityRemaining reaches 0
    EXPIRING_SOON --> EXPIRED : expiryDate <= today
    EXPIRED --> [*] : Automatically quarantined from FEFO allocation
    DEPLETED --> [*]
```

---

## 3. Multi-Word Search & Hybrid AI Culinary RAG Workflow

```mermaid
flowchart LR
    Q["User Query\n(e.g. 'biryani masala' or 'Dum Biryani recipe & haldi link')"] --> Split{"Channel"}

    Split -- "Catalog Search\n(Navbar / /search)" --> Tok["Tokenize multi-word query\n(AND across tokens)"]
    Tok --> Fields["Match case-insensitively across:\nname, slug, shortDescription,\ndescription, sku, category.name"]
    Fields --> Res["Paginated In-Stock Results\nwith Discount & Rating Badges"]

    Split -- "AI Assistant\n(/assistant)" --> Route["Public /ai/shopping-chat\nor Auth /ai/chat"]
    Route --> Load["Fetch ALL Active Products\n+ Live FEFO Stock + Primary imageUrl"]
    Load --> Engine["Python Assistant Brain"]
    Engine --> KB{"Intent Classifier"}
    KB -- "Indian Recipe" --> Local["Curated _LOCAL_RECIPES\n+ Ruchi Spice Slugs"]
    KB -- "Global Dish" --> MealDB["TheMealDB API\n+ TF-IDF Catalog Ranking"]
    KB -- "Kitchen Issue" --> Tips["_match_kitchen_tip\n(Spicy, Salt, Storage, FEFO)"]
    KB -- "Product / Grocery" --> Rank["TF-IDF + Culinary Synonyms\n(haldi, elaichi, imli, jeera...)"]
    Local --> Link["_linkify_products_in_text\n+ Append /products Catalog Links"]
    MealDB --> Link
    Tips --> Link
    Rank --> Link
    Link --> UI["ChatGPT UI: Inline Product Pills,\n2-Col Shop Cards & +Cart Action"]
```

---

## 4. State & City Geo-Temporal ML Inventory Dashboard Workflow

```mermaid
flowchart LR
    PG[("PostgreSQL Tables\nWarehouses (state, city),\nInventory, InventoryBatch,\nOrders, DistributorOrders,\nStockMovements")] --> Query["GET /api/analytics/ml-inventory-dashboard\n?state=Odisha&city=Cuttack"]
    Query --> RBAC["JWT + @Roles(ADMIN, INVENTORY_MANAGER)"]
    RBAC --> Agg["Real DB Aggregator (analytics.module.ts):\n1. 30-Day Date Demand Trend\n2. Day-of-Week Pattern (Mon-Sun)\n3. Time-of-Day Buckets\n4. State/City Warehouse Sales Split\n5. Tomorrow Forecast vs Live Stock"]
    Agg --> Bridge["FastAPI ML Inference Status Check\n(:8000/inventory-intelligence)"]
    Bridge --> Dash["Admin UI (/ml-inventory)\nRecharts Line/Bar Graphs,\nReplenishment Alerts & Health Table"]
```

---

## 5. Auth Verification (MX Email + OTP) & CI/CD Workflow

```mermaid
flowchart TB
    subgraph Auth["Hardened Registration Flow"]
        R1["Enter Email & Password"] --> R2["POST /api/auth/send-verification-otp\nCheck MX DNS Records + Dispatch OTP"]
        R2 --> R3["POST /api/auth/register\nVerify OTP + Password Strength + Bcrypt"]
        R3 --> R4["Issue Access JWT (15m) + Rotating Refresh Token"]
    end

    subgraph CICD["GitHub Actions CI (.github/workflows/ci.yml)"]
        C1["Job 1: backend-and-web\nPostgres 16 -> Prisma Migrate -> Seed -> Build All -> Jest"]
        C2["Job 2: ai-engine\nPython 3.11 -> Requirements -> unittest (5 suites)"]
        C3["Job 3: flutter-mobile\nFlutter 3.32.8 -> pub get -> flutter test"]
    end
```
