import { ConflictException, Injectable, OnModuleInit, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.module';
import { CacheService } from '../../common/cache/cache.module';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CreateCategoryDto, CreateProductDto, CreateReviewDto, ProductQueryDto } from './dto/catalog.dto';

@Injectable()
export class CatalogService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly audit: AuditService,
  ) {}

  async onModuleInit() {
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
      'chilli-powder-special': '/images/ruchi/prod-chilli-special.webp',
      'jeera-powder-special': '/images/ruchi/prod-jeera-powder.webp',
      'mustard-seeds': '/images/ruchi/prod-mustard-seeds.webp',
      'black-pepper-whole': '/images/ruchi/prod-black-pepper-whole.webp',
      'postak-poppy-seeds': '/images/ruchi/prod-poppy-seeds.webp',
      'elaichi-small-cardamom': '/images/ruchi/prod-elaichi-cardamom.webp',
      'labang-cloves': '/images/ruchi/prod-cloves.webp',
      'kasoori-methi': '/images/ruchi/prod-kasoori-methi.webp',
      'chilli-whole': '/images/ruchi/prod-chilli-whole.webp',
      'panch-phutana': '/images/ruchi/prod-panch-phutan.webp',
      'chicken-masala': '/images/ruchi/prod-chicken-masala.webp',
      'meat-masala': '/images/ruchi/prod-meat-masala.webp',
      'fish-masala': '/images/ruchi/prod-fish-masala.webp',
      'biryani-masala': '/images/ruchi/prod-biryani-masala.webp',
      'paneer-masala': '/images/ruchi/prod-paneer-masala.webp',
      'pav-bhaji-masala': '/images/ruchi/prod-pav-bhaji-masala.webp',
      'sambar-powder': '/images/ruchi/prod-sambar-masala.webp',
      'chat-masala': '/images/ruchi/prod-chat-masala.webp',
      'dum-aloo-masala': '/images/ruchi/prod-dum-aloo-masala.webp',
      'egg-curry-masala': '/images/ruchi/prod-egg-curry-masala.webp',
      'kitchen-king-masala': '/images/ruchi/prod-kitchen-king-masala.webp',
      'chowmein-masala': '/images/ruchi/prod-chowmein-masala.webp',
      'dalma-powder': '/images/ruchi/prod-dalma-powder.webp',
      'dal-ka-masala': '/images/ruchi/prod-dal-masala.webp',
      'macaroni-medium': '/images/ruchi/prod-macaroni-pasta.webp',
      'sun-made-vermicelli-special': '/images/ruchi/prod-sun-vermicelli.webp',
      'ruchi-hakka-noodles': '/images/ruchi/prod-noodles.webp',
      'elaichi-chai-tea': '/images/ruchi/prod-elaichi-tea.webp',
      'ruchi-jaljeera': '/images/ruchi/prod-jaljeera.webp',
      'concentrated-tamarind-paste': '/images/ruchi/prod-tamarind-paste.webp',
      'black-salt-kala-namak': '/images/ruchi/prod-black-salt.webp',
      'instant-kheer-mix': '/images/ruchi/prod-kheer-mix.webp',
      'whole-spices-heritage-box': '/images/ruchi/prod-whole-spices-hamper.webp',
      'gourmet-pasta-variety-pack': '/images/ruchi/prod-pasta-hamper.webp',
      'shahi-shakahari-veg-combo': '/images/ruchi/prod-shahi-veg-combo.webp',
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

    try {
      for (const [slug, url] of Object.entries(productImageMap)) {
        const prod = await this.prisma.product.findUnique({ where: { slug }, include: { images: true } });
        if (prod && (!prod.images.length || prod.images[0].url !== url)) {
          if (prod.images.length) {
            await this.prisma.productImage.update({ where: { id: prod.images[0].id }, data: { url } });
          } else {
            await this.prisma.productImage.create({ data: { productId: prod.id, url, altText: prod.name, isPrimary: true } });
          }
        }
      }
      for (const [slug, imageUrl] of Object.entries(categoryImageMap)) {
        await this.prisma.category.updateMany({ where: { slug }, data: { imageUrl } });
      }
      await this.cache.del('catalog:categories');
      await this.cache.delByPrefix('catalog:products:');
    } catch {
      // Ignore during isolated unit tests or pre-migration boot
    }
  }

  async listCategories() {
    const cached = await this.cache.get<any[]>('catalog:categories');
    if (cached) return cached;

    const cats = await this.prisma.category.findMany({
      where: { isActive: true },
      include: { _count: { select: { products: true } } },
      orderBy: { name: 'asc' },
    });
    await this.cache.set('catalog:categories', cats, 120);
    return cats;
  }

  async createCategory(adminId: string, dto: CreateCategoryDto) {
    const existing = await this.prisma.category.findUnique({ where: { slug: dto.slug } });
    if (existing) throw new ConflictException('Category slug already exists');
    const created = await this.prisma.category.create({ data: dto });
    await this.cache.del('catalog:categories');
    await this.audit.log({ userId: adminId, action: 'CREATE_CATEGORY', entityType: 'Category', entityId: created.id });
    return created;
  }

  async listProducts(query: ProductQueryDto) {
    const cacheKey = `catalog:products:${JSON.stringify(query)}`;
    const cached = await this.cache.get<any>(cacheKey);
    if (cached) return cached;

    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const isCategoryUuid = query.category
      ? /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(query.category)
      : false;

    const searchTokens = (query.search || '')
      .trim()
      .split(/\s+/)
      .filter((t) => t.length >= 2);

    const buildTokenFilter = (tok: string): Prisma.ProductWhereInput => ({
      OR: [
        { name: { contains: tok, mode: 'insensitive' } },
        { slug: { contains: tok, mode: 'insensitive' } },
        { shortDescription: { contains: tok, mode: 'insensitive' } },
        { description: { contains: tok, mode: 'insensitive' } },
        { sku: { contains: tok, mode: 'insensitive' } },
        { category: { name: { contains: tok, mode: 'insensitive' } } },
      ],
    });

    const where: Prisma.ProductWhereInput = {
      isActive: true,
      ...(query.search?.trim()
        ? searchTokens.length > 1
          ? {
              OR: [
                buildTokenFilter(query.search.trim()),
                { AND: searchTokens.map((tok) => buildTokenFilter(tok)) },
              ],
            }
          : buildTokenFilter(query.search.trim())
        : {}),
      ...(query.category
        ? {
            category: isCategoryUuid ? { id: query.category } : { slug: query.category },
          }
        : {}),
      ...(query.minPrice !== undefined || query.maxPrice !== undefined
        ? {
            basePrice: {
              ...(query.minPrice !== undefined ? { gte: query.minPrice } : {}),
              ...(query.maxPrice !== undefined ? { lte: query.maxPrice } : {}),
            },
          }
        : {}),
    };

    let orderBy: Prisma.ProductOrderByWithRelationInput[] = [{ isFeatured: 'desc' }, { createdAt: 'desc' }];
    if (query.sort === 'price_asc') orderBy = [{ basePrice: 'asc' }];
    if (query.sort === 'price_desc') orderBy = [{ basePrice: 'desc' }];
    if (query.sort === 'newest') orderBy = [{ createdAt: 'desc' }];
    if (query.sort === 'name_asc') orderBy = [{ name: 'asc' }];

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const items = await this.prisma.product.findMany({
      where,
      skip,
      take: limit,
      orderBy,
      include: {
        category: { select: { id: true, name: true, slug: true } },
        images: { orderBy: { sortOrder: 'asc' } },
        variants: { where: { isActive: true } },
        inventory: {
          include: {
            batches: {
              where: {
                status: 'ACTIVE',
                quantityRemaining: { gt: 0 },
                OR: [{ expiryDate: null }, { expiryDate: { gte: today } }],
              },
            },
          },
        },
        reviews: { select: { rating: true } },
      },
    });
    const total = await this.prisma.product.count({ where });

    const enriched = items.map((p) => {
      const availableStock = p.inventory.reduce(
        (sum, inv) => sum + inv.batches.reduce((bSum, b) => bSum + b.quantityRemaining, 0),
        0,
      );
      const avgRating =
        p.reviews.length > 0
          ? Number((p.reviews.reduce((s, r) => s + r.rating, 0) / p.reviews.length).toFixed(2))
          : 0;
      const { inventory: _inv, reviews: _rev, ...rest } = p;
      return {
        ...rest,
        basePrice: Number(p.basePrice),
        mrp: Number(p.mrp),
        costPrice: Number(p.costPrice),
        availableStock,
        inStock: availableStock > 0,
        avgRating,
        reviewCount: p.reviews.length,
      };
    });

    const filtered = query.inStockOnly === 'true' ? enriched.filter((p) => p.inStock) : enriched;

    const result = {
      items: filtered,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
    await this.cache.set(cacheKey, result, 45);
    return result;
  }

  async getProductByIdOrSlug(idOrSlug: string) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrSlug);
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const product = await this.prisma.product.findFirst({
      where: isUuid ? { id: idOrSlug } : { slug: idOrSlug },
      include: {
        category: true,
        images: { orderBy: { sortOrder: 'asc' } },
        variants: { where: { isActive: true } },
        attributes: true,
        reviews: {
          include: { user: { select: { id: true, fullName: true } } },
          orderBy: { createdAt: 'desc' },
        },
        inventory: {
          include: {
            warehouse: { select: { id: true, code: true, name: true, city: true } },
            batches: {
              where: {
                status: 'ACTIVE',
                quantityRemaining: { gt: 0 },
                OR: [{ expiryDate: null }, { expiryDate: { gte: today } }],
              },
              orderBy: { expiryDate: 'asc' },
            },
          },
        },
      },
    });
    if (!product) throw new NotFoundException('Product not found');

    const availableStock = product.inventory.reduce(
      (sum, inv) => sum + inv.batches.reduce((bSum, b) => bSum + b.quantityRemaining, 0),
      0,
    );
    const avgRating =
      product.reviews.length > 0
        ? Number((product.reviews.reduce((s, r) => s + r.rating, 0) / product.reviews.length).toFixed(2))
        : 0;

    return {
      ...product,
      basePrice: Number(product.basePrice),
      mrp: Number(product.mrp),
      costPrice: Number(product.costPrice),
      availableStock,
      inStock: availableStock > 0,
      avgRating,
      reviewCount: product.reviews.length,
    };
  }

  async createProduct(adminId: string, dto: CreateProductDto) {
    const existing = await this.prisma.product.findFirst({
      where: { OR: [{ sku: dto.sku }, { slug: dto.slug }] },
    });
    if (existing) throw new ConflictException('Product SKU or slug already exists');

    const created = await this.prisma.product.create({
      data: {
        categoryId: dto.categoryId,
        sku: dto.sku,
        name: dto.name,
        slug: dto.slug,
        shortDescription: dto.shortDescription,
        description: dto.description,
        unitLabel: dto.unitLabel || 'pack',
        basePrice: dto.basePrice.toFixed(2),
        mrp: dto.mrp.toFixed(2),
        costPrice: dto.costPrice.toFixed(2),
        isPerishable: dto.isPerishable ?? true,
        isFeatured: dto.isFeatured ?? false,
        images: {
          create: {
            url: `/api/catalog-image/${dto.slug}.svg`,
            altText: dto.name,
            isPrimary: true,
          },
        },
      },
    });

    await this.audit.log({ userId: adminId, action: 'CREATE_PRODUCT', entityType: 'Product', entityId: created.id });
    await this.cache.delByPrefix('catalog:products:');
    return created;
  }

  async updateProduct(adminId: string, id: string, body: Partial<CreateProductDto> & { isActive?: boolean }) {
    const prod = await this.prisma.product.findUnique({ where: { id } });
    if (!prod) throw new NotFoundException('Product not found');

    const updated = await this.prisma.product.update({
      where: { id },
      data: {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.categoryId !== undefined ? { categoryId: body.categoryId } : {}),
        ...(body.shortDescription !== undefined ? { shortDescription: body.shortDescription } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.basePrice !== undefined ? { basePrice: body.basePrice.toFixed(2) } : {}),
        ...(body.mrp !== undefined ? { mrp: body.mrp.toFixed(2) } : {}),
        ...(body.costPrice !== undefined ? { costPrice: body.costPrice.toFixed(2) } : {}),
        ...(body.isFeatured !== undefined ? { isFeatured: body.isFeatured } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      },
    });
    await this.audit.log({ userId: adminId, action: 'UPDATE_PRODUCT', entityType: 'Product', entityId: id });
    await this.cache.delByPrefix('catalog:products:');
    return updated;
  }

  async deleteProduct(adminId: string, id: string) {
    const prod = await this.prisma.product.findUnique({ where: { id } });
    if (!prod) throw new NotFoundException('Product not found');
    // Soft deactivate to preserve order/inventory FK integrity
    const updated = await this.prisma.product.update({
      where: { id },
      data: { isActive: false },
    });
    await this.audit.log({ userId: adminId, action: 'DEACTIVATE_PRODUCT', entityType: 'Product', entityId: id });
    await this.cache.delByPrefix('catalog:products:');
    return updated;
  }

  async addReview(userId: string, productId: string, dto: CreateReviewDto) {
    const prod = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!prod) throw new NotFoundException('Product not found');

    const hasPurchased = await this.prisma.orderItem.findFirst({
      where: { productId, order: { userId, paymentStatus: 'SUCCESS' } },
    });

    return this.prisma.productReview.upsert({
      where: { productId_userId: { productId, userId } },
      update: { rating: dto.rating, title: dto.title, comment: dto.comment, isVerifiedPurchase: Boolean(hasPurchased) },
      create: {
        productId,
        userId,
        rating: dto.rating,
        title: dto.title,
        comment: dto.comment,
        isVerifiedPurchase: Boolean(hasPurchased),
      },
    });
  }
}
