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

## 2. Production Payment & LLM Configuration
- **Cashfree Sandbox**: Set `PAYMENT_PROVIDER=cashfree_sandbox`, `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, and `CASHFREE_WEBHOOK_SECRET` in `.env` (server-side only).
- **LLM Provider**: Set `AI_LLM_PROVIDER=openai`, `AI_LLM_API_KEY`, and `AI_LLM_MODEL` in `.env`. Without external keys, the AI Engine uses its deterministic parameterized RAG synthesizer.
