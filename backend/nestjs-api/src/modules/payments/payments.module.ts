import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Headers,
  Injectable,
  Module,
  NotFoundException,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { OrderStatus, PaymentMethod, PaymentProvider, PaymentStatus, RoleName, StockMovementType } from '@prisma/client';
import crypto from 'node:crypto';
import { AuditService } from '../../common/audit/audit.module';
import { CurrentUser, JwtUserPayload, Public } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../common/prisma/prisma.service';
import { InventoryModule } from '../inventory/inventory.module';
import { InventoryService } from '../inventory/inventory.service';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventoryService: InventoryService,
    private readonly audit: AuditService,
  ) {}

  private getActiveProvider(): PaymentProvider {
    const p = (process.env.PAYMENT_PROVIDER || 'mock').toLowerCase();
    if (p === 'cashfree_sandbox' && process.env.CASHFREE_APP_ID && process.env.CASHFREE_SECRET_KEY) {
      return PaymentProvider.CASHFREE_SANDBOX;
    }
    return PaymentProvider.MOCK;
  }

  async createPaymentOrder(
    user: JwtUserPayload,
    body: { orderId: string; method?: PaymentMethod; idempotencyKey?: string },
  ) {
    if (!body?.orderId || typeof body.orderId !== 'string') {
      throw new BadRequestException('orderId is required');
    }
    const order = await this.prisma.order.findUnique({ where: { id: body.orderId } });
    if (!order) throw new NotFoundException('Order not found');
    if (order.userId !== user.sub && user.role !== RoleName.ADMIN) {
      throw new ForbiddenException('Cannot pay for another user order');
    }
    if (order.paymentStatus === PaymentStatus.SUCCESS) {
      throw new BadRequestException('Order is already paid');
    }

    const idempotencyKey = body.idempotencyKey || `pay-${order.id}-${Date.now()}`;
    const existingByKey = await this.prisma.payment.findUnique({ where: { idempotencyKey } });
    if (existingByKey) return existingByKey;

    const provider = this.getActiveProvider();
    const providerOrderId =
      provider === PaymentProvider.CASHFREE_SANDBOX
        ? `cf_order_${order.orderNumber}`
        : `mock_ord_${crypto.randomBytes(6).toString('hex')}`;

    const payment = await this.prisma.payment.create({
      data: {
        orderId: order.id,
        provider,
        method: body.method || PaymentMethod.UPI_SANDBOX,
        status: PaymentStatus.PENDING,
        amount: order.totalAmount,
        currency: 'INR',
        idempotencyKey,
        providerOrderId,
        gatewayPayload: {
          mode: provider,
          cashfreeConfigured: provider === PaymentProvider.CASHFREE_SANDBOX,
          mockCheckoutReady: provider === PaymentProvider.MOCK,
        },
      },
    });

    return {
      ...payment,
      amount: Number(payment.amount),
      mockToken: provider === PaymentProvider.MOCK ? 'MOCK_VERIFY_OK' : undefined,
    };
  }

  private async confirmPaymentAndDeductStock(
    paymentId: string,
    providerPaymentId: string,
    gatewayPayload: any,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { id: paymentId },
        include: { order: { include: { items: true, shipment: true } } },
      });
      if (!payment) throw new NotFoundException('Payment record not found');

      // Idempotent guard: prevent duplicate payment processing & double stock deduction
      if (payment.status === PaymentStatus.SUCCESS) {
        return { alreadyProcessed: true, payment, order: payment.order };
      }
      if (payment.order.paymentStatus === PaymentStatus.SUCCESS) {
        throw new BadRequestException('Order already settled by another payment');
      }

      // Deduct inventory transactionally using FEFO (rejects expired stock)
      for (const item of payment.order.items) {
        await this.inventoryService.deductStockFefoTx(tx, {
          productId: item.productId,
          quantity: item.quantity,
          performedById: payment.order.userId,
          movementType: StockMovementType.ORDER_FULFILL,
          referenceType: 'ORDER_CONFIRMED',
          referenceId: payment.order.id,
          notes: `FEFO deduction for order ${payment.order.orderNumber}`,
        });
      }

      const updatedPayment = await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: PaymentStatus.SUCCESS,
          providerPaymentId,
          verifiedAt: new Date(),
          gatewayPayload,
        },
      });

      const updatedOrder = await tx.order.update({
        where: { id: payment.orderId },
        data: {
          paymentStatus: PaymentStatus.SUCCESS,
          status: OrderStatus.CONFIRMED,
          confirmedAt: new Date(),
        },
      });

      if (payment.order.shipment) {
        const timeline = Array.isArray(payment.order.shipment.timeline)
          ? (payment.order.shipment.timeline as any[])
          : [];
        await tx.shipment.update({
          where: { id: payment.order.shipment.id },
          data: {
            status: 'CONFIRMED_PACKING',
            timeline: [...timeline, { status: 'PAYMENT_VERIFIED_CONFIRMED', at: new Date().toISOString() }],
          },
        });
      }

      await tx.notification.create({
        data: {
          userId: payment.order.userId,
          title: `Order ${payment.order.orderNumber} Confirmed`,
          body: `Payment of Rs. ${Number(payment.amount).toFixed(2)} succeeded. Your grocery order is being packed.`,
          type: 'PAYMENT_SUCCESS',
          metadata: { orderId: payment.orderId, paymentId: payment.id },
        },
      });

      return { alreadyProcessed: false, payment: updatedPayment, order: updatedOrder };
    });
  }

  async verifyPayment(
    user: JwtUserPayload,
    body: { paymentId: string; simulateSuccess?: boolean; providerPaymentId?: string },
  ) {
    if (!body?.paymentId || typeof body.paymentId !== 'string') {
      throw new BadRequestException('paymentId is required');
    }
    const payment = await this.prisma.payment.findUnique({
      where: { id: body.paymentId },
      include: { order: true },
    });
    if (!payment) throw new NotFoundException('Payment not found');
    if (payment.order.userId !== user.sub && user.role !== RoleName.ADMIN) {
      throw new ForbiddenException('Unauthorized payment verification attempt');
    }

    if (body.simulateSuccess === false) {
      if (payment.status === PaymentStatus.SUCCESS) {
        throw new BadRequestException('Cannot fail an already verified payment');
      }
      const failed = await this.prisma.payment.update({
        where: { id: payment.id },
        data: { status: PaymentStatus.FAILED },
      });
      await this.prisma.order.update({
        where: { id: payment.orderId },
        data: { paymentStatus: PaymentStatus.FAILED },
      });
      return { verified: false, payment: failed };
    }

    const providerPaymentId =
      body.providerPaymentId || `mock_pay_${crypto.randomBytes(6).toString('hex')}`;
    const result = await this.confirmPaymentAndDeductStock(payment.id, providerPaymentId, {
      verifiedBy: 'backend_verify_endpoint',
      provider: payment.provider,
    });

    await this.audit.log({
      userId: user.sub,
      action: 'VERIFY_PAYMENT',
      entityType: 'Payment',
      entityId: payment.id,
      details: { orderId: payment.orderId, alreadyProcessed: result.alreadyProcessed },
    });

    return { verified: true, ...result };
  }

  async handleWebhook(
    rawPayload: Record<string, any>,
    signatureHeader?: string,
    timestampHeader?: string,
  ) {
    const secret =
      process.env.CASHFREE_WEBHOOK_SECRET ||
      process.env.CASHFREE_SECRET_KEY ||
      'mock-webhook-secret-change-me';

    if (timestampHeader) {
      const parsedTs = /^\d+$/.test(timestampHeader)
        ? Number(timestampHeader) * (timestampHeader.length <= 10 ? 1000 : 1)
        : Date.parse(timestampHeader);
      if (Number.isFinite(parsedTs) && Math.abs(Date.now() - parsedTs) > 5 * 60 * 1000) {
        throw new UnauthorizedException('Stale payment webhook timestamp');
      }
    }

    const serialized = timestampHeader
      ? `${timestampHeader}${JSON.stringify(rawPayload)}`
      : JSON.stringify(rawPayload);
    const expectedSig = crypto
      .createHmac('sha256', secret)
      .update(serialized)
      .digest('base64');

    const sigBuf = Buffer.from(signatureHeader || '', 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (!signatureHeader || sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      throw new UnauthorizedException('Invalid payment webhook signature');
    }

    const providerOrderId = rawPayload?.data?.order?.order_id || rawPayload?.providerOrderId;
    const paymentStatus = rawPayload?.data?.payment?.payment_status || rawPayload?.status;
    if (!providerOrderId) throw new BadRequestException('Missing providerOrderId in webhook');

    const payment = await this.prisma.payment.findFirst({ where: { providerOrderId } });
    if (!payment) throw new NotFoundException('Payment matching providerOrderId not found');

    if (paymentStatus === 'SUCCESS') {
      const payId = rawPayload?.data?.payment?.cf_payment_id || `wh_pay_${Date.now()}`;
      return this.confirmPaymentAndDeductStock(payment.id, String(payId), rawPayload);
    }

    return this.prisma.payment.update({
      where: { id: payment.id },
      data: { status: PaymentStatus.FAILED, gatewayPayload: rawPayload },
    });
  }
}

@ApiTags('Payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @ApiBearerAuth()
  @Post('create')
  createPayment(@CurrentUser() user: JwtUserPayload, @Body() body: any) {
    return this.paymentsService.createPaymentOrder(user, body);
  }

  @ApiBearerAuth()
  @Post('verify')
  verifyPayment(@CurrentUser() user: JwtUserPayload, @Body() body: any) {
    return this.paymentsService.verifyPayment(user, body);
  }

  @Public()
  @Post('webhook')
  webhook(
    @Body() body: any,
    @Headers('x-webhook-signature') sig?: string,
    @Headers('x-webhook-timestamp') ts?: string,
  ) {
    return this.paymentsService.handleWebhook(body, sig, ts);
  }
}

@Module({
  imports: [InventoryModule],
  controllers: [PaymentsController],
  providers: [PaymentsService],
  exports: [PaymentsService],
})
export class PaymentsModule {}
