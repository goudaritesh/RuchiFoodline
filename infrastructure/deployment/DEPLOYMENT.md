# Deployment Guide

## 1. Docker Compose Deployment (Recommended)
1. Copy `.env.example` to `.env` and update secrets (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CASHFREE_WEBHOOK_SECRET`, `POSTGRES_PASSWORD`).
2. Start all services (`postgres`, `redis`, `minio`, `ai-engine`, `nestjs-api`, `customer-web`, `admin-dashboard`, `distributor-dashboard`):
   ```bash
   docker compose up --build -d
   ```
3. Run database seed inside the API or host:
   ```bash
   npx prisma migrate deploy --schema=database/prisma/schema.prisma
   npm --workspace=database run seed
   ```

## 2. Vercel + Neon + Firebase Cloud Deployment
Each monorepo service is deployed as a separate Vercel project connected to `main`:

| Vercel Project | Root Directory | Live Production URL |
|---|---|---|
| `ruchi-foodline-web` | `apps/customer-web` | https://ruchi-foodline-web.vercel.app |
| `ruchi-foodline-admin` | `apps/admin-dashboard` | https://ruchi-foodline-admin.vercel.app |
| `ruchi-foodline-distributor` | `apps/distributor-dashboard` | https://ruchi-foodline-distributor.vercel.app |
| `ruchi-foodline-api` | `backend/nestjs-api` | https://ruchi-foodline-api.vercel.app ([Swagger](https://ruchi-foodline-api.vercel.app/api/docs/)) |
| `ruchi-foodline-ai` | `ai-engine` | https://ruchi-foodline-ai.vercel.app ([Swagger](https://ruchi-foodline-ai.vercel.app/docs)) |

- **PostgreSQL:** Neon Serverless PostgreSQL (`DATABASE_URL` configured on `ruchi-foodline-api` with `pgbouncer=true`).
- **Auth & Realtime Profile Store:** Firebase Authentication (Email/Password) & Cloud Firestore (`ruchifoofline`).

## 3. Production Payment & LLM Configuration
- **Cashfree Sandbox**: Set `PAYMENT_PROVIDER=cashfree_sandbox`, `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, and `CASHFREE_WEBHOOK_SECRET` in `.env` (server-side only).
- **LLM Provider**: Set `AI_LLM_PROVIDER=openai`, `AI_LLM_API_KEY`, and `AI_LLM_MODEL` in `.env`. Without external keys, the AI Engine uses its deterministic parameterized RAG synthesizer.
