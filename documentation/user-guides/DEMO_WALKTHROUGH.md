# End-to-End Portfolio Demonstration Guide

## Live Production URLs (Vercel)
- **Customer Storefront:** https://ruchi-foodline-web.vercel.app ([Products](https://ruchi-foodline-web.vercel.app/products) · [AI Assistant](https://ruchi-foodline-web.vercel.app/assistant))
- **Admin BI & Inventory Console:** https://ruchi-foodline-admin.vercel.app
- **Distributor B2B Portal:** https://ruchi-foodline-distributor.vercel.app
- **NestJS API & Swagger Docs:** https://ruchi-foodline-api.vercel.app/api/docs/
- **FastAPI AI Engine & Swagger Docs:** https://ruchi-foodline-ai.vercel.app/docs

## Demo Credentials (Seeded)
| Role | Email | Password | Portal |
|---|---|---|---|
| Customer | `customer@ruchifoodline.demo` | `Customer@1234` | [Customer Web](https://ruchi-foodline-web.vercel.app) (`:3000`) & Flutter App |
| Admin | `admin@ruchifoodline.demo` | `Admin@1234` | [Admin BI Dashboard](https://ruchi-foodline-admin.vercel.app) (`:3001`) |
| Inventory Manager | `inventory@ruchifoodline.demo` | `Inventory@1234` | [Inventory & Warehouse Layout](https://ruchi-foodline-admin.vercel.app) (`:3001`) |
| Approved Distributor | `distributor@ruchifoodline.demo` | `Distributor@1234` | [Distributor Portal](https://ruchi-foodline-distributor.vercel.app) (`:3002`) |
| Pending Distributor | `pending.dist@ruchifoodline.demo` | `Distributor@1234` | Pending Approval Demo (`:3002`) |

## Step-by-Step Live Walkthrough
1. **Customer Shopping & FEFO Checkout**: Sign in at `http://localhost:3000/login` -> browse spices/pasta -> add to cart -> apply coupon `RUCHI10` -> checkout -> complete Mock UPI payment -> observe order `CONFIRMED`.
2. **Inventory & Warehouse Sync**: Sign in at `http://localhost:3001` as Inventory Manager (`inventory@ruchifoodline.demo`) -> see stock deducted from the earliest-expiring active batch (`FEFO`), check **Alerts** (`LOW_STOCK` on Kashmiri Chilli & Royal Garam Masala, `EXPIRED` quarantined batch on Turmeric, `EXPIRING_SOON` on Vermicelli).
3. **Admin BI & Sample Datasets**: Sign in at `http://localhost:3001` as Admin (`admin@ruchifoodline.demo`) -> inspect Live KPIs (`REAL_AUTHORIZED_DATA`), **Sample Sales BI** (`SAMPLE_SALES_DATASET` — 8,523 records), **ML Sales Prediction** (`RandomForestRegressor` MAE/RMSE/R² & feature importance), **AI Business Assistant**, and download **PDF/CSV Reports**.
4. **Distributor Wholesale Order**: Sign in at `http://localhost:3002` as `distributor@ruchifoodline.demo` -> browse custom wholesale pricing -> place bulk order (>= MOQ) -> download invoice -> record NEFT payment.
