# Ruchi Foodline – AI Commerce & Intelligence Platform
## Database Entity-Relationship (ER) Diagram & Schema Design

All tables use **UUID primary keys**, **created_at / updated_at** timestamps, **foreign key constraints**, **unique constraints**, **B-tree indexes**, and **Decimal(12,2) / Decimal(12,4)** for monetary and quantity values (no floating-point arithmetic for financial totals).

---

## 1. Authentication & RBAC

```mermaid
erDiagram
    users ||--o{ user_roles : has
    roles ||--o{ user_roles : assigned
    roles ||--o{ role_permissions : grants
    permissions ||--o{ role_permissions : mapped
    users ||--o{ addresses : owns
    users ||--o{ refresh_tokens : holds

    users {
        uuid id PK
        string email UK
        string password_hash
        string full_name
        string phone
        string primary_role
        boolean is_active
        timestamp created_at
    }
    roles {
        uuid id PK
        string name UK
        string description
    }
    permissions {
        uuid id PK
        string code UK
        string description
    }
    addresses {
        uuid id PK
        uuid user_id FK
        string label
        string line1
        string city
        string state
        string postal_code
        boolean is_default
    }
```

---

## 2. Products & Catalog

```mermaid
erDiagram
    categories ||--o{ categories : parent_of
    categories ||--o{ products : contains
    products ||--o{ product_variants : has
    products ||--o{ product_images : displays
    products ||--o{ product_attributes : defines
    products ||--o{ product_reviews : receives
    users ||--o{ product_reviews : writes

    products {
        uuid id PK
        uuid category_id FK
        string sku UK
        string name
        string slug UK
        decimal base_price
        decimal cost_price
        boolean is_perishable
        boolean is_active
    }
    product_variants {
        uuid id PK
        uuid product_id FK
        string sku UK
        string name
        decimal weight_grams
        decimal price
    }
```

---

## 3. Inventory, Warehouses & Suppliers (FEFO Enabled)

```mermaid
erDiagram
    warehouses ||--o{ inventory : stores
    products ||--o{ inventory : tracked_in
    inventory ||--o{ inventory_batches : split_into
    inventory ||--o{ stock_movements : logs
    warehouses ||--o{ stock_transfers : from_warehouse
    warehouses ||--o{ stock_transfers : to_warehouse
    stock_transfers ||--o{ stock_transfer_items : contains
    suppliers ||--o{ purchase_orders : fulfills
    warehouses ||--o{ purchase_orders : receives
    purchase_orders ||--o{ purchase_order_items : lists

    inventory {
        uuid id PK
        uuid warehouse_id FK
        uuid product_id FK
        uuid variant_id FK
        int quantity_on_hand
        int reserved_quantity
        int damaged_quantity
        int reorder_level
        int reorder_quantity
        int max_stock_level
    }
    inventory_batches {
        uuid id PK
        uuid inventory_id FK
        string batch_number
        int quantity_remaining
        date manufactured_date
        date expiry_date
        decimal unit_cost
        string status
    }
```

---

## 4. E-Commerce, Orders, Payments & Invoices

```mermaid
erDiagram
    users ||--o| carts : owns
    carts ||--o{ cart_items : holds
    users ||--o| wishlists : owns
    wishlists ||--o{ wishlist_items : holds
    users ||--o{ orders : places
    coupons ||--o{ orders : applied_to
    orders ||--o{ order_items : contains
    orders ||--o{ payments : settled_by
    orders ||--o| shipments : shipped_via
    orders ||--o| invoices : billed_as

    orders {
        uuid id PK
        string order_number UK
        uuid user_id FK
        string status
        string payment_status
        decimal subtotal
        decimal discount_amount
        decimal delivery_charge
        decimal tax_amount
        decimal total_amount
        string data_source
    }
    payments {
        uuid id PK
        uuid order_id FK
        string provider
        string method
        string status
        decimal amount
        string idempotency_key UK
        string provider_order_id
        string provider_payment_id
    }
```

---

## 5. Distributor B2B Portal

```mermaid
erDiagram
    users ||--o| distributor_profiles : extends
    distributor_territories ||--o{ distributor_profiles : covers
    distributor_profiles ||--o{ distributor_warehouses : assigned
    warehouses ||--o{ distributor_warehouses : serves
    distributor_profiles ||--o{ distributor_pricing : custom_price
    products ||--o{ distributor_pricing : priced_for
    distributor_profiles ||--o{ distributor_orders : submits
    distributor_orders ||--o{ distributor_order_items : contains
    distributor_profiles ||--o{ distributor_payments : pays
```

---

## 6. AI, Analytics & Isolated Imported Datasets

```mermaid
erDiagram
    data_sources ||--o{ dataset_imports : tracks
    data_sources ||--o{ imported_sales_records : owns
    data_sources ||--o{ imported_inventory_records : owns
    data_sources ||--o{ sales_analytics : aggregates
    ai_conversations ||--o{ ai_messages : logs
    users ||--o{ ai_conversations : initiates
    users ||--o{ ai_reports : generates
    products ||--o{ demand_forecasts : forecasts
    products ||--o{ inventory_predictions : alerts
    products ||--o{ recommendations : suggests

    data_sources {
        uuid id PK
        string source_label UK
        string source_name
        string file_name
        string source_type
        int record_count
        string import_status
        string data_quality_status
    }
    ai_model_runs {
        uuid id PK
        string model_name
        string target_variable
        decimal mae
        decimal rmse
        decimal r2_score
        boolean is_best_model
        timestamp trained_at
    }
    imported_sales_records {
        uuid id PK
        uuid data_source_id FK
        string item_identifier
        decimal item_weight
        string item_fat_content
        decimal item_visibility
        string item_type
        decimal item_mrp
        string outlet_identifier
        int outlet_establishment_year
        string outlet_size
        string outlet_location_type
        string outlet_type
        decimal item_outlet_sales
        decimal profit
    }
    imported_inventory_records {
        uuid id PK
        uuid data_source_id FK
        string product_id
        string product_name
        string category
        string supplier_id
        string supplier_name
        int stock_quantity
        int reorder_level
        int reorder_quantity
        decimal unit_price
        date date_received
        date last_order_date
        date expiration_date
        string warehouse_location
        int sales_volume
        int inventory_turnover_rate
        string status
    }
```

---

## 7. Complete Prisma Schema Coverage Summary

All domains defined in [schema.prisma](../../database/prisma/schema.prisma) are organized across 6 bounded modules:

| Domain | Models | Key Capabilities |
|---|---|---|
| **Identity & RBAC** | `User`, `Role`, `Permission`, `UserRole`, `RolePermission`, `Address`, `RefreshToken`, `Notification`, `AuditLog` | Multi-role access control (`CUSTOMER`, `ADMIN`, `INVENTORY_MANAGER`, `DISTRIBUTOR`), rotating JWT sessions, audit trail |
| **Product Catalog** | `Category`, `Product`, `ProductVariant`, `ProductImage`, `ProductAttribute`, `ProductReview` | Multi-level categories, pack variants, primary image CDN/uploads, verified reviews |
| **FEFO Warehouse & Supply** | `Warehouse`, `Inventory`, `InventoryBatch`, `StockMovement`, `StockTransfer`, `StockTransferItem`, `Supplier`, `PurchaseOrder`, `PurchaseOrderItem`, `InventoryAlert` | State/city warehouse tracking, batch expiry (`FEFO`), stock movements ledger, 7 alert types |
| **Retail E-Commerce** | `Cart`, `CartItem`, `Wishlist`, `WishlistItem`, `Coupon`, `Order`, `OrderItem`, `Payment`, `Shipment`, `Invoice` | Atomic `$transaction` checkout, idempotent payments, branded invoice records |
| **Distributor B2B** | `DistributorTerritory`, `DistributorProfile`, `DistributorWarehouse`, `DistributorPricing`, `DistributorOrder`, `DistributorOrderItem`, `DistributorPayment` | Territory assignment, GST/credit limit, custom wholesale tiers, MOQ validation |
| **AI & Data Provenance** | `DataSource`, `DatasetImport`, `SalesAnalytic`, `DemandForecast`, `InventoryPrediction`, `Recommendation`, `AiConversation`, `AiMessage`, `AiReport`, `AiModelRun`, `ImportedSalesRecord`, `ImportedInventoryRecord` | Strict isolation between `REAL_AUTHORIZED_DATA` and external `SAMPLE_*` datasets |
