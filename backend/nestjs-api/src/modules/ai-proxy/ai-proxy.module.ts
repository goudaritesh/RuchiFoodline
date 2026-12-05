import {
  BadGatewayException,
  BadRequestException,
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { RoleName } from '@prisma/client';
import { Response } from 'express';
import { CurrentUser, JwtUserPayload, Public, Roles } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../common/prisma/prisma.service';

@Injectable()
export class AiProxyService {
  private readonly aiBaseUrl = process.env.AI_ENGINE_URL || 'http://localhost:8000';
  private readonly internalApiKey = process.env.AI_INTERNAL_API_KEY || '';

  constructor(private readonly prisma: PrismaService) {}

  private buildHeaders(includeJson = true): Record<string, string> {
    const headers: Record<string, string> = {};
    if (includeJson) headers['Content-Type'] = 'application/json';
    if (this.internalApiKey) headers['x-internal-api-key'] = this.internalApiKey;
    return headers;
  }

  private async postAi(path: string, body: unknown) {
    try {
      const res = await fetch(`${this.aiBaseUrl}${path}`, {
        method: 'POST',
        headers: this.buildHeaders(true),
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new BadGatewayException(data?.detail || 'AI Engine error');
      return data;
    } catch (err) {
      if (err instanceof BadGatewayException) throw err;
      throw new BadGatewayException('Python AI Engine is currently unreachable');
    }
  }

  private async getAi(path: string) {
    try {
      const res = await fetch(`${this.aiBaseUrl}${path}`, {
        headers: this.buildHeaders(false),
      });
      const data = await res.json();
      if (!res.ok) throw new BadGatewayException(data?.detail || 'AI Engine error');
      return data;
    } catch (err) {
      if (err instanceof BadGatewayException) throw err;
      throw new BadGatewayException('Python AI Engine is currently unreachable');
    }
  }

  async chat(user: JwtUserPayload | null, body: { question: string; contextMode?: string; conversationId?: string }) {
    const sanitizedQuestion = typeof body?.question === 'string'
      ? body.question.replace(/[\u0000-\u001F\u007F]/g, ' ').trim()
      : '';
    if (!sanitizedQuestion || sanitizedQuestion.length > 1000) {
      throw new BadRequestException('question must be a non-empty string up to 1000 characters');
    }
    const isCustomer = !user || user.role === RoleName.CUSTOMER;
    const contextMode = isCustomer ? 'CUSTOMER_SHOPPING' : (body.contextMode || 'ADMIN_BI');

    let liveCatalog: any[] | undefined;
    let liveInventory: any[] | undefined;

    if (contextMode === 'CUSTOMER_SHOPPING') {
      const products = await this.prisma.product.findMany({
        where: { isActive: true },
        include: {
          category: { select: { name: true } },
          inventory: { select: { quantityOnHand: true, reservedQuantity: true } },
          images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }], take: 1, select: { url: true } },
        },
        orderBy: [{ isFeatured: 'desc' }, { name: 'asc' }],
      });
      liveCatalog = products.map((p) => ({
        id: p.id,
        sku: p.sku,
        slug: p.slug,
        url: `/products/${p.slug}`,
        imageUrl: p.images[0]?.url || null,
        name: p.name,
        unitLabel: p.unitLabel,
        categoryName: p.category.name,
        basePrice: Number(p.basePrice),
        mrp: Number(p.mrp),
        availableStock: p.inventory.reduce((s, inv) => s + Math.max(0, inv.quantityOnHand - inv.reservedQuantity), 0),
        shortDescription: p.shortDescription,
        description: p.description,
      }));
    } else {
      const inv = await this.prisma.inventory.findMany({
        include: { product: { select: { name: true, sku: true } } },
        take: 100,
      });
      liveInventory = inv.map((i) => ({
        sku: i.product.sku,
        name: i.product.name,
        quantityOnHand: i.quantityOnHand,
        reorderLevel: i.reorderLevel,
      }));
    }

    let aiResponse: any;
    try {
      aiResponse = await this.postAi('/assistant/chat', {
        question: sanitizedQuestion,
        context_mode: contextMode,
        live_catalog: liveCatalog,
        live_inventory: liveInventory,
      });
    } catch {
      const qTokens = sanitizedQuestion
        .toLowerCase()
        .split(/\s+/)
        .filter((w) => w.length >= 2);
      const matched = (liveCatalog || [])
        .filter((p) =>
          qTokens.some((tok) =>
            `${p.name} ${p.categoryName} ${p.shortDescription || ''} ${p.slug}`.toLowerCase().includes(tok),
          ),
        )
        .slice(0, 6);
      const chosen = matched.length ? matched : (liveCatalog || []).slice(0, 5);
      aiResponse = {
        answer:
          chosen.length > 0
            ? '### Ruchi Catalog Suggestions (`REAL_AUTHORIZED_DATA`)\n' +
              chosen
                .map((p) => `- **[${p.name}](${p.url})** (${p.unitLabel}) — Rs. ${p.basePrice} • ${p.availableStock} in stock`)
                .join('\n')
            : 'Please start the Python AI Engine (`uvicorn app.main:app --app-dir ai-engine --port 8000`) for full recipe & ML assistance.',
        data_sources: ['REAL_AUTHORIZED_DATA'],
        recommended_products: chosen,
      };
    }

    if (liveCatalog?.length && Array.isArray(aiResponse?.recommended_products)) {
      const bySlug = new Map(liveCatalog.map((item) => [item.slug, item]));
      aiResponse.recommended_products = aiResponse.recommended_products.map((rp: any) => {
        const live = rp?.slug ? bySlug.get(rp.slug) : undefined;
        return live ? { ...live, ...rp, imageUrl: rp.imageUrl ?? live.imageUrl, url: rp.url || live.url } : rp;
      });
    }

    if (!user?.sub) {
      return aiResponse;
    }

    const conv = body.conversationId
      ? await this.prisma.aiConversation.findFirst({ where: { id: body.conversationId, userId: user.sub } })
      : null;
    const activeConv =
      conv ||
      (await this.prisma.aiConversation.create({
        data: { userId: user.sub, context: contextMode, title: sanitizedQuestion.slice(0, 120) },
      }));

    await this.prisma.aiMessage.createMany({
      data: [
        { conversationId: activeConv.id, role: 'user', content: sanitizedQuestion },
        {
          conversationId: activeConv.id,
          role: 'assistant',
          content: aiResponse.answer,
          sources: aiResponse.data_sources,
        },
      ],
    });

    return { conversationId: activeConv.id, ...aiResponse };
  }

  async predictSales(body: any) {
    return this.postAi('/sales-prediction/predict', body);
  }

  async getModelPerformance() {
    const perf = await this.getAi('/sales-prediction/performance');
    // Persist best model run snapshot if not already recorded recently
    const existing = await this.prisma.aiModelRun.findFirst({
      where: { modelName: perf.best_model },
      orderBy: { trainedAt: 'desc' },
    });
    if (!existing && Array.isArray(perf.models)) {
      for (const m of perf.models) {
        await this.prisma.aiModelRun.create({
          data: {
            modelName: m.model_name,
            targetVariable: perf.target_variable || 'Item_Outlet_Sales',
            mae: m.mae.toFixed(4),
            rmse: m.rmse.toFixed(4),
            r2Score: m.r2_score.toFixed(4),
            featureImportance: m.feature_importance,
            artifactPath: perf.artifact_path,
            isBestModel: m.model_name === perf.best_model,
          },
        });
      }
    }
    return perf;
  }

  async trainSalesModels() {
    return this.postAi('/sales-prediction/train', {});
  }

  async getInventoryInsights(referenceDate?: string, category?: string, status?: string) {
    const params = new URLSearchParams();
    if (referenceDate) params.set('reference_date', referenceDate);
    if (category) params.set('category', category);
    if (status) params.set('status', status);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return this.getAi(`/inventory-intelligence/analyze${qs}`);
  }

  async getRecommendations(body: { targetProductId?: string; userId?: string; limit?: number }) {
    const products = await this.prisma.product.findMany({
      where: { isActive: true },
      include: {
        category: { select: { name: true } },
        attributes: { select: { attrKey: true, attrValue: true } },
        reviews: { select: { rating: true } },
        images: { where: { isPrimary: true }, take: 1 },
      },
    });

    let purchasedProductIds: string[] = [];
    if (body.userId) {
      const orders = await this.prisma.order.findMany({
        where: { userId: body.userId, paymentStatus: 'SUCCESS' },
        include: { items: { select: { productId: true } } },
      });
      purchasedProductIds = Array.from(new Set(orders.flatMap((o) => o.items.map((i) => i.productId))));
    }

    const recentOrders = await this.prisma.order.findMany({
      take: 100,
      include: { items: { select: { productId: true } } },
    });
    const orderCoOccurrences = recentOrders
      .map((o) => o.items.map((i) => i.productId))
      .filter((arr) => arr.length > 1);

    const payload = {
      products: products.map((p) => ({
        id: p.id,
        sku: p.sku,
        name: p.name,
        categoryName: p.category.name,
        shortDescription: p.shortDescription,
        description: p.description,
        basePrice: Number(p.basePrice),
        isActive: p.isActive,
        isFeatured: p.isFeatured,
        attributes: p.attributes,
        avgRating: p.reviews.length
          ? p.reviews.reduce((s, r) => s + r.rating, 0) / p.reviews.length
          : 0,
      })),
      target_product_id: body.targetProductId ?? null,
      purchased_product_ids: purchasedProductIds,
      order_co_occurrences: orderCoOccurrences,
      limit: body.limit ?? 6,
    };

    try {
      return await this.postAi('/recommendations', payload);
    } catch {
      // Deterministic content fallback if AI Engine is offline
      const filtered = products
        .filter((p) => p.id !== body.targetProductId)
        .slice(0, body.limit ?? 6)
        .map((p) => ({
          product_id: p.id,
          sku: p.sku,
          name: p.name,
          category_name: p.category.name,
          base_price: Number(p.basePrice),
          score: 0.85,
          reason: 'Catalog category recommendation',
        }));
      return {
        strategy: 'CATALOG_FALLBACK',
        source_label: 'REAL_AUTHORIZED_DATA',
        recommendations: filtered,
        frequently_bought_together: [],
      };
    }
  }

  async proxyReport(reportType: string, format: string, res: Response) {
    const upstream = await fetch(`${this.aiBaseUrl}/reports/${reportType}?format=${format}`);
    if (!upstream.ok) {
      throw new BadGatewayException('Failed to generate AI report');
    }
    const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
    const disp = upstream.headers.get('content-disposition');
    res.setHeader('Content-Type', contentType);
    if (disp) res.setHeader('Content-Disposition', disp);
    const arrBuf = await upstream.arrayBuffer();
    res.send(Buffer.from(arrBuf));
  }
}

@ApiTags('AI & Machine Learning')
@Controller('ai')
export class AiProxyController {
  constructor(private readonly aiService: AiProxyService) {}

  @ApiBearerAuth()
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @Post('chat')
  chat(@CurrentUser() user: JwtUserPayload, @Body() body: any) {
    return this.aiService.chat(user, body);
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @Post('shopping-chat')
  shoppingChat(@Body() body: any) {
    return this.aiService.chat(null, { ...body, contextMode: 'CUSTOMER_SHOPPING' });
  }

  @ApiBearerAuth()
  @Roles(RoleName.ADMIN)
  @Post('sales-prediction')
  predictSales(@Body() body: any) {
    return this.aiService.predictSales(body);
  }

  @ApiBearerAuth()
  @Roles(RoleName.ADMIN)
  @Post('sales-prediction/train')
  trainModels() {
    return this.aiService.trainSalesModels();
  }

  @ApiBearerAuth()
  @Roles(RoleName.ADMIN)
  @Get('model-performance')
  modelPerformance() {
    return this.aiService.getModelPerformance();
  }

  @ApiBearerAuth()
  @Roles(RoleName.ADMIN, RoleName.INVENTORY_MANAGER)
  @Post('inventory-insights')
  inventoryInsights(@Body() body: { referenceDate?: string; category?: string; status?: string }) {
    return this.aiService.getInventoryInsights(body?.referenceDate, body?.category, body?.status);
  }

  @Public()
  @Post('recommendations')
  recommendations(@Body() body: any) {
    return this.aiService.getRecommendations(body || {});
  }

  @ApiBearerAuth()
  @Roles(RoleName.ADMIN, RoleName.INVENTORY_MANAGER)
  @Get('reports/:reportType')
  async downloadReport(
    @Param('reportType') reportType: string,
    @Query('format') format = 'json',
    @Res() res: Response,
  ) {
    return this.aiService.proxyReport(reportType, format, res);
  }
}

@Module({
  controllers: [AiProxyController],
  providers: [AiProxyService],
  exports: [AiProxyService],
})
export class AiProxyModule {}
