import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AlertSeverity, BatchStatus, InventoryAlertType, StockMovementType } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.module';
import { PrismaService } from '../../common/prisma/prisma.service';

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listWarehouses() {
    return this.prisma.warehouse.findMany({
      include: { _count: { select: { inventory: true } } },
      orderBy: { code: 'asc' },
    });
  }

  async createWarehouse(adminId: string, body: { code: string; name: string; address: string; city: string; state: string; postalCode: string; capacity?: number }) {
    const wh = await this.prisma.warehouse.create({ data: body });
    await this.audit.log({ userId: adminId, action: 'CREATE_WAREHOUSE', entityType: 'Warehouse', entityId: wh.id });
    return wh;
  }

  async listInventory(warehouseId?: string) {
    const rows = await this.prisma.inventory.findMany({
      where: warehouseId ? { warehouseId } : undefined,
      include: {
        warehouse: { select: { id: true, code: true, name: true, city: true } },
        product: { select: { id: true, sku: true, name: true, basePrice: true, costPrice: true, unitLabel: true, category: { select: { name: true } } } },
        batches: { orderBy: [{ expiryDate: 'asc' }, { receivedAt: 'asc' }] },
      },
      orderBy: { updatedAt: 'desc' },
    });

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    return rows.map((inv) => {
      const sellableQty = inv.batches
        .filter((b) => b.status === BatchStatus.ACTIVE && b.quantityRemaining > 0 && (!b.expiryDate || b.expiryDate >= today))
        .reduce((s, b) => s + b.quantityRemaining, 0);
      const expiredQty = inv.batches
        .filter((b) => b.quantityRemaining > 0 && b.expiryDate && b.expiryDate < today)
        .reduce((s, b) => s + b.quantityRemaining, 0);

      return {
        ...inv,
        sellableQuantity: sellableQty,
        expiredQuantity: expiredQty,
        stockValue: Number((inv.quantityOnHand * Number(inv.product.costPrice)).toFixed(2)),
        product: {
          ...inv.product,
          basePrice: Number(inv.product.basePrice),
          costPrice: Number(inv.product.costPrice),
        },
      };
    });
  }

  async stockIn(
    userId: string,
    body: {
      warehouseId: string;
      productId: string;
      quantity: number;
      batchNumber: string;
      unitCost?: number;
      manufacturedDate?: string;
      expiryDate?: string;
      notes?: string;
    },
  ) {
    if (body.quantity <= 0) throw new BadRequestException('Quantity must be greater than zero');

    return this.prisma.$transaction(async (tx) => {
      const product = await tx.product.findUnique({ where: { id: body.productId } });
      if (!product) throw new NotFoundException('Product not found');

      let inv = await tx.inventory.findFirst({
        where: { warehouseId: body.warehouseId, productId: body.productId, variantId: null },
      });
      if (!inv) {
        inv = await tx.inventory.create({
          data: {
            warehouseId: body.warehouseId,
            productId: body.productId,
            quantityOnHand: 0,
            reorderLevel: 30,
            reorderQuantity: 100,
          },
        });
      }

      const unitCost = body.unitCost ?? Number(product.costPrice);
      const batch = await tx.inventoryBatch.upsert({
        where: { inventoryId_batchNumber: { inventoryId: inv.id, batchNumber: body.batchNumber } },
        update: {
          quantityReceived: { increment: body.quantity },
          quantityRemaining: { increment: body.quantity },
          status: BatchStatus.ACTIVE,
        },
        create: {
          inventoryId: inv.id,
          batchNumber: body.batchNumber,
          quantityReceived: body.quantity,
          quantityRemaining: body.quantity,
          manufacturedDate: body.manufacturedDate ? new Date(body.manufacturedDate) : null,
          expiryDate: body.expiryDate ? new Date(body.expiryDate) : null,
          unitCost: unitCost.toFixed(2),
          status: BatchStatus.ACTIVE,
        },
      });

      const updatedInv = await tx.inventory.update({
        where: { id: inv.id },
        data: { quantityOnHand: { increment: body.quantity } },
      });

      await tx.stockMovement.create({
        data: {
          inventoryId: inv.id,
          batchId: batch.id,
          performedById: userId,
          movementType: StockMovementType.STOCK_IN,
          quantity: body.quantity,
          balanceAfter: updatedInv.quantityOnHand,
          referenceType: 'MANUAL_STOCK_IN',
          notes: body.notes || `Stock-in batch ${body.batchNumber}`,
        },
      });

      return { inventory: updatedInv, batch };
    });
  }

  /**
   * Deducts stock using strict FEFO (First Expired, First Out).
   * Never deducts from expired batches.
   */
  async deductStockFefoTx(
    tx: any,
    params: {
      productId: string;
      quantity: number;
      warehouseId?: string;
      performedById?: string;
      movementType: StockMovementType;
      referenceType: string;
      referenceId?: string;
      notes?: string;
    },
  ) {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const inventories = await tx.inventory.findMany({
      where: {
        productId: params.productId,
        ...(params.warehouseId ? { warehouseId: params.warehouseId } : {}),
      },
      include: {
        batches: {
          where: {
            status: BatchStatus.ACTIVE,
            quantityRemaining: { gt: 0 },
            OR: [{ expiryDate: null }, { expiryDate: { gte: today } }],
          },
          orderBy: [{ expiryDate: 'asc' }, { receivedAt: 'asc' }],
        },
      },
    });

    const totalSellable = inventories.reduce(
      (sum: number, inv: any) =>
        sum + inv.batches.reduce((bs: number, b: any) => bs + b.quantityRemaining, 0),
      0,
    );

    if (totalSellable < params.quantity) {
      throw new BadRequestException(
        `Insufficient non-expired stock for product ${params.productId}. Requested ${params.quantity}, available ${totalSellable}.`,
      );
    }

    let remainingToDeduct = params.quantity;
    for (const inv of inventories) {
      if (remainingToDeduct <= 0) break;
      let invDeducted = 0;

      for (const batch of inv.batches) {
        if (remainingToDeduct <= 0) break;
        const take = Math.min(remainingToDeduct, batch.quantityRemaining);
        const newRem = batch.quantityRemaining - take;

        await tx.inventoryBatch.update({
          where: { id: batch.id },
          data: {
            quantityRemaining: newRem,
            status: newRem === 0 ? BatchStatus.DEPLETED : BatchStatus.ACTIVE,
          },
        });

        remainingToDeduct -= take;
        invDeducted += take;

        await tx.stockMovement.create({
          data: {
            inventoryId: inv.id,
            batchId: batch.id,
            performedById: params.performedById,
            movementType: params.movementType,
            quantity: -take,
            balanceAfter: Math.max(0, inv.quantityOnHand - invDeducted),
            referenceType: params.referenceType,
            referenceId: params.referenceId,
            notes: params.notes || `FEFO deduction from batch ${batch.batchNumber}`,
          },
        });
      }

      if (invDeducted > 0) {
        await tx.inventory.update({
          where: { id: inv.id },
          data: {
            quantityOnHand: { decrement: invDeducted },
            ...(params.movementType === StockMovementType.DAMAGED
              ? { damagedQuantity: { increment: invDeducted } }
              : {}),
          },
        });
      }
    }
  }

  async stockOut(
    userId: string,
    body: { warehouseId: string; productId: string; quantity: number; isDamaged?: boolean; notes?: string },
  ) {
    if (body.quantity <= 0) throw new BadRequestException('Quantity must be positive');
    return this.prisma.$transaction(async (tx) => {
      await this.deductStockFefoTx(tx, {
        warehouseId: body.warehouseId,
        productId: body.productId,
        quantity: body.quantity,
        performedById: userId,
        movementType: body.isDamaged ? StockMovementType.DAMAGED : StockMovementType.STOCK_OUT,
        referenceType: body.isDamaged ? 'DAMAGED_WRITEOFF' : 'MANUAL_STOCK_OUT',
        notes: body.notes,
      });
      return { success: true };
    });
  }

  async transferStock(
    userId: string,
    body: { fromWarehouseId: string; toWarehouseId: string; productId: string; quantity: number; notes?: string },
  ) {
    if (body.fromWarehouseId === body.toWarehouseId) {
      throw new BadRequestException('Source and destination warehouses must differ');
    }
    if (body.quantity <= 0) throw new BadRequestException('Transfer quantity must be positive');

    return this.prisma.$transaction(async (tx) => {
      await this.deductStockFefoTx(tx, {
        warehouseId: body.fromWarehouseId,
        productId: body.productId,
        quantity: body.quantity,
        performedById: userId,
        movementType: StockMovementType.TRANSFER_OUT,
        referenceType: 'STOCK_TRANSFER',
        notes: body.notes,
      });

      let destInv = await tx.inventory.findFirst({
        where: { warehouseId: body.toWarehouseId, productId: body.productId, variantId: null },
      });
      if (!destInv) {
        destInv = await tx.inventory.create({
          data: { warehouseId: body.toWarehouseId, productId: body.productId, quantityOnHand: 0 },
        });
      }

      const transferNo = `TRF-${Date.now()}`;
      const batchNo = `TRF-${Date.now().toString().slice(-6)}`;
      const prod = await tx.product.findUnique({ where: { id: body.productId } });
      const destBatch = await tx.inventoryBatch.create({
        data: {
          inventoryId: destInv.id,
          batchNumber: batchNo,
          quantityReceived: body.quantity,
          quantityRemaining: body.quantity,
          expiryDate: new Date(Date.now() + 180 * 86400000),
          unitCost: prod?.costPrice ?? '0.00',
          status: BatchStatus.ACTIVE,
        },
      });

      const updatedDest = await tx.inventory.update({
        where: { id: destInv.id },
        data: { quantityOnHand: { increment: body.quantity } },
      });

      await tx.stockMovement.create({
        data: {
          inventoryId: destInv.id,
          batchId: destBatch.id,
          performedById: userId,
          movementType: StockMovementType.TRANSFER_IN,
          quantity: body.quantity,
          balanceAfter: updatedDest.quantityOnHand,
          referenceType: 'STOCK_TRANSFER',
          referenceId: transferNo,
          notes: body.notes || `Transfer from warehouse ${body.fromWarehouseId}`,
        },
      });

      return tx.stockTransfer.create({
        data: {
          transferNumber: transferNo,
          fromWarehouseId: body.fromWarehouseId,
          toWarehouseId: body.toWarehouseId,
          status: 'COMPLETED',
          completedAt: new Date(),
          notes: body.notes,
          items: { create: [{ productId: body.productId, quantity: body.quantity, batchNumber: batchNo }] },
        },
        include: { items: true, fromWarehouse: true, toWarehouse: true },
      });
    });
  }

  async getAlerts() {
    const inventories = await this.prisma.inventory.findMany({
      include: {
        warehouse: { select: { id: true, code: true, name: true } },
        product: { select: { id: true, sku: true, name: true } },
        batches: { where: { quantityRemaining: { gt: 0 } } },
      },
    });

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const alerts: Array<{
      inventoryId: string;
      productId: string;
      productName: string;
      sku: string;
      warehouseName: string;
      alertType: InventoryAlertType;
      severity: AlertSeverity;
      message: string;
      recommendedAction: string;
    }> = [];

    for (const inv of inventories) {
      if (inv.quantityOnHand === 0) {
        alerts.push({
          inventoryId: inv.id,
          productId: inv.productId,
          productName: inv.product.name,
          sku: inv.product.sku,
          warehouseName: inv.warehouse.name,
          alertType: InventoryAlertType.OUT_OF_STOCK,
          severity: AlertSeverity.CRITICAL,
          message: `${inv.product.name} is OUT OF STOCK at ${inv.warehouse.name}.`,
          recommendedAction: `Order ${inv.reorderQuantity} units immediately.`,
        });
      } else if (inv.quantityOnHand <= inv.reorderLevel) {
        alerts.push({
          inventoryId: inv.id,
          productId: inv.productId,
          productName: inv.product.name,
          sku: inv.product.sku,
          warehouseName: inv.warehouse.name,
          alertType: InventoryAlertType.LOW_STOCK,
          severity: AlertSeverity.WARNING,
          message: `${inv.product.name} stock (${inv.quantityOnHand}) <= reorder level (${inv.reorderLevel}).`,
          recommendedAction: `Create PO for ${inv.reorderQuantity} units.`,
        });
      }

      if (inv.quantityOnHand > inv.maxStockLevel) {
        alerts.push({
          inventoryId: inv.id,
          productId: inv.productId,
          productName: inv.product.name,
          sku: inv.product.sku,
          warehouseName: inv.warehouse.name,
          alertType: InventoryAlertType.OVERSTOCK,
          severity: AlertSeverity.INFO,
          message: `${inv.product.name} exceeds max stock level (${inv.quantityOnHand} / ${inv.maxStockLevel}).`,
          recommendedAction: 'Run promotional discount or distributor bulk push.',
        });
      }

      const velocity = Number(inv.salesVelocity30d);
      if (velocity < 5 && inv.quantityOnHand > inv.reorderLevel) {
        alerts.push({
          inventoryId: inv.id,
          productId: inv.productId,
          productName: inv.product.name,
          sku: inv.product.sku,
          warehouseName: inv.warehouse.name,
          alertType: InventoryAlertType.SLOW_MOVING,
          severity: AlertSeverity.INFO,
          message: `${inv.product.name} has low 30d velocity (${velocity} units).`,
          recommendedAction: 'Monitor holding cost and avoid auto-replenishment.',
        });
      } else if (velocity >= 50) {
        alerts.push({
          inventoryId: inv.id,
          productId: inv.productId,
          productName: inv.product.name,
          sku: inv.product.sku,
          warehouseName: inv.warehouse.name,
          alertType: InventoryAlertType.HIGH_TURNOVER,
          severity: AlertSeverity.INFO,
          message: `${inv.product.name} has high 30d velocity (${velocity} units).`,
          recommendedAction: 'Ensure buffer safety stock.',
        });
      }

      for (const batch of inv.batches) {
        if (!batch.expiryDate) continue;
        const diffDays = Math.floor((batch.expiryDate.getTime() - today.getTime()) / 86400000);
        if (diffDays < 0) {
          alerts.push({
            inventoryId: inv.id,
            productId: inv.productId,
            productName: inv.product.name,
            sku: inv.product.sku,
            warehouseName: inv.warehouse.name,
            alertType: InventoryAlertType.EXPIRED,
            severity: AlertSeverity.CRITICAL,
            message: `Batch ${batch.batchNumber} (${batch.quantityRemaining} units) expired ${Math.abs(diffDays)} days ago. Blocked from sale.`,
            recommendedAction: 'Quarantine & write off expired batch.',
          });
        } else if (diffDays <= 30) {
          alerts.push({
            inventoryId: inv.id,
            productId: inv.productId,
            productName: inv.product.name,
            sku: inv.product.sku,
            warehouseName: inv.warehouse.name,
            alertType: InventoryAlertType.EXPIRING_SOON,
            severity: diffDays <= 7 ? AlertSeverity.CRITICAL : AlertSeverity.WARNING,
            message: `Batch ${batch.batchNumber} (${batch.quantityRemaining} units) expires in ${diffDays} day(s).`,
            recommendedAction: 'Prioritize via FEFO dispatch.',
          });
        }
      }
    }

    return {
      totalAlerts: alerts.length,
      alerts,
    };
  }

  async getExpiryReport(referenceDateStr?: string) {
    const refDate = referenceDateStr ? new Date(referenceDateStr) : new Date();
    refDate.setUTCHours(0, 0, 0, 0);

    const batches = await this.prisma.inventoryBatch.findMany({
      where: { quantityRemaining: { gt: 0 }, expiryDate: { not: null } },
      include: {
        inventory: {
          include: {
            product: { select: { id: true, sku: true, name: true } },
            warehouse: { select: { id: true, code: true, name: true } },
          },
        },
      },
      orderBy: { expiryDate: 'asc' },
    });

    const categorized = batches.map((b) => {
      const daysUntilExpiry = Math.floor((b.expiryDate!.getTime() - refDate.getTime()) / 86400000);
      let bucket = 'HEALTHY';
      if (daysUntilExpiry < 0) bucket = 'EXPIRED';
      else if (daysUntilExpiry <= 7) bucket = 'EXPIRING_7_DAYS';
      else if (daysUntilExpiry <= 15) bucket = 'EXPIRING_15_DAYS';
      else if (daysUntilExpiry <= 30) bucket = 'EXPIRING_30_DAYS';

      return {
        batchId: b.id,
        batchNumber: b.batchNumber,
        productId: b.inventory.product.id,
        productName: b.inventory.product.name,
        sku: b.inventory.product.sku,
        warehouseName: b.inventory.warehouse.name,
        quantityRemaining: b.quantityRemaining,
        expiryDate: b.expiryDate,
        daysUntilExpiry,
        bucket,
        status: b.status,
      };
    });

    return {
      referenceDate: refDate.toISOString().slice(0, 10),
      summary: {
        expired: categorized.filter((c) => c.bucket === 'EXPIRED').length,
        expiring7Days: categorized.filter((c) => c.bucket === 'EXPIRING_7_DAYS').length,
        expiring15Days: categorized.filter((c) => c.bucket === 'EXPIRING_15_DAYS').length,
        expiring30Days: categorized.filter((c) => c.bucket === 'EXPIRING_30_DAYS').length,
      },
      batches: categorized,
    };
  }

  async listMovements(limit = 100) {
    return this.prisma.stockMovement.findMany({
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        inventory: {
          include: {
            product: { select: { name: true, sku: true } },
            warehouse: { select: { name: true, code: true } },
          },
        },
        batch: { select: { batchNumber: true } },
        performedBy: { select: { fullName: true, email: true } },
      },
    });
  }

  async listSuppliers() {
    return this.prisma.supplier.findMany({
      include: { _count: { select: { purchaseOrders: true } } },
      orderBy: { name: 'asc' },
    });
  }

  async createSupplier(body: { code: string; name: string; contactPerson?: string; email?: string; phone?: string; address?: string; leadTimeDays?: number }) {
    return this.prisma.supplier.create({ data: body });
  }

  async listPurchaseOrders() {
    return this.prisma.purchaseOrder.findMany({
      include: {
        supplier: true,
        warehouse: true,
        items: { include: { product: { select: { name: true, sku: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createPurchaseOrder(body: { supplierId: string; warehouseId: string; expectedDate?: string; notes?: string; items: { productId: string; orderedQuantity: number; unitCost: number }[] }) {
    const total = body.items.reduce((s, i) => s + i.orderedQuantity * i.unitCost, 0);
    return this.prisma.purchaseOrder.create({
      data: {
        poNumber: `PO-${Date.now()}`,
        supplierId: body.supplierId,
        warehouseId: body.warehouseId,
        status: 'SUBMITTED',
        totalAmount: total.toFixed(2),
        expectedDate: body.expectedDate ? new Date(body.expectedDate) : null,
        notes: body.notes,
        items: {
          create: body.items.map((i) => ({
            productId: i.productId,
            orderedQuantity: i.orderedQuantity,
            unitCost: i.unitCost.toFixed(2),
          })),
        },
      },
      include: { items: true, supplier: true, warehouse: true },
    });
  }

  async receivePurchaseOrder(userId: string, poId: string) {
    const po = await this.prisma.purchaseOrder.findUnique({
      where: { id: poId },
      include: { items: true },
    });
    if (!po) throw new NotFoundException('Purchase order not found');
    if (po.status === 'RECEIVED') throw new BadRequestException('PO already received');

    for (const item of po.items) {
      const pendingQty = item.orderedQuantity - item.receivedQuantity;
      if (pendingQty > 0) {
        await this.stockIn(userId, {
          warehouseId: po.warehouseId,
          productId: item.productId,
          quantity: pendingQty,
          batchNumber: `PO-${po.poNumber.slice(-5)}-${item.productId.slice(0, 4)}`,
          unitCost: Number(item.unitCost),
          expiryDate: new Date(Date.now() + 240 * 86400000).toISOString(),
          notes: `Goods received for ${po.poNumber}`,
        });
        await this.prisma.purchaseOrderItem.update({
          where: { id: item.id },
          data: { receivedQuantity: item.orderedQuantity },
        });
      }
    }

    return this.prisma.purchaseOrder.update({
      where: { id: poId },
      data: { status: 'RECEIVED', receivedAt: new Date() },
      include: { items: true },
    });
  }
}
