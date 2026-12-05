import { BadRequestException, Body, Controller, Delete, Get, Module, NotFoundException, Param, Post, Put } from '@nestjs/common';
import { Injectable } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { CurrentUser, JwtUserPayload, Public } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../common/prisma/prisma.service';

export class UpsertCartItemDto {
  @IsUUID()
  productId: string;

  @IsOptional()
  @IsUUID()
  variantId?: string;

  @IsInt()
  @Min(1)
  @Max(500)
  quantity: number;
}

@Injectable()
export class CartService {
  constructor(private readonly prisma: PrismaService) {}

  private async ensureCart(userId: string) {
    return this.prisma.cart.upsert({
      where: { userId },
      update: {},
      create: { userId },
    });
  }

  async getCart(userId: string) {
    const cart = await this.ensureCart(userId);
    const items = await this.prisma.cartItem.findMany({
      where: { cartId: cart.id },
      include: {
        product: {
          include: {
            images: { where: { isPrimary: true }, take: 1 },
            category: { select: { name: true, slug: true } },
          },
        },
        variant: true,
      },
      orderBy: { createdAt: 'asc' },
    });

    const mapped = items.map((item) => {
      const unitPrice = Number(item.variant?.price ?? item.product.basePrice);
      const lineTotal = Number((unitPrice * item.quantity).toFixed(2));
      return {
        id: item.id,
        productId: item.productId,
        variantId: item.variantId,
        quantity: item.quantity,
        unitPrice,
        lineTotal,
        product: {
          id: item.product.id,
          name: item.product.name,
          slug: item.product.slug,
          sku: item.product.sku,
          unitLabel: item.product.unitLabel,
          imageUrl: item.product.images[0]?.url || null,
          categoryName: item.product.category.name,
        },
      };
    });

    const subtotal = Number(mapped.reduce((s, i) => s + i.lineTotal, 0).toFixed(2));
    return { id: cart.id, items: mapped, subtotal };
  }

  async addItem(userId: string, dto: UpsertCartItemDto) {
    const prod = await this.prisma.product.findUnique({ where: { id: dto.productId } });
    if (!prod || !prod.isActive) throw new NotFoundException('Product not available');
    const cart = await this.ensureCart(userId);

    const existing = await this.prisma.cartItem.findFirst({
      where: { cartId: cart.id, productId: dto.productId, variantId: dto.variantId ?? null },
    });
    if (existing) {
      const nextQty = existing.quantity + dto.quantity;
      if (nextQty > 500) {
        throw new BadRequestException('Quantity per item cannot exceed 500');
      }
      await this.prisma.cartItem.update({
        where: { id: existing.id },
        data: { quantity: nextQty },
      });
    } else {
      await this.prisma.cartItem.create({
        data: {
          cartId: cart.id,
          productId: dto.productId,
          variantId: dto.variantId ?? null,
          quantity: dto.quantity,
        },
      });
    }
    return this.getCart(userId);
  }

  async updateItemQty(userId: string, itemId: string, quantity: number) {
    if (!Number.isInteger(quantity) || quantity > 500) {
      throw new BadRequestException('Quantity must be a whole integer up to 500');
    }
    const cart = await this.ensureCart(userId);
    const existing = await this.prisma.cartItem.findFirst({ where: { id: itemId, cartId: cart.id } });
    if (!existing) throw new NotFoundException('Cart item not found');
    if (quantity <= 0) {
      await this.prisma.cartItem.delete({ where: { id: itemId } });
    } else {
      await this.prisma.cartItem.update({ where: { id: itemId }, data: { quantity } });
    }
    return this.getCart(userId);
  }

  async removeItem(userId: string, itemId: string) {
    const cart = await this.ensureCart(userId);
    await this.prisma.cartItem.deleteMany({ where: { id: itemId, cartId: cart.id } });
    return this.getCart(userId);
  }

  async getWishlist(userId: string) {
    const wl = await this.prisma.wishlist.upsert({
      where: { userId },
      update: {},
      create: { userId },
      include: {
        items: {
          include: {
            product: {
              include: { images: { where: { isPrimary: true }, take: 1 }, category: true },
            },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    return wl.items.map((w) => ({
      id: w.id,
      productId: w.productId,
      product: {
        ...w.product,
        basePrice: Number(w.product.basePrice),
        mrp: Number(w.product.mrp),
      },
    }));
  }

  async toggleWishlist(userId: string, productId: string) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productId || '');
    if (!isUuid) {
      throw new BadRequestException('Valid productId UUID is required');
    }
    const prod = await this.prisma.product.findUnique({ where: { id: productId }, select: { id: true } });
    if (!prod) {
      throw new NotFoundException('Product not found');
    }
    const wl = await this.prisma.wishlist.upsert({
      where: { userId },
      update: {},
      create: { userId },
    });
    const existing = await this.prisma.wishlistItem.findUnique({
      where: { wishlistId_productId: { wishlistId: wl.id, productId } },
    });
    if (existing) {
      await this.prisma.wishlistItem.delete({ where: { id: existing.id } });
      return { wishlisted: false };
    }
    await this.prisma.wishlistItem.create({ data: { wishlistId: wl.id, productId } });
    return { wishlisted: true };
  }

  async validateCoupon(code: string, subtotal: number) {
    if (!Number.isFinite(subtotal) || subtotal < 0) {
      throw new BadRequestException('Subtotal must be a non-negative number');
    }
    const now = new Date();
    const coupon = await this.prisma.coupon.findUnique({ where: { code: code.trim().toUpperCase() } });
    if (
      !coupon ||
      !coupon.isActive ||
      coupon.validFrom > now ||
      coupon.validUntil < now ||
      (coupon.usageLimit && coupon.usedCount >= coupon.usageLimit)
    ) {
      throw new NotFoundException('Coupon is invalid or expired');
    }
    if (subtotal < Number(coupon.minOrderAmount)) {
      return {
        valid: false,
        message: `Minimum order amount Rs. ${Number(coupon.minOrderAmount)} required`,
        discountAmount: 0,
      };
    }
    let discount =
      coupon.discountType === 'PERCENTAGE'
        ? (subtotal * Number(coupon.discountValue)) / 100
        : Number(coupon.discountValue);
    if (coupon.maxDiscount && discount > Number(coupon.maxDiscount)) {
      discount = Number(coupon.maxDiscount);
    }
    return {
      valid: true,
      code: coupon.code,
      description: coupon.description,
      discountAmount: Number(discount.toFixed(2)),
    };
  }
}

@ApiTags('Cart, Wishlist & Coupons')
@Controller()
export class CartController {
  constructor(private readonly cartService: CartService) {}

  @ApiBearerAuth()
  @Get('cart')
  getCart(@CurrentUser() user: JwtUserPayload) {
    return this.cartService.getCart(user.sub);
  }

  @ApiBearerAuth()
  @Post('cart/items')
  addCartItem(@CurrentUser() user: JwtUserPayload, @Body() dto: UpsertCartItemDto) {
    return this.cartService.addItem(user.sub, dto);
  }

  @ApiBearerAuth()
  @Put('cart/items/:id')
  updateCartItem(
    @CurrentUser() user: JwtUserPayload,
    @Param('id') id: string,
    @Body() body: { quantity: number },
  ) {
    return this.cartService.updateItemQty(user.sub, id, Number(body.quantity));
  }

  @ApiBearerAuth()
  @Delete('cart/items/:id')
  removeCartItem(@CurrentUser() user: JwtUserPayload, @Param('id') id: string) {
    return this.cartService.removeItem(user.sub, id);
  }

  @ApiBearerAuth()
  @Get('wishlist')
  getWishlist(@CurrentUser() user: JwtUserPayload) {
    return this.cartService.getWishlist(user.sub);
  }

  @ApiBearerAuth()
  @Post('wishlist/toggle')
  toggleWishlist(@CurrentUser() user: JwtUserPayload, @Body() body: { productId: string }) {
    return this.cartService.toggleWishlist(user.sub, body.productId);
  }

  @Public()
  @Post('coupons/validate')
  validateCoupon(@Body() body: { code: string; subtotal: number }) {
    return this.cartService.validateCoupon(body.code || '', Number(body.subtotal || 0));
  }
}

@Module({
  controllers: [CartController],
  providers: [CartService],
  exports: [CartService],
})
export class CartModule {}
