import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { AppModule } from './app.module';

if (!process.env.DATABASE_URL) {
  const rootEnv = path.resolve(process.cwd(), '../../.env');
  if (fs.existsSync(rootEnv)) {
    for (const line of fs.readFileSync(rootEnv, 'utf-8').split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
    }
  }
}

/**
 * Integration tests covering RBAC, transactional FEFO order + payment workflow,
 * duplicate payment idempotency, webhook signature verification, and distributor MOQ.
 * Requires PostgreSQL running on DATABASE_URL (seeded via database/seed/seed.ts).
 */
describe('Ruchi Foodline NestJS API Integration', () => {
  let app: INestApplication;
  let customerToken: string;
  let adminToken: string;
  let invToken: string;
  let distToken: string;

  beforeAll(async () => {
    process.env.DISABLE_REDIS = 'true';
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    const login = async (email: string, password: string) => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email, password })
        .expect(201);
      return res.body.accessToken as string;
    };

    customerToken = await login('customer@ruchifoodline.demo', 'Customer@1234');
    adminToken = await login('admin@ruchifoodline.demo', 'Admin@1234');
    invToken = await login('inventory@ruchifoodline.demo', 'Inventory@1234');
    distToken = await login('distributor@ruchifoodline.demo', 'Distributor@1234');
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('GET /api/health returns connected PostgreSQL', async () => {
    const res = await request(app.getHttpServer()).get('/api/health').expect(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('connected');
  });

  it('Enforces RBAC on backend endpoints', async () => {
    // Customer cannot view admin analytics or inventory
    await request(app.getHttpServer())
      .get('/api/analytics/dashboard')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/inventory')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);

    // Inventory Manager can access inventory, cannot manage user roles
    await request(app.getHttpServer())
      .get('/api/inventory')
      .set('Authorization', `Bearer ${invToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/users')
      .set('Authorization', `Bearer ${invToken}`)
      .expect(403);

    // Admin can view users and data sources
    await request(app.getHttpServer())
      .get('/api/analytics/data-sources')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
  });

  it('Executes full e-commerce checkout -> mock payment -> FEFO stock deduction -> idempotency', async () => {
    const catalogRes = await request(app.getHttpServer()).get('/api/products?limit=5').expect(200);
    expect(catalogRes.body.items.length).toBeGreaterThan(0);
    const product = catalogRes.body.items[0];
    const stockBefore = product.availableStock;

    // Add to cart & create order
    await request(app.getHttpServer())
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: product.id, quantity: 2 })
      .expect(201);

    const orderRes = await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ couponCode: 'RUCHI10' })
      .expect(201);

    expect(orderRes.body.status).toBe('PENDING');
    const orderId = orderRes.body.id;

    // Create & verify mock payment
    const payRes = await request(app.getHttpServer())
      .post('/api/payments/create')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ orderId, method: 'UPI_SANDBOX', idempotencyKey: `test-idem-${orderId}` })
      .expect(201);

    const verifyRes = await request(app.getHttpServer())
      .post('/api/payments/verify')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ paymentId: payRes.body.id, simulateSuccess: true })
      .expect(201);

    expect(verifyRes.body.verified).toBe(true);
    expect(verifyRes.body.order.status).toBe('CONFIRMED');

    // Duplicate verify is idempotent and does NOT double deduct stock
    const dupRes = await request(app.getHttpServer())
      .post('/api/payments/verify')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ paymentId: payRes.body.id, simulateSuccess: true })
      .expect(201);
    expect(dupRes.body.alreadyProcessed).toBe(true);

    // Check stock decreased by exactly 2
    const prodAfter = await request(app.getHttpServer()).get(`/api/products/${product.id}`).expect(200);
    expect(prodAfter.body.availableStock).toBe(stockBefore - 2);
  });

  it('Verifies HMAC webhook signatures strictly', async () => {
    await request(app.getHttpServer())
      .post('/api/payments/webhook')
      .set('x-webhook-signature', 'bad-signature')
      .send({ providerOrderId: 'nonexistent', status: 'SUCCESS' })
      .expect(401);

    const secret = process.env.CASHFREE_WEBHOOK_SECRET || 'mock-webhook-secret-change-me';
    const payload = { providerOrderId: 'nonexistent', status: 'SUCCESS' };
    const sig = crypto.createHmac('sha256', secret).update(JSON.stringify(payload)).digest('base64');

    // Valid signature passes auth check and reaches 404 lookup
    await request(app.getHttpServer())
      .post('/api/payments/webhook')
      .set('x-webhook-signature', sig)
      .send(payload)
      .expect(404);
  });

  it('Enforces distributor MOQ and places wholesale bulk order', async () => {
    const catRes = await request(app.getHttpServer())
      .get('/api/distributors/me/catalog')
      .set('Authorization', `Bearer ${distToken}`)
      .expect(200);
    const item = catRes.body[0];

    // Below MOQ rejected
    await request(app.getHttpServer())
      .post('/api/distributors/orders')
      .set('Authorization', `Bearer ${distToken}`)
      .send({ items: [{ productId: item.id, quantity: 1 }] })
      .expect(400);

    // Valid bulk order succeeds
    const bulkRes = await request(app.getHttpServer())
      .post('/api/distributors/orders')
      .set('Authorization', `Bearer ${distToken}`)
      .send({ items: [{ productId: item.id, quantity: item.minOrderQuantity }] })
      .expect(201);
    expect(bulkRes.body.orderNumber).toContain('DIST-');
  });

  it('Exposes horizontal-scaling instance header and LRU/Redis cache metrics on health & catalog calls', async () => {
    const h1 = await request(app.getHttpServer()).get('/api/health').expect(200);
    expect(h1.headers['x-instance-id']).toBeTruthy();
    expect(h1.body.instanceId).toBeTruthy();
    expect(h1.body.cache).toBeDefined();

    // First call populates cache; second call increments cache hits
    await request(app.getHttpServer()).get('/api/products?limit=6').expect(200);
    await request(app.getHttpServer()).get('/api/products?limit=6').expect(200);

    const h2 = await request(app.getHttpServer()).get('/api/health').expect(200);
    expect(h2.body.cache.hits).toBeGreaterThan(h1.body.cache.hits);
  });

  it('Enforces genuine email MX domain + OTP verification and strong password on registration', async () => {
    // Reject disposable email domain
    await request(app.getHttpServer())
      .post('/api/auth/send-verification-otp')
      .send({ email: 'throwaway@mailinator.com' })
      .expect(400);

    // Reject non-existent domain without MX records
    await request(app.getHttpServer())
      .post('/api/auth/send-verification-otp')
      .send({ email: 'fake@nonexistent-domain-xyz-999.invalid' })
      .expect(400);

    // Genuine domain (gmail.com has real MX records) issues sandbox preview OTP
    const uniqueEmail = `verified.shopper.${Date.now()}@gmail.com`;
    const otpRes = await request(app.getHttpServer())
      .post('/api/auth/send-verification-otp')
      .send({ email: uniqueEmail })
      .expect(201);
    expect(otpRes.body.sent).toBe(true);
    expect(otpRes.body.sandboxPreviewOtp).toMatch(/^\d{6}$/);

    // Reject weak password even with valid OTP
    await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        fullName: 'Weak Pass User',
        email: uniqueEmail,
        password: 'weak',
        emailOtp: otpRes.body.sandboxPreviewOtp,
      })
      .expect(400);

    // Succeed with valid OTP + strong password
    const regRes = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        fullName: 'Verified Shopper',
        email: uniqueEmail,
        password: 'VerifiedUser@2026',
        emailOtp: otpRes.body.sandboxPreviewOtp,
      })
      .expect(201);
    expect(regRes.body.accessToken).toBeTruthy();
    expect(regRes.body.user.email).toBe(uniqueEmail);
  });

  it('Generates branded Ruchi Foodline PDF invoices for retail and distributor orders', async () => {
    const parsePdfBuffer = (res: any, cb: (err: any, body: Buffer) => void) => {
      const data: Buffer[] = [];
      res.on('data', (chunk: Buffer) => data.push(chunk));
      res.on('end', () => cb(null, Buffer.concat(data)));
    };

    const retailOrders = await request(app.getHttpServer())
      .get('/api/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);
    const retailOrderId = retailOrders.body[0].id;

    const retailPdf = await request(app.getHttpServer())
      .get(`/api/orders/${retailOrderId}/invoice.pdf`)
      .set('Authorization', `Bearer ${customerToken}`)
      .buffer(true)
      .parse(parsePdfBuffer)
      .expect(200);
    expect(retailPdf.headers['content-type']).toContain('application/pdf');
    expect(retailPdf.headers['content-disposition']).toContain('.pdf');
    expect(retailPdf.body.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    const distOrders = await request(app.getHttpServer())
      .get('/api/distributors/me/orders')
      .set('Authorization', `Bearer ${distToken}`)
      .expect(200);
    const distOrderId = distOrders.body[0].id;

    const distPdf = await request(app.getHttpServer())
      .get(`/api/distributors/orders/${distOrderId}/invoice.pdf`)
      .set('Authorization', `Bearer ${distToken}`)
      .buffer(true)
      .parse(parsePdfBuffer)
      .expect(200);
    expect(distPdf.headers['content-type']).toContain('application/pdf');
    expect(distPdf.headers['content-disposition']).toContain('.pdf');
    expect(distPdf.body.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });

  it('Returns state- and city-wise date/day/time ML inventory dashboard analytics for Admin and Inventory Manager', async () => {
    const mlRes = await request(app.getHttpServer())
      .get('/api/analytics/ml-inventory-dashboard?state=Odisha&city=Cuttack')
      .set('Authorization', `Bearer ${invToken}`)
      .expect(200);

    expect(mlRes.body.kpis.totalTrackedSkus).toBeGreaterThan(0);
    expect(mlRes.body.demandByDate.length).toBe(30);
    expect(mlRes.body.demandByDay.length).toBe(7);
    expect(mlRes.body.demandByTime.length).toBe(8);
    expect(mlRes.body.byState.length).toBeGreaterThan(0);
    expect(mlRes.body.byCity.length).toBeGreaterThan(0);
    expect(mlRes.body.forecastVsStock.length).toBeGreaterThan(0);
    expect(Array.isArray(mlRes.body.alerts)).toBe(true);
  });

  it('Searches catalog accurately across multi-word queries, descriptions, SKUs, and categories', async () => {
    const s1 = await request(app.getHttpServer()).get('/api/products?search=biryani+masala').expect(200);
    expect(s1.body.items.some((p: any) => p.slug === 'biryani-masala')).toBe(true);

    const s2 = await request(app.getHttpServer()).get('/api/products?search=whole+spices').expect(200);
    expect(s2.body.items.length).toBeGreaterThan(0);
  });

  it('Supports guest & customer AI culinary/shopping chat with direct product links', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/ai/shopping-chat')
      .send({ question: 'Recipe and link for Dum Biryani Masala' })
      .expect(201);

    expect(res.body.answer).toBeTruthy();
    expect(res.body.data_sources).toContain('REAL_AUTHORIZED_DATA');
  });

  it('Resists XSS, SQLi, stale webhook replay, and handles checkout/cart/distributor edge cases', async () => {
    // 1. SVG XSS injection neutralized
    const xssRes = await request(app.getHttpServer())
      .get('/api/catalog-image/%3Cscript%3Ealert(1)%3C%2Fscript%3E')
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks).toString('utf8')));
      })
      .expect(200);
    expect(xssRes.headers['x-content-type-options']).toBe('nosniff');
    const svgText = String(xssRes.body || xssRes.text || '');
    expect(svgText).toContain('<svg');
    expect(svgText).not.toContain('<script');

    // 2. SQL injection payload in search fails safely without 500
    const sqliRes = await request(app.getHttpServer())
      .get("/api/products?search=' OR 1=1; --")
      .expect(200);
    expect(Array.isArray(sqliRes.body.items)).toBe(true);

    // 3. Duplicate split-line overselling & non-integer qty blocked cleanly
    const prods = await request(app.getHttpServer()).get('/api/products?limit=2').expect(200);
    const prodA = prods.body.items[0];
    await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        items: [
          { productId: prodA.id, quantity: prodA.availableStock },
          { productId: prodA.id, quantity: 1 },
        ],
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ items: [{ productId: prodA.id, quantity: 1.5 }] })
      .expect(400);

    // 4. Negative subtotal coupon, invalid wishlist UUID & missing payment IDs return 400/404 cleanly
    await request(app.getHttpServer())
      .post('/api/coupons/validate')
      .send({ code: 'RUCHI10', subtotal: -50 })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/wishlist/toggle')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: 'not-a-uuid' })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/wishlist/toggle')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ productId: '00000000-0000-0000-0000-000000000000' })
      .expect(404);

    await request(app.getHttpServer())
      .post('/api/payments/create')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({})
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/payments/verify')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({})
      .expect(400);

    // 5. Stale webhook timestamp (>5 mins old) rejected even with valid HMAC
    const whSecret = process.env.CASHFREE_WEBHOOK_SECRET || 'mock-webhook-secret-change-me';
    const staleTs = String(Date.now() - 10 * 60 * 1000);
    const whBody = { providerOrderId: 'fake', status: 'SUCCESS' };
    const staleSig = crypto.createHmac('sha256', whSecret).update(`${staleTs}${JSON.stringify(whBody)}`).digest('base64');
    await request(app.getHttpServer())
      .post('/api/payments/webhook')
      .set('x-webhook-timestamp', staleTs)
      .set('x-webhook-signature', staleSig)
      .send(whBody)
      .expect(401);

    // 6. AI blank or oversized prompt rejected cleanly
    await request(app.getHttpServer())
      .post('/api/ai/shopping-chat')
      .send({ question: '   ' })
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/ai/shopping-chat')
      .send({ question: 'a'.repeat(1200) })
      .expect(400);

    // 7. Distributor bulk order exceeding credit limit rejected cleanly
    await request(app.getHttpServer())
      .post('/api/distributors/orders')
      .set('Authorization', `Bearer ${distToken}`)
      .send({ items: [{ productId: prodA.id, quantity: 99999 }] })
      .expect(400);
  });
});
