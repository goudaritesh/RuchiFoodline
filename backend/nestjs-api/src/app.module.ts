import { Controller, Get, Header, MiddlewareConsumer, Module, NestModule, Param, Post, Res } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { RoleName } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import os from 'node:os';
import { AuditModule } from './common/audit/audit.module';
import { CacheModule, CacheService } from './common/cache/cache.module';
import { Public, Roles } from './common/decorators/auth.decorators';
import { EmailVerificationModule } from './common/email/email-verification.module';
import { AllExceptionsFilter } from './common/filters/http-exception.filter';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { InvoicePdfModule } from './common/invoice/invoice-pdf.module';
import { PrismaModule, PrismaService } from './common/prisma/prisma.module';
import { StorageModule } from './common/storage/storage.module';
import { AiProxyModule } from './modules/ai-proxy/ai-proxy.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { AuthModule } from './modules/auth/auth.module';
import { CartModule } from './modules/cart/cart.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { DistributorsModule } from './modules/distributors/distributors.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { OrdersModule } from './modules/orders/orders.module';
import { PaymentsModule } from './modules/payments/payments.module';

@Controller()
export class SystemController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  @Public()
  @Get('health')
  async health() {
    if (!process.env.DATABASE_URL) {
      return {
        status: 'degraded',
        service: 'ruchi-nestjs-api',
        instanceId: process.env.INSTANCE_ID || `${os.hostname()}-${process.pid}`,
        database: 'not_configured',
        cache: this.cache.getStats(),
        timestamp: new Date().toISOString(),
      };
    }
    await this.prisma.$queryRaw`SELECT 1`;
    return {
      status: 'ok',
      service: 'ruchi-nestjs-api',
      instanceId: process.env.INSTANCE_ID || `${os.hostname()}-${process.pid}`,
      database: 'connected',
      cache: this.cache.getStats(),
      timestamp: new Date().toISOString(),
    };
  }

  @Public()
  @Get('catalog-image/:slug')
  @Header('Content-Type', 'image/svg+xml')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'public, max-age=86400')
  serveProductSvg(@Param('slug') slug: string, @Res() res: Response) {
    const cleanName = (slug || '')
      .replace(/\.svg$/i, '')
      .replace(/[^a-zA-Z0-9\s_-]/g, ' ')
      .replace(/[-_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toUpperCase() || 'RUCHI PRODUCT';
    const palette = cleanName.includes('CHILLI')
      ? ['#B91C1C', '#FEE2E2']
      : cleanName.includes('TURMERIC') || cleanName.includes('HALDI')
        ? ['#B45309', '#FEF3C7']
        : cleanName.includes('PASTA') || cleanName.includes('VERMICELLI')
          ? ['#D97706', '#FFFBEB']
          : cleanName.includes('TEA')
            ? ['#14532D', '#DCFCE7']
            : ['#166534', '#ECFDF5'];

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360">
      <rect width="480" height="360" rx="24" fill="${palette[1]}"/>
      <circle cx="240" cy="145" r="76" fill="${palette[0]}" opacity="0.14"/>
      <rect x="175" y="88" width="130" height="120" rx="18" fill="${palette[0]}"/>
      <rect x="192" y="106" width="96" height="44" rx="8" fill="#FFFFFF" opacity="0.92"/>
      <text x="240" y="133" text-anchor="middle" font-family="system-ui,sans-serif" font-size="13" font-weight="700" fill="${palette[0]}">RUCHI DEMO</text>
      <text x="240" y="255" text-anchor="middle" font-family="system-ui,sans-serif" font-size="17" font-weight="700" fill="#1F2937">${cleanName.slice(0, 28)}</text>
      <text x="240" y="282" text-anchor="middle" font-family="system-ui,sans-serif" font-size="12" fill="#4B5563">Portfolio Grocery &amp; Spice Catalog</text>
    </svg>`;
    res.send(svg);
  }

  @Roles(RoleName.ADMIN)
  @Post('admin/demo-data')
  async generateDemoOrder() {
    const customer = await this.prisma.user.findFirst({ where: { primaryRole: RoleName.CUSTOMER } });
    const products = await this.prisma.product.findMany({ take: 2 });
    if (!customer || products.length === 0) return { created: false };

    const orderNumber = `RCH-DEMO-${Date.now().toString().slice(-6)}`;
    const total = products.reduce((s, p) => s + Number(p.basePrice), 0);
    const order = await this.prisma.order.create({
      data: {
        orderNumber,
        userId: customer.id,
        status: 'CONFIRMED',
        paymentStatus: 'SUCCESS',
        subtotal: total.toFixed(2),
        totalAmount: total.toFixed(2),
        confirmedAt: new Date(),
        items: {
          create: products.map((p) => ({
            productId: p.id,
            sku: p.sku,
            title: p.name,
            quantity: 1,
            unitPrice: p.basePrice,
            lineTotal: p.basePrice,
          })),
        },
      },
    });
    return { created: true, orderNumber: order.orderNumber, totalAmount: Number(order.totalAmount) };
  }

  @Roles(RoleName.ADMIN)
  @Post('admin/sync-ruchi-images')
  async syncRuchiImages() {
    const productImageMap: Record<string, string> = {
      'turmeric-haldi-powder': '/images/ruchi/prod-turmeric.webp',
      'kashmiri-chilli-powder': '/images/ruchi/prod-kashmiri-chilli.webp',
      'coriander-dhania-powder': '/images/ruchi/prod-coriander.webp',
      'whole-jeera-cumin-seeds': '/images/ruchi/prod-jeera.webp',
      'royal-garam-masala': '/images/ruchi/prod-garam-masala.webp',
      'kitchen-king-curry-masala': '/images/ruchi/prod-curry-masala.webp',
      'durum-fusilli-pasta': '/images/ruchi/prod-fusilli-pasta.webp',
      'penne-rigate-pasta': '/images/ruchi/prod-penne-pasta.webp',
      'roasted-vermicelli': '/images/ruchi/prod-roasted-vermicelli.webp',
      'assam-gold-ctc-tea': '/images/ruchi/prod-ruchi-tea.webp',
      'superfine-chana-besan': '/images/ruchi/prod-besan.webp',
      'natural-jaggery-powder': '/images/ruchi/prod-jaggery.webp',
      'daily-essentials-spice-combo': '/images/ruchi/prod-satvik-combo.webp',
      'veg-delight-spice-box': '/images/ruchi/prod-tofha-combo.webp',
    };
    const categoryImageMap: Record<string, string> = {
      'basic-spices': '/images/ruchi/cat-basic-spices.webp',
      'whole-spices': '/images/ruchi/cat-whole-spices.webp',
      'blended-masalas': '/images/ruchi/cat-blended-masalas.webp',
      'pasta-vermicelli': '/images/ruchi/cat-pasta-vermicelli.webp',
      'tea-beverages': '/images/ruchi/prod-ruchi-tea.webp',
      'pantry-essentials': '/images/ruchi/cat-ready-mix.webp',
      'combo-hampers': '/images/ruchi/cat-all-products.webp',
    };

    let updatedProducts = 0;
    for (const [slug, url] of Object.entries(productImageMap)) {
      const prod = await this.prisma.product.findUnique({ where: { slug } });
      if (!prod) continue;
      const imgs = await this.prisma.productImage.findMany({ where: { productId: prod.id } });
      if (imgs.length > 0) {
        await this.prisma.productImage.update({ where: { id: imgs[0].id }, data: { url } });
      } else {
        await this.prisma.productImage.create({ data: { productId: prod.id, url, altText: prod.name, isPrimary: true } });
      }
      updatedProducts += 1;
    }

    let updatedCategories = 0;
    for (const [slug, imageUrl] of Object.entries(categoryImageMap)) {
      const res = await this.prisma.category.updateMany({ where: { slug }, data: { imageUrl } });
      updatedCategories += res.count;
    }
    await this.cache.del('catalog:categories');
    return { updatedProducts, updatedCategories };
  }
}

@Module({
  imports: [
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 120 }]),
    PrismaModule,
    CacheModule,
    EmailVerificationModule,
    InvoicePdfModule,
    StorageModule,
    AuditModule,
    AuthModule,
    CatalogModule,
    CartModule,
    InventoryModule,
    OrdersModule,
    PaymentsModule,
    DistributorsModule,
    AnalyticsModule,
    AiProxyModule,
    NotificationsModule,
  ],
  controllers: [SystemController],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    const instanceId = process.env.INSTANCE_ID || `${os.hostname()}-${process.pid}`;
    consumer
      .apply((_req: Request, res: Response, next: NextFunction) => {
        res.setHeader('X-Instance-Id', instanceId);
        next();
      })
      .forRoutes('*');
  }
}
