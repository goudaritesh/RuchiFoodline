import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { RoleName } from '@prisma/client';
import { CurrentUser, JwtUserPayload, Public, Roles } from '../../common/decorators/auth.decorators';
import { AuthService } from './auth.service';
import { CreateAddressDto, LoginDto, RefreshTokenDto, RegisterDto, SendEmailOtpDto } from './dto/auth.dto';

@ApiTags('Authentication & Users')
@Controller()
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('auth/send-verification-otp')
  sendVerificationOtp(@Body() dto: SendEmailOtpDto) {
    return this.authService.sendVerificationOtp(dto.email);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('auth/register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('auth/login')
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Public()
  @Post('auth/refresh')
  refresh(@Body() dto: RefreshTokenDto) {
    return this.authService.refresh(dto.refreshToken);
  }

  @ApiBearerAuth()
  @Post('auth/logout')
  logout(@Body() body: { refreshToken?: string }, @CurrentUser() user: JwtUserPayload) {
    return this.authService.logout(body?.refreshToken, user.sub);
  }

  @ApiBearerAuth()
  @Get('auth/me')
  me(@CurrentUser() user: JwtUserPayload) {
    return this.authService.getProfile(user.sub);
  }

  @ApiBearerAuth()
  @Get('auth/addresses')
  listAddresses(@CurrentUser() user: JwtUserPayload) {
    return this.authService.listAddresses(user.sub);
  }

  @ApiBearerAuth()
  @Post('auth/addresses')
  createAddress(@CurrentUser() user: JwtUserPayload, @Body() dto: CreateAddressDto) {
    return this.authService.createAddress(user.sub, dto);
  }

  @ApiBearerAuth()
  @Delete('auth/addresses/:id')
  deleteAddress(@CurrentUser() user: JwtUserPayload, @Param('id') id: string) {
    return this.authService.deleteAddress(user.sub, id);
  }

  @ApiBearerAuth()
  @Roles(RoleName.ADMIN)
  @Get('users')
  listUsers(@Query('role') role?: RoleName) {
    return this.authService.listUsersForAdmin(role);
  }

  @ApiBearerAuth()
  @Roles(RoleName.ADMIN)
  @Patch('users/:id/role')
  updateRole(
    @CurrentUser() admin: JwtUserPayload,
    @Param('id') id: string,
    @Body() body: { role: RoleName; isActive?: boolean },
  ) {
    return this.authService.updateUserRole(admin.sub, id, body.role, body.isActive);
  }
}
