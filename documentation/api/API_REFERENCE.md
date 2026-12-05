# REST API Reference

Interactive OpenAPI / Swagger UI is served at **`http://localhost:4000/api/docs`** when `backend/nestjs-api` is running.

---

## System & Catalog Media
- `GET /api/health` — Database connectivity check, horizontal-scaling instance header, and cache metrics
- `GET /api/catalog-image/:slug` — Resolve catalog product imagery

## Authentication, OTP Verification & Users (`/api/auth`, `/api/users`)
- `POST /api/auth/send-verification-otp` — Validate email MX domain & send verification OTP
- `POST /api/auth/register` — Verified OTP + strong password customer registration (`CUSTOMER` role)
- `POST /api/auth/login` — Email/password login -> returns `accessToken` + rotating `refreshToken`
- `POST /api/auth/refresh` — Rotate refresh token
- `POST /api/auth/logout` — Revoke refresh token
- `GET /api/auth/me` — Authenticated user profile, roles & permissions
- `GET / POST / DELETE /api/auth/addresses` — Manage customer delivery addresses
- `GET /api/users`, `PATCH /api/users/:id/role` — Admin RBAC user role management

## Products, Multi-Word Search & Categories (`/api/products`, `/api/categories`)
- `GET /api/products` — Multi-word `AND` search across `name`, `slug`, `shortDescription`, `description`, `sku`, and `category.name`, plus price range, stock filter, sorting & pagination
- `GET /api/products/:id` — Product detail by UUID or slug with FEFO non-expired stock count
- `POST / PUT / DELETE /api/products`, `POST /api/categories` — Admin catalog management
- `POST /api/products/:id/reviews` — Verified-purchase-aware product review

## Cart, Wishlist & Coupons (`/api/cart`, `/api/wishlist`, `/api/coupons`)
- `GET /api/cart`, `POST /api/cart/items`, `PUT /api/cart/items/:id`, `DELETE /api/cart/items/:id`
- `GET /api/wishlist`, `POST /api/wishlist/toggle`
- `POST /api/coupons/validate` — Validate codes (`RUCHI10`, `WELCOME50`)

## Orders, Branded PDF Invoices & Payments (`/api/orders`, `/api/payments`)
- `POST /api/orders` — Transactional order creation with non-expired FEFO stock verification
- `GET /api/orders`, `GET /api/orders/:id`, `PATCH /api/orders/:id/status`
- `GET /api/orders/:id/invoice.pdf` — Stream branded **Ruchi Foodline Invoice PDF** (`application/pdf`)
- `POST /api/payments/create` — Create Mock / Cashfree Sandbox payment order (idempotent)
- `POST /api/payments/verify` — Verify payment -> transactional FEFO batch deduction -> order `CONFIRMED`
- `POST /api/payments/webhook` — HMAC-SHA256 verified payment webhook

## Inventory, FEFO & Suppliers (`/api/inventory`)
- `GET / POST /api/inventory/warehouses` — Multi-state warehouse registry
- `GET /api/inventory`, `POST /api/inventory/stock-in`, `POST /api/inventory/stock-out`, `POST /api/inventory/transfer`
- `GET /api/inventory/alerts` — Automated 7-type alerts (`LOW_STOCK`, `OUT_OF_STOCK`, `EXPIRING_SOON`, `EXPIRED`, `OVERSTOCK`, `SLOW_MOVING`, `HIGH_TURNOVER`)
- `GET /api/inventory/expiry` — Batch expiry buckets (`EXPIRED`, `<=7d`, `<=15d`, `<=30d`)
- `GET /api/inventory/movements` — Full stock movement audit log
- `GET / POST /api/inventory/suppliers`, `GET / POST /api/inventory/purchase-orders`, `POST /api/inventory/purchase-orders/:id/receive`

## Distributors B2B (`/api/distributors`)
- `GET /api/distributors/territories`, `POST /api/distributors` (registration)
- `GET /api/distributors`, `PATCH /api/distributors/:id/approval`, `POST /api/distributors/:id/pricing`
- `GET /api/distributors/me/profile`, `GET /api/distributors/me/catalog`, `GET / POST /api/distributors/me/payments`
- `GET /api/distributors/:id/orders`, `POST /api/distributors/orders` (MOQ enforced)
- `GET /api/distributors/orders/:id/invoice.pdf` — Stream B2B wholesale Ruchi Foodline PDF invoice

## Analytics & AI Engine Proxy (`/api/analytics`, `/api/ai`)
- `GET /api/analytics/data-sources` — Data source provenance registry (`REAL_AUTHORIZED_DATA` vs `SAMPLE_*`)
- `GET /api/analytics/dashboard` — Live transactional KPIs (`REAL_AUTHORIZED_DATA`)
- `GET /api/analytics/ml-inventory-dashboard?state=...&city=...` — Real PostgreSQL geo-temporal (date, day, time-of-day, state & city) demand + stockout alerts for Admin / Inventory Manager
- `GET /api/analytics/sales`, `GET /api/analytics/products` — External sample sales analytics (`SAMPLE_SALES_DATASET`)
- `GET /api/analytics/inventory`, `GET /api/analytics/suppliers` — External sample inventory (`SAMPLE_INVENTORY_DATASET`)
- `POST /api/analytics/datasets/upload` — Admin CSV validation & registration
- `POST /api/ai/shopping-chat` — Public rate-limited guest culinary, recipe, kitchen-fix & direct product-link assistant
- `POST /api/ai/chat` — Authenticated customer/admin AI assistant with `AiConversation` history persistence
- `POST /api/ai/sales-prediction`, `POST /api/ai/sales-prediction/train`, `GET /api/ai/model-performance`
- `POST /api/ai/inventory-insights`, `POST /api/ai/recommendations`
- `GET /api/ai/reports/:reportType?format=csv|pdf`
