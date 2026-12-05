import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RoleName } from '@prisma/client';
import { CurrentUser, JwtUserPayload, Public, Roles } from '../../common/decorators/auth.decorators';
import { CatalogService } from './catalog.service';
import { CreateCategoryDto, CreateProductDto, CreateReviewDto, ProductQueryDto } from './dto/catalog.dto';

@ApiTags('Catalog & Products')
@Controller()
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Public()
  @Get('categories')
  listCategories() {
    return this.catalogService.listCategories();
  }

  @ApiBearerAuth()
  @Roles(RoleName.ADMIN)
  @Post('categories')
  createCategory(@CurrentUser() admin: JwtUserPayload, @Body() dto: CreateCategoryDto) {
    return this.catalogService.createCategory(admin.sub, dto);
  }

  @Public()
  @Get('products')
  listProducts(@Query() query: ProductQueryDto) {
    return this.catalogService.listProducts(query);
  }

  @Public()
  @Get('products/:id')
  getProduct(@Param('id') id: string) {
    return this.catalogService.getProductByIdOrSlug(id);
  }

  @ApiBearerAuth()
  @Roles(RoleName.ADMIN)
  @Post('products')
  createProduct(@CurrentUser() admin: JwtUserPayload, @Body() dto: CreateProductDto) {
    return this.catalogService.createProduct(admin.sub, dto);
  }

  @ApiBearerAuth()
  @Roles(RoleName.ADMIN)
  @Put('products/:id')
  updateProduct(
    @CurrentUser() admin: JwtUserPayload,
    @Param('id') id: string,
    @Body() body: Partial<CreateProductDto> & { isActive?: boolean },
  ) {
    return this.catalogService.updateProduct(admin.sub, id, body);
  }

  @ApiBearerAuth()
  @Roles(RoleName.ADMIN)
  @Delete('products/:id')
  deleteProduct(@CurrentUser() admin: JwtUserPayload, @Param('id') id: string) {
    return this.catalogService.deleteProduct(admin.sub, id);
  }

  @ApiBearerAuth()
  @Post('products/:id/reviews')
  addReview(
    @CurrentUser() user: JwtUserPayload,
    @Param('id') productId: string,
    @Body() dto: CreateReviewDto,
  ) {
    return this.catalogService.addReview(user.sub, productId, dto);
  }
}
