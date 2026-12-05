import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { DistributorApprovalStatus, OrderStatus, PaymentMethod, PaymentStatus, RoleName } from '@prisma/client';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { Response } from 'express';
import { AuditService } from '../../common/audit/audit.module';
import { CurrentUser, JwtUserPayload, Public, Roles } from '../../common/decorators/auth.decorators';
import { EmailVerificationService } from '../../common/email/email-verification.module';
import { InvoicePdfService } from '../../common/invoice/invoice-pdf.module';
import { PrismaService } from '../../common/prisma/prisma.service';

@Injectable()
export class DistributorsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly emailVerification: EmailVerificationService,
    private readonly invoicePdf: InvoicePdfService,
  ) {}

  async listTerritories() {
    return this.prisma.distributorTerritory.findMany({ orderBy: { code: 'asc' } });
  }

  async registerDistributor(body: {
    email: string;
    password: string;
    emailOtp: string;
    fullName: string;
    phone?: string;
    companyName: string;
    gstNumber?: string;
    licenseNumber?: string;
    territoryId?: string;
  }) {
    const cleanEmail = await this.emailVerification.assertGenuineEmailDomain(body.email);
    this.emailVerification.assertStrongPassword(body.password, cleanEmail);
    await this.emailVerification.verifyAndConsumeOtp(cleanEmail, body.emailOtp);

    const existing = await this.prisma.user.findUnique({ where: { email: cleanEmail } });
    if (existing) throw new ConflictException('Email is already registered');

    const passwordHash = await bcrypt.hash(body.password, 10);
    const distRole = await this.prisma.role.upsert({
      where: { name: RoleName.DISTRIBUTOR },
      update: {},
      create: { name: RoleName.DISTRIBUTOR },
    });

    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: cleanEmail,
          passwordHash,
          fullName: body.fullName,
          phone: body.phone,
          primaryRole: RoleName.DISTRIBUTOR,
          userRoles: { create: { roleId: distRole.id } },
        },
      });

      const profile = await tx.distributorProfile.create({
        data: {
          userId: user.id,
          companyName: body.companyName,
          gstNumber: body.gstNumber,
          licenseNumber: body.licenseNumber,
          territoryId: body.territoryId ?? null,
          approvalStatus: DistributorApprovalStatus.PENDING,
        },
      });

      const { passwordHash: _ph, ...safeUser } = user;
      return { user: safeUser, distributorProfile: profile };
    });
  }

  async listDistributors() {
    return this.prisma.distributorProfile.findMany({
      include: {
        user: { select: { id: true, email: true, fullName: true, phone: true } },
        territory: true,
        warehouses: { include: { warehouse: true } },
        _count: { select: { orders: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getMyProfile(userId: string) {
    const profile = await this.prisma.distributorProfile.findUnique({
      where: { userId },
      include: {
        user: { select: { id: true, email: true, fullName: true, phone: true } },
        territory: true,
        warehouses: { include: { warehouse: true } },
      },
    });
    if (!profile) throw new NotFoundException('Distributor profile not found');
    return {
      ...profile,
      creditLimit: Number(profile.creditLimit),
      outstandingBalance: Number(profile.outstandingBalance),
    };
  }

  async approveOrUpdateDistributor(
    adminId: string,
    id: string,
    body: { approvalStatus: DistributorApprovalStatus; creditLimit?: number; territoryId?: string; warehouseId?: string },
  ) {
    const profile = await this.prisma.distributorProfile.findUnique({ where: { id } });
    if (!profile) throw new NotFoundException('Distributor not found');

    const updated = await this.prisma.distributorProfile.update({
      where: { id },
      data: {
        approvalStatus: body.approvalStatus,
        approvedById: adminId,
        approvedAt: body.approvalStatus === DistributorApprovalStatus.APPROVED ? new Date() : profile.approvedAt,
        ...(body.creditLimit !== undefined ? { creditLimit: body.creditLimit.toFixed(2) } : {}),
        ...(body.territoryId ? { territoryId: body.territoryId } : {}),
      },
    });

    if (body.warehouseId) {
      await this.prisma.distributorWarehouse.upsert({
        where: { distributorId_warehouseId: { distributorId: id, warehouseId: body.warehouseId } },
        update: { isPrimary: true },
        create: { distributorId: id, warehouseId: body.warehouseId, isPrimary: true },
      });
    }

    await this.audit.log({
      userId: adminId,
      action: 'DISTRIBUTOR_APPROVAL_UPDATE',
      entityType: 'DistributorProfile',
      entityId: id,
      details: { approvalStatus: body.approvalStatus },
    });
    return updated;
  }

  async setDistributorPricing(
    adminId: string,
    distributorId: string,
    body: { productId: string; wholesalePrice: number; minOrderQuantity?: number },
  ) {
    const pricing = await this.prisma.distributorPricing.upsert({
      where: { distributorId_productId: { distributorId, productId: body.productId } },
      update: {
        wholesalePrice: body.wholesalePrice.toFixed(2),
        minOrderQuantity: body.minOrderQuantity ?? 10,
      },
      create: {
        distributorId,
        productId: body.productId,
        wholesalePrice: body.wholesalePrice.toFixed(2),
        minOrderQuantity: body.minOrderQuantity ?? 10,
      },
    });
    await this.audit.log({ userId: adminId, action: 'SET_DISTRIBUTOR_PRICING', entityType: 'DistributorPricing', entityId: pricing.id });
    return pricing;
  }

  async getWholesaleCatalog(userId: string) {
    const profile = await this.prisma.distributorProfile.findUnique({ where: { userId } });
    if (!profile) throw new NotFoundException('Distributor profile not found');

    const products = await this.prisma.product.findMany({
      where: { isActive: true },
      include: {
        category: { select: { name: true, slug: true } },
        images: { where: { isPrimary: true }, take: 1 },
        distributorPricing: { where: { distributorId: profile.id, isActive: true } },
        inventory: { select: { quantityOnHand: true } },
      },
      orderBy: { name: 'asc' },
    });

    return products.map((p) => {
      const custom = p.distributorPricing[0];
      const wholesalePrice = custom ? Number(custom.wholesalePrice) : Number((Number(p.basePrice) * 0.8).toFixed(2));
      const moq = custom?.minOrderQuantity ?? 10;
      const availableStock = p.inventory.reduce((s, i) => s + i.quantityOnHand, 0);
      return {
        id: p.id,
        sku: p.sku,
        name: p.name,
        categoryName: p.category.name,
        unitLabel: p.unitLabel,
        retailPrice: Number(p.basePrice),
        wholesalePrice,
        minOrderQuantity: moq,
        availableStock,
        imageUrl: p.images[0]?.url || null,
      };
    });
  }

  async placeBulkOrder(
    user: JwtUserPayload,
    body: {
      distributorId?: string;
      warehouseId?: string;
      notes?: string;
      items: { productId: string; quantity: number }[];
    },
  ) {
    const profile = body.distributorId && user.role === RoleName.ADMIN
      ? await this.prisma.distributorProfile.findUnique({ where: { id: body.distributorId }, include: { warehouses: true } })
      : await this.prisma.distributorProfile.findUnique({ where: { userId: user.sub }, include: { warehouses: true } });

    if (!profile) throw new NotFoundException('Distributor profile not found');
    if (profile.approvalStatus !== DistributorApprovalStatus.APPROVED) {
      throw new ForbiddenException('Distributor account must be APPROVED before placing wholesale orders');
    }
    if (!body.items?.length) throw new BadRequestException('Bulk order requires at least one item');

    // Consolidate duplicate lines and enforce integer quantities before pricing/credit checks
    const mergedMap = new Map<string, number>();
    for (const raw of body.items) {
      if (!raw?.productId || typeof raw.productId !== 'string') {
        throw new BadRequestException('Invalid productId in bulk order items');
      }
      if (!Number.isInteger(raw.quantity) || raw.quantity < 1 || raw.quantity > 100000) {
        throw new BadRequestException('Wholesale item quantity must be a whole positive integer');
      }
      mergedMap.set(raw.productId, (mergedMap.get(raw.productId) || 0) + raw.quantity);
    }

    return this.prisma.$transaction(async (tx) => {
      let totalCents = 0;
      const preparedItems: any[] = [];

      for (const [productId, quantity] of mergedMap.entries()) {
        const product = await tx.product.findUnique({
          where: { id: productId },
          include: { distributorPricing: { where: { distributorId: profile.id, isActive: true } } },
        });
        if (!product || !product.isActive) throw new NotFoundException(`Product ${productId} not found`);
        const custom = product.distributorPricing[0];
        const moq = custom?.minOrderQuantity ?? 10;
        if (quantity < moq) {
          throw new BadRequestException(`Minimum order quantity for ${product.name} is ${moq}`);
        }
        const unitPrice = custom ? Number(custom.wholesalePrice) : Number((Number(product.basePrice) * 0.8).toFixed(2));
        const unitCents = Math.round(unitPrice * 100);
        const lineCents = unitCents * quantity;
        totalCents += lineCents;
        preparedItems.push({
          productId: product.id,
          quantity,
          unitPrice: (unitPrice).toFixed(2),
          lineTotal: (lineCents / 100).toFixed(2),
        });
      }

      const creditLimitCents = Math.round(Number(profile.creditLimit) * 100);
      const balanceCents = Math.round(Number(profile.outstandingBalance) * 100);
      if (balanceCents + totalCents > creditLimitCents) {
        throw new BadRequestException(
          `Order exceeds approved credit limit (Rs. ${Number(profile.creditLimit).toFixed(2)}). Please record payment first.`,
        );
      }

      const warehouseId = body.warehouseId || profile.warehouses[0]?.warehouseId || null;
      const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
      const orderNumber = `DIST-${new Date().getFullYear()}-${Date.now().toString().slice(-6)}-${suffix}`;

      const order = await tx.distributorOrder.create({
        data: {
          orderNumber,
          distributorId: profile.id,
          warehouseId,
          status: OrderStatus.CONFIRMED,
          paymentStatus: PaymentStatus.PENDING,
          totalAmount: (totalCents / 100).toFixed(2),
          invoiceNumber: `INV-${orderNumber}`,
          trackingNumber: `TRK-DIST-${Date.now().toString().slice(-6)}-${suffix}`,
          notes: body.notes,
          items: { create: preparedItems },
        },
        include: { items: { include: { product: { select: { name: true, sku: true } } } } },
      });

      await tx.distributorProfile.update({
        where: { id: profile.id },
        data: { outstandingBalance: { increment: (totalCents / 100).toFixed(2) } },
      });

      return order;
    });
  }

  async getDistributorOrders(user: JwtUserPayload, distributorIdParam: string) {
    let targetDistributorId = distributorIdParam;
    if (distributorIdParam === 'me') {
      const myProfile = await this.prisma.distributorProfile.findUnique({ where: { userId: user.sub } });
      if (!myProfile) throw new NotFoundException('Distributor profile not found');
      targetDistributorId = myProfile.id;
    } else if (user.role !== RoleName.ADMIN) {
      const myProfile = await this.prisma.distributorProfile.findUnique({ where: { userId: user.sub } });
      if (!myProfile || myProfile.id !== distributorIdParam) {
        throw new ForbiddenException('Access denied to other distributor orders');
      }
    }

    return this.prisma.distributorOrder.findMany({
      where: { distributorId: targetDistributorId },
      include: {
        items: { include: { product: { select: { name: true, sku: true, unitLabel: true } } } },
        warehouse: { select: { name: true, code: true, city: true } },
        payments: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async listPayments(userId: string) {
    const profile = await this.prisma.distributorProfile.findUnique({ where: { userId } });
    if (!profile) throw new NotFoundException('Distributor profile not found');
    return this.prisma.distributorPayment.findMany({
      where: { distributorId: profile.id },
      include: { distributorOrder: { select: { orderNumber: true, invoiceNumber: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async recordPayment(userId: string, body: { distributorOrderId?: string; amount: number; referenceNumber?: string }) {
    const profile = await this.prisma.distributorProfile.findUnique({ where: { userId } });
    if (!profile) throw new NotFoundException('Distributor profile not found');
    if (body.amount <= 0) throw new BadRequestException('Payment amount must be positive');

    return this.prisma.$transaction(async (tx) => {
      const payment = await tx.distributorPayment.create({
        data: {
          distributorId: profile.id,
          distributorOrderId: body.distributorOrderId ?? null,
          amount: body.amount.toFixed(2),
          method: PaymentMethod.BANK_TRANSFER,
          status: PaymentStatus.SUCCESS,
          referenceNumber: body.referenceNumber || `NEFT-${Date.now()}`,
          paidAt: new Date(),
        },
      });

      const nextBal = Math.max(0, Number(profile.outstandingBalance) - body.amount);
      await tx.distributorProfile.update({
        where: { id: profile.id },
        data: { outstandingBalance: nextBal.toFixed(2) },
      });

      if (body.distributorOrderId) {
        await tx.distributorOrder.update({
          where: { id: body.distributorOrderId },
          data: { paymentStatus: PaymentStatus.SUCCESS },
        });
      }
      return payment;
    });
  }

  async generateDistributorInvoicePdf(
    user: JwtUserPayload,
    orderIdOrNumber: string,
  ): Promise<{ filename: string; buffer: Buffer }> {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderIdOrNumber);
    const order = await this.prisma.distributorOrder.findFirst({
      where: isUuid ? { id: orderIdOrNumber } : { orderNumber: orderIdOrNumber },
      include: {
        distributor: {
          include: {
            user: { select: { fullName: true, email: true, phone: true } },
            territory: true,
          },
        },
        warehouse: true,
        items: { include: { product: { select: { name: true, sku: true, unitLabel: true, taxRate: true } } } },
      },
    });
    if (!order) throw new NotFoundException('Distributor order not found');
    if (user.role !== RoleName.ADMIN && order.distributor.userId !== user.sub) {
      throw new ForbiddenException('Access denied to this distributor invoice');
    }

    const total = Number(order.totalAmount);
    const subtotal = Number((total / 1.05).toFixed(2));
    const taxAmount = Number((total - subtotal).toFixed(2));
    const invoiceNumber = order.invoiceNumber || `INV-${order.orderNumber}`;
    const dist = order.distributor;

    const buffer = await this.invoicePdf.generateInvoicePdf({
      channel: 'B2B_DISTRIBUTOR',
      invoiceNumber,
      orderNumber: order.orderNumber,
      issuedAt: order.createdAt,
      status: order.status,
      paymentStatus: order.paymentStatus,
      trackingNumber: order.trackingNumber,
      dispatchHub: order.warehouse
        ? `${order.warehouse.name} (${order.warehouse.code}) — ${order.warehouse.city}, ${order.warehouse.state}`
        : undefined,
      billedToName: dist.companyName,
      billedToLines: [
        `Contact: ${dist.user?.fullName || '-'} (${dist.user?.email || '-'})`,
        dist.gstNumber ? `GSTIN: ${dist.gstNumber}` : '',
        dist.licenseNumber ? `FSSAI: ${dist.licenseNumber}` : '',
        dist.territory ? `Territory: ${dist.territory.name} (${dist.territory.state})` : '',
      ].filter(Boolean),
      items: order.items.map((item) => ({
        sku: item.product?.sku || '-',
        name: item.product?.name || 'Wholesale Item',
        unitLabel: item.product?.unitLabel || undefined,
        quantity: item.quantity,
        unitPrice: Number(item.unitPrice),
        taxRate: Number(item.product?.taxRate ?? 5),
        lineTotal: Number(item.lineTotal),
      })),
      subtotal,
      taxAmount,
      totalAmount: total,
      notes: order.notes || 'B2B wholesale settlement terms apply.',
    });

    return { filename: `${invoiceNumber}.pdf`, buffer };
  }
}

@ApiTags('Distributors (B2B)')
@Controller('distributors')
export class DistributorsController {
  constructor(private readonly distService: DistributorsService) {}

  @Public()
  @Get('territories')
  listTerritories() {
    return this.distService.listTerritories();
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post()
  register(@Body() body: any) {
    return this.distService.registerDistributor(body);
  }

  @ApiBearerAuth()
  @Roles(RoleName.ADMIN)
  @Get()
  listAll() {
    return this.distService.listDistributors();
  }

  @ApiBearerAuth()
  @Roles(RoleName.DISTRIBUTOR)
  @Get('me/profile')
  myProfile(@CurrentUser() user: JwtUserPayload) {
    return this.distService.getMyProfile(user.sub);
  }

  @ApiBearerAuth()
  @Roles(RoleName.DISTRIBUTOR)
  @Get('me/catalog')
  wholesaleCatalog(@CurrentUser() user: JwtUserPayload) {
    return this.distService.getWholesaleCatalog(user.sub);
  }

  @ApiBearerAuth()
  @Roles(RoleName.DISTRIBUTOR)
  @Get('me/payments')
  myPayments(@CurrentUser() user: JwtUserPayload) {
    return this.distService.listPayments(user.sub);
  }

  @ApiBearerAuth()
  @Roles(RoleName.DISTRIBUTOR)
  @Post('me/payments')
  payBalance(@CurrentUser() user: JwtUserPayload, @Body() body: any) {
    return this.distService.recordPayment(user.sub, body);
  }

  @ApiBearerAuth()
  @Roles(RoleName.ADMIN)
  @Patch(':id/approval')
  approve(
    @CurrentUser() admin: JwtUserPayload,
    @Param('id') id: string,
    @Body() body: any,
  ) {
    return this.distService.approveOrUpdateDistributor(admin.sub, id, body);
  }

  @ApiBearerAuth()
  @Roles(RoleName.ADMIN)
  @Post(':id/pricing')
  setPricing(
    @CurrentUser() admin: JwtUserPayload,
    @Param('id') id: string,
    @Body() body: any,
  ) {
    return this.distService.setDistributorPricing(admin.sub, id, body);
  }

  @ApiBearerAuth()
  @Roles(RoleName.DISTRIBUTOR, RoleName.ADMIN)
  @Get('orders/:id/invoice.pdf')
  async downloadInvoicePdf(
    @CurrentUser() user: JwtUserPayload,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const { filename, buffer } = await this.distService.generateDistributorInvoicePdf(user, id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', String(buffer.length));
    res.send(buffer);
  }

  @ApiBearerAuth()
  @Roles(RoleName.DISTRIBUTOR, RoleName.ADMIN)
  @Get(':id/orders')
  getOrders(@CurrentUser() user: JwtUserPayload, @Param('id') id: string) {
    return this.distService.getDistributorOrders(user, id);
  }

  @ApiBearerAuth()
  @Roles(RoleName.DISTRIBUTOR, RoleName.ADMIN)
  @Post('orders')
  placeBulkOrder(@CurrentUser() user: JwtUserPayload, @Body() body: any) {
    return this.distService.placeBulkOrder(user, body);
  }
}

@Module({
  controllers: [DistributorsController],
  providers: [DistributorsService],
  exports: [DistributorsService],
})
export class DistributorsModule {}
