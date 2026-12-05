import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { BatchStatus, OrderStatus, RoleName } from '@prisma/client';
import crypto from 'node:crypto';
import { Response } from 'express';
import { AuditService } from '../../common/audit/audit.module';
import { CurrentUser, JwtUserPayload, Roles } from '../../common/decorators/auth.decorators';
import { InvoicePdfService } from '../../common/invoice/invoice-pdf.module';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CartModule, CartService } from '../cart/cart.module';

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cartService: CartService,
    private readonly audit: AuditService,
    private readonly invoicePdf: InvoicePdfService,
  ) {}

  async createOrder(
    userId: string,
    body: {
      addressId?: string;
      shippingAddress?: Record<string, any>;
      couponCode?: string;
      notes?: string;
      items?: { productId: string; variantId?: string; quantity: number }[];
    },
  ) {
    let lineInputs = body.items;
    if (!lineInputs?.length) {
      const cart = await this.cartService.getCart(userId);
      lineInputs = cart.items.map((i) => ({
        productId: i.productId,
        variantId: i.variantId ?? undefined,
        quantity: i.quantity,
      }));
    }

    if (!lineInputs?.length) {
      throw new BadRequestException('Order must contain at least one item');
    }

    // Consolidate duplicate (productId, variantId) lines to prevent split-line overselling
    const mergedMap = new Map<string, { productId: string; variantId?: string; quantity: number }>();
    for (const raw of lineInputs) {
      if (!raw?.productId || typeof raw.productId !== 'string') {
        throw new BadRequestException('Invalid productId in order items');
      }
      if (!Number.isInteger(raw.quantity) || raw.quantity < 1 || raw.quantity > 1000) {
        throw new BadRequestException('Item quantity must be a whole integer between 1 and 1000');
      }
      const key = `${raw.productId}:${raw.variantId || ''}`;
      const existing = mergedMap.get(key);
      if (existing) {
        existing.quantity += raw.quantity;
        if (existing.quantity > 1000) {
          throw new BadRequestException('Cumulative quantity per product cannot exceed 1000');
        }
      } else {
        mergedMap.set(key, { productId: raw.productId, variantId: raw.variantId, quantity: raw.quantity });
      }
    }
    lineInputs = Array.from(mergedMap.values());

    let shippingSnap = body.shippingAddress || null;
    if (body.addressId) {
      const addr = await this.prisma.address.findUnique({ where: { id: body.addressId } });
      if (!addr || addr.userId !== userId) throw new NotFoundException('Shipping address not found');
      shippingSnap = {
        recipient: addr.recipient,
        phone: addr.phone,
        line1: addr.line1,
        line2: addr.line2,
        city: addr.city,
        state: addr.state,
        postalCode: addr.postalCode,
        country: addr.country,
      };
    }

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    return this.prisma.$transaction(async (tx) => {
      let subtotalCents = 0;
      let taxCents = 0;
      const preparedItems: any[] = [];

      for (const reqItem of lineInputs!) {
        if (reqItem.quantity <= 0) throw new BadRequestException('Item quantity must be positive');
        const product = await tx.product.findUnique({
          where: { id: reqItem.productId },
          include: {
            variants: true,
            inventory: {
              include: {
                batches: {
                  where: {
                    status: BatchStatus.ACTIVE,
                    quantityRemaining: { gt: 0 },
                    OR: [{ expiryDate: null }, { expiryDate: { gte: today } }],
                  },
                },
              },
            },
          },
        });
        if (!product || !product.isActive) {
          throw new NotFoundException(`Product ${reqItem.productId} not found or inactive`);
        }

        const sellable = product.inventory.reduce(
          (sum, inv) => sum + inv.batches.reduce((bs, b) => bs + b.quantityRemaining, 0),
          0,
        );
        if (sellable < reqItem.quantity) {
          throw new BadRequestException(
            `Insufficient non-expired stock for ${product.name}. Available: ${sellable}, Requested: ${reqItem.quantity}`,
          );
        }

        const variant = reqItem.variantId
          ? product.variants.find((v) => v.id === reqItem.variantId)
          : undefined;
        const unitPriceCents = Math.round(Number(variant?.price ?? product.basePrice) * 100);
        const lineCents = unitPriceCents * reqItem.quantity;
        const itemTaxCents = Math.round((lineCents * Number(product.taxRate)) / 100);

        subtotalCents += lineCents;
        taxCents += itemTaxCents;

        preparedItems.push({
          productId: product.id,
          variantId: variant?.id ?? null,
          sku: variant?.sku ?? product.sku,
          title: variant ? `${product.name} (${variant.name})` : product.name,
          quantity: reqItem.quantity,
          unitPrice: (unitPriceCents / 100).toFixed(2),
          taxAmount: (itemTaxCents / 100).toFixed(2),
          lineTotal: (lineCents / 100).toFixed(2),
        });
      }

      let discountCents = 0;
      let couponId: string | null = null;
      if (body.couponCode) {
        const coupon = await tx.coupon.findUnique({
          where: { code: body.couponCode.toUpperCase() },
        });
        if (
          coupon &&
          coupon.isActive &&
          (!coupon.usageLimit || coupon.usedCount < coupon.usageLimit) &&
          coupon.validFrom <= new Date() &&
          coupon.validUntil >= new Date() &&
          subtotalCents >= Math.round(Number(coupon.minOrderAmount) * 100)
        ) {
          couponId = coupon.id;
          discountCents =
            coupon.discountType === 'PERCENTAGE'
              ? Math.round((subtotalCents * Number(coupon.discountValue)) / 100)
              : Math.round(Number(coupon.discountValue) * 100);
          if (coupon.maxDiscount) {
            discountCents = Math.min(discountCents, Math.round(Number(coupon.maxDiscount) * 100));
          }
          await tx.coupon.update({
            where: { id: coupon.id },
            data: { usedCount: { increment: 1 } },
          });
        }
      }

      const deliveryCents = subtotalCents >= 49900 ? 0 : 4000;
      const totalCents = Math.max(0, subtotalCents - discountCents + deliveryCents + taxCents);
      const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
      const orderNumber = `RCH-${new Date().getFullYear()}-${Date.now().toString().slice(-6)}-${suffix}`;

      const user = await tx.user.findUnique({ where: { id: userId }, select: { fullName: true } });

      const order = await tx.order.create({
        data: {
          orderNumber,
          userId,
          addressId: body.addressId ?? null,
          couponId,
          status: OrderStatus.PENDING,
          paymentStatus: 'PENDING',
          subtotal: (subtotalCents / 100).toFixed(2),
          discountAmount: (discountCents / 100).toFixed(2),
          deliveryCharge: (deliveryCents / 100).toFixed(2),
          taxAmount: (taxCents / 100).toFixed(2),
          totalAmount: (totalCents / 100).toFixed(2),
          shippingSnap: shippingSnap as any,
          notes: body.notes,
          items: { create: preparedItems },
          shipment: {
            create: {
              trackingNumber: `TRK-${Date.now().toString().slice(-8)}-${suffix}`,
              status: 'AWAITING_PAYMENT',
              timeline: [{ status: 'ORDER_CREATED', at: new Date().toISOString() }],
            },
          },
          invoice: {
            create: {
              invoiceNumber: `INV-${orderNumber}`,
              billedTo: user?.fullName || 'Customer',
              subtotal: (subtotalCents / 100).toFixed(2),
              taxAmount: (taxCents / 100).toFixed(2),
              totalAmount: (totalCents / 100).toFixed(2),
            },
          },
        },
        include: { items: true, shipment: true, invoice: true },
      });

      // Clear cart if created from cart
      if (!body.items?.length) {
        const cart = await tx.cart.findUnique({ where: { userId } });
        if (cart) await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      }

      return order;
    });
  }

  async listOrders(user: JwtUserPayload, status?: OrderStatus) {
    const isAdminOrInv =
      user.role === RoleName.ADMIN || user.role === RoleName.INVENTORY_MANAGER;
    return this.prisma.order.findMany({
      where: {
        ...(isAdminOrInv ? {} : { userId: user.sub }),
        ...(status ? { status } : {}),
      },
      include: {
        user: { select: { id: true, fullName: true, email: true } },
        items: true,
        payments: true,
        shipment: true,
        invoice: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getOrder(user: JwtUserPayload, idOrNumber: string) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrNumber);
    const order = await this.prisma.order.findFirst({
      where: isUuid ? { id: idOrNumber } : { orderNumber: idOrNumber },
      include: {
        user: { select: { id: true, fullName: true, email: true } },
        items: { include: { product: { include: { images: { where: { isPrimary: true }, take: 1 } } } } },
        payments: true,
        shipment: true,
        invoice: true,
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    const isPrivileged =
      user.role === RoleName.ADMIN || user.role === RoleName.INVENTORY_MANAGER;
    if (!isPrivileged && order.userId !== user.sub) {
      throw new ForbiddenException('Access denied to this order');
    }
    return order;
  }

  async updateOrderStatus(adminId: string, id: string, status: OrderStatus) {
    const order = await this.prisma.order.findUnique({ where: { id }, include: { shipment: true } });
    if (!order) throw new NotFoundException('Order not found');

    const updated = await this.prisma.order.update({
      where: { id },
      data: {
        status,
        ...(status === OrderStatus.CONFIRMED && !order.confirmedAt ? { confirmedAt: new Date() } : {}),
      },
      include: { shipment: true },
    });

    if (order.shipment) {
      const prevTimeline = Array.isArray(order.shipment.timeline) ? (order.shipment.timeline as any[]) : [];
      await this.prisma.shipment.update({
        where: { id: order.shipment.id },
        data: {
          status,
          ...(status === OrderStatus.SHIPPED ? { shippedAt: new Date() } : {}),
          ...(status === OrderStatus.DELIVERED ? { deliveredAt: new Date() } : {}),
          timeline: [...prevTimeline, { status, at: new Date().toISOString() }],
        },
      });
    }

    await this.prisma.notification.create({
      data: {
        userId: order.userId,
        title: `Order ${order.orderNumber} Updated`,
        body: `Your order status is now ${status}.`,
        type: 'ORDER_STATUS',
        metadata: { orderId: order.id, orderNumber: order.orderNumber, status },
      },
    });

    await this.audit.log({
      userId: adminId,
      action: 'UPDATE_ORDER_STATUS',
      entityType: 'Order',
      entityId: id,
      details: { status },
    });

    return updated;
  }

  async generateOrderInvoicePdf(user: JwtUserPayload, idOrNumber: string): Promise<{ filename: string; buffer: Buffer }> {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrNumber);
    const order = await this.prisma.order.findFirst({
      where: isUuid ? { id: idOrNumber } : { orderNumber: idOrNumber },
      include: {
        user: { select: { id: true, fullName: true, email: true, phone: true } },
        address: true,
        items: { include: { product: { select: { sku: true, unitLabel: true, taxRate: true } } } },
        shipment: true,
        invoice: true,
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    const isPrivileged = user.role === RoleName.ADMIN || user.role === RoleName.INVENTORY_MANAGER;
    if (!isPrivileged && order.userId !== user.sub) {
      throw new ForbiddenException('Access denied to this order invoice');
    }

    const invoiceNumber = order.invoice?.invoiceNumber || `INV-${order.orderNumber}`;
    const snap = (order.shippingSnap as Record<string, any> | null) || null;
    const addr = order.address;
    const shipLine = snap
      ? [
          [snap.line1 || snap.addressLine1, snap.line2, snap.city, snap.state, snap.postalCode].filter(Boolean).join(', '),
          snap.phone ? `Phone: ${snap.phone}` : '',
        ].filter(Boolean)
      : addr
        ? [
            [addr.line1, addr.line2, addr.city, addr.state, addr.postalCode].filter(Boolean).join(', '),
            addr.phone ? `Phone: ${addr.phone}` : '',
          ].filter(Boolean)
        : [];

    const buffer = await this.invoicePdf.generateInvoicePdf({
      channel: 'RETAIL',
      invoiceNumber,
      orderNumber: order.orderNumber,
      issuedAt: order.invoice?.issuedAt || order.createdAt,
      status: order.status,
      paymentStatus: order.paymentStatus,
      trackingNumber: order.shipment?.trackingNumber,
      dispatchHub: `Channel: ${order.salesChannel}  •  FEFO Warehouse Fulfillment`,
      billedToName: order.invoice?.billedTo || order.user?.fullName || 'Customer',
      billedToLines: [order.user?.email || '', order.user?.phone ? `Tel: ${order.user.phone}` : ''].filter(Boolean),
      shipToLines: shipLine,
      items: order.items.map((item) => ({
        sku: item.sku || item.product?.sku || '-',
        name: item.title,
        unitLabel: item.product?.unitLabel || undefined,
        quantity: item.quantity,
        unitPrice: Number(item.unitPrice),
        taxRate: Number(item.product?.taxRate ?? 5),
        lineTotal: Number(item.lineTotal),
      })),
      subtotal: Number(order.subtotal),
      discountAmount: Number(order.discountAmount || 0),
      deliveryCharge: Number(order.deliveryCharge || 0),
      taxAmount: Number(order.taxAmount),
      totalAmount: Number(order.totalAmount),
      notes: order.notes,
    });

    return { filename: `${invoiceNumber}.pdf`, buffer };
  }
}

@ApiTags('Orders')
@ApiBearerAuth()
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post()
  createOrder(@CurrentUser() user: JwtUserPayload, @Body() body: any) {
    return this.ordersService.createOrder(user.sub, body);
  }

  @Get()
  listOrders(@CurrentUser() user: JwtUserPayload, @Query('status') status?: OrderStatus) {
    return this.ordersService.listOrders(user, status);
  }

  @Get(':id/invoice.pdf')
  async downloadInvoicePdf(
    @CurrentUser() user: JwtUserPayload,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const { filename, buffer } = await this.ordersService.generateOrderInvoicePdf(user, id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', String(buffer.length));
    res.send(buffer);
  }

  @Get(':id')
  getOrder(@CurrentUser() user: JwtUserPayload, @Param('id') id: string) {
    return this.ordersService.getOrder(user, id);
  }

  @Roles(RoleName.ADMIN, RoleName.INVENTORY_MANAGER)
  @Patch(':id/status')
  updateStatus(
    @CurrentUser() user: JwtUserPayload,
    @Param('id') id: string,
    @Body() body: { status: OrderStatus },
  ) {
    return this.ordersService.updateOrderStatus(user.sub, id, body.status);
  }
}

@Module({
  imports: [CartModule],
  controllers: [OrdersController],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}
