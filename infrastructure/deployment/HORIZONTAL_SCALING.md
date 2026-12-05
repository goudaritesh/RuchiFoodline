# Horizontal Scaling, Load Balancing & Caching Guide

## Architecture
- **Edge Load Balancer**: `infrastructure/nginx/nginx.conf` balances traffic across horizontally scaled `nestjs-api` replicas using `least_conn` and enforces edge rate limits (`limit_req_zone`) plus gzip compression.
- **Stateless API Replicas**: Each `nestjs-api` instance exposes its `INSTANCE_ID` (`X-Instance-Id` response header and `/api/health`) while sharing:
  - **PostgreSQL** (`orders`, `inventory_batches`, `refresh_tokens`, `audit_logs`)
  - **Redis** (`CacheService` catalog cache & genuine email verification OTP state across replicas)

## Scale Locally with Docker Compose
```bash
docker compose up --build --scale nestjs-api=3 -d
```
Requests to `http://localhost/api/health` are distributed across the 3 `nestjs-api` instances via NGINX on port `80`.
