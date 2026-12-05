import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RoleName } from '@prisma/client';
import { CurrentUser, JwtUserPayload, Roles } from '../../common/decorators/auth.decorators';
import { InventoryService } from './inventory.service';

@ApiTags('Inventory & Warehouses')
@ApiBearerAuth()
@Roles(RoleName.ADMIN, RoleName.INVENTORY_MANAGER)
@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get('warehouses')
  listWarehouses() {
    return this.inventoryService.listWarehouses();
  }

  @Roles(RoleName.ADMIN)
  @Post('warehouses')
  createWarehouse(@CurrentUser() user: JwtUserPayload, @Body() body: any) {
    return this.inventoryService.createWarehouse(user.sub, body);
  }

  @Get()
  listInventory(@Query('warehouseId') warehouseId?: string) {
    return this.inventoryService.listInventory(warehouseId);
  }

  @Post('stock-in')
  stockIn(@CurrentUser() user: JwtUserPayload, @Body() body: any) {
    return this.inventoryService.stockIn(user.sub, body);
  }

  @Post('stock-out')
  stockOut(@CurrentUser() user: JwtUserPayload, @Body() body: any) {
    return this.inventoryService.stockOut(user.sub, body);
  }

  @Post('transfer')
  transferStock(@CurrentUser() user: JwtUserPayload, @Body() body: any) {
    return this.inventoryService.transferStock(user.sub, body);
  }

  @Get('alerts')
  getAlerts() {
    return this.inventoryService.getAlerts();
  }

  @Get('expiry')
  getExpiry(@Query('referenceDate') referenceDate?: string) {
    return this.inventoryService.getExpiryReport(referenceDate);
  }

  @Get('movements')
  getMovements() {
    return this.inventoryService.listMovements();
  }

  @Get('suppliers')
  listSuppliers() {
    return this.inventoryService.listSuppliers();
  }

  @Post('suppliers')
  createSupplier(@Body() body: any) {
    return this.inventoryService.createSupplier(body);
  }

  @Get('purchase-orders')
  listPurchaseOrders() {
    return this.inventoryService.listPurchaseOrders();
  }

  @Post('purchase-orders')
  createPurchaseOrder(@Body() body: any) {
    return this.inventoryService.createPurchaseOrder(body);
  }

  @Post('purchase-orders/:id/receive')
  receivePo(@CurrentUser() user: JwtUserPayload, @Param('id') id: string) {
    return this.inventoryService.receivePurchaseOrder(user.sub, id);
  }
}
